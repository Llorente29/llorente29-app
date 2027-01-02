// supabase/functions/_shared/drive/guardar.ts
//
// GDR1 · Las reglas de guardar en Drive lo que mandan los clientes. Puro: sin red ni base (se prueba en
// tests/conta/gdr1/). Qué adjunto se copia, qué carpeta es la del cliente, cómo se llama la que se crea y dónde cae el fichero.

import { queDiceElNombre } from '../queEs.ts'

/** Debajo de esto es una firma, un icono o un logo. */
export const MIN_BYTES = 15 * 1024
/** Lo más grande que se copia por aquí (cabe en memoria de la función). */
export const MAX_BYTES = 20 * 1024 * 1024
export const CARPETA_RECIBIDO = 'RECIBIDO DEL CLIENTE'

export interface AdjuntoCorreo { id: string; nombre: string; tipo: string; tamano: number; enLinea: string | null }

const EXT_VALEN = /\.(pdf|jpe?g|png|heic|webp|xml|xsig)$/i
const NOMBRE_NO = /(n[oó]mina|\bdni\b|\bnie\b|pasaporte|passport|modelo[ _-]?\d|contrato|escritura|poder[ _-]notarial|certificado[ _-]digital)/i

/** Una imagen en línea mayor que esto es una foto de verdad (Apple Mail manda así las fotos), no un logo ni una firma. */
export const MAX_EN_LINEA_LOGO = 150 * 1024

/** ¿Se copia este adjunto? Devuelve null si sí, o el porqué si no. Un PDF o un XML nunca se descartan por su tamaño ni por ir «en línea». */
export function porQueNoSeGuarda(a: AdjuntoCorreo): string | null {
  const n = a.nombre ?? ''
  const esImagen = /^image\//i.test(a.tipo ?? '') || /\.(jpe?g|png|heic|webp)$/i.test(n)
  if (a.enLinea && esImagen && (a.tamano ?? 0) < MAX_EN_LINEA_LOGO) return 'imagen en línea (firma o logo)'
  if (esImagen && a.tamano && a.tamano < MIN_BYTES) return 'muy pequeña (firma o icono)'
  if (a.tamano > MAX_BYTES) return 'demasiado grande'
  const mimeValido = /^(application\/pdf|application\/xml|text\/xml|image\/(jpeg|png|heic|webp))$/i.test(a.tipo ?? '')
  if (!EXT_VALEN.test(n) && !mimeValido) return 'no es un PDF, una foto ni un XML'
  const que = queDiceElNombre(n)
  if (que === 'nomina' || NOMBRE_NO.test(n.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) return 'el nombre dice que no es una factura (nómina, DNI, modelo o contrato)'
  return null
}

const SUFIJOS = new Set(['SL', 'SLU', 'SA', 'SAU', 'SLL', 'SC', 'CB', 'SCP', 'SLP', 'SRL', 'LTD', 'LLC'])

/** Nombre para comparar: sin tildes, mayúsculas, sin puntuación ni la forma jurídica (SL, S.L., SLU…). */
export function normalizarNombre(s: string | null | undefined): string {
  const t = (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    .replace(/\([^)]*\)/g, ' ')            // «(B12345678)» o «(antigua)» no es del nombre
    .replace(/\bS\.?\s?L\.?\s?U\.?(?=\W|$)/g, 'SLU').replace(/\bS\.?\s?L\.?(?=\W|$)/g, 'SL')
    .replace(/\bS\.?\s?A\.?(?=\W|$)/g, 'SA')
    .replace(/[^A-Z0-9Ñ ]+/g, ' ').replace(/\s+/g, ' ').trim()
  return t.split(' ').filter((p, i, a) => !(SUFIJOS.has(p) && i === a.length - 1)).join(' ').trim()
}

/** El NIF como se compara: mayúsculas y solo letras y números (como party_nif). */
export const nifLimpio = (s: string | null | undefined) => (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

export interface SubcarpetaDrive { id: string; name: string }
export interface Hallada { id: string; nombre: string; origen: 'nif' | 'nombre'; repetidas: number }

/**
 * ¿Hay ya una carpeta de este cliente en CLIENTES? Primero la que lleva el NIF en el nombre (aunque el nombre sea otro);
 * si no, la de nombre igual una vez normalizado. Si hay varias, la primera por nombre (juntarlas es de GDR2) y se cuentan.
 * Nunca se crea una si existe alguna.
 */
export function buscarCarpetaDelCliente(hijas: SubcarpetaDrive[], nombre: string, nif: string | null, yaApuntadas: Set<string> = new Set()): Hallada | null {
  const orden = [...hijas].filter((h) => !yaApuntadas.has(h.id)).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  const n = nifLimpio(nif)
  if (n.length >= 8) {
    const porNif = orden.filter((h) => nifLimpio(h.name).includes(n))
    if (porNif.length) return { id: porNif[0].id, nombre: porNif[0].name, origen: 'nif', repetidas: porNif.length - 1 }
  }
  const norm = normalizarNombre(nombre)
  if (norm.length >= 3) {
    // Por nombre solo si la carpeta no lleva el NIF de OTRO cliente («GARCIA SL (B1…)» no es la de «Garcia SL» con otro NIF).
    const porNombre = orden.filter((h) => normalizarNombre(h.name) === norm && !(n && nifsDe(h.name).some((x) => x !== n)))
    if (porNombre.length) return { id: porNombre[0].id, nombre: porNombre[0].name, origen: 'nombre', repetidas: porNombre.length - 1 }
  }
  return null
}

const NIF_EN_TEXTO = /\b(?:[A-Z]\d{7}[A-Z0-9]|\d{8}[A-Z]|[XYZ]\d{7}[A-Z])\b/g
/** Los NIF que aparecen en un nombre de carpeta (sin puntos ni guiones dentro del NIF). */
export function nifsDe(texto: string): string[] {
  const t = (texto ?? '').toUpperCase().replace(/(?<=[A-Z0-9])[-.](?=\d)/g, '').replace(/(?<=[A-Z])-(?=[0-9])/g, '')
  return [...(t.match(NIF_EN_TEXTO) ?? [])]
}

/** «factura.pdf» → «factura (2).pdf». */
export function conSufijo(nombre: string, n: number): string {
  const i = nombre.lastIndexOf('.')
  return i > 0 ? `${nombre.slice(0, i)} (${n})${nombre.slice(i)}` : `${nombre} (${n})`
}

/** Cómo se llama la carpeta que se crea: «NOMBRE DEL CLIENTE (NIF)», sin barras. */
export function nombreCarpetaNueva(nombre: string, nif: string | null): string {
  const base = (nombre ?? '').normalize('NFC').replace(/[\\/]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 120) || 'CLIENTE'
  const n = nifLimpio(nif)
  return n ? `${base} (${n})` : base
}

/** Limpia un nombre de fichero para Drive. */
export function nombreFichero(s: string): string {
  const n = (s ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').trim()
  const ext = n.length > 150 ? /\.[A-Za-z0-9]{1,8}$/.exec(n)?.[0] ?? '' : '' // al cortarlo, la extensión se queda
  return (ext ? n.slice(0, 150 - ext.length) + ext : n.slice(0, 150)) || 'adjunto'
}

/** El día de un instante en Europe/Madrid, como AAAA-MM-DD. */
export function diaMadrid(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  return p
}

/** Dónde cae un fichero: las carpetas debajo de la del cliente y su nombre. */
export function destino(momento: string | Date, canal: 'correo' | 'whatsapp', original: string): { carpetas: string[]; nombre: string } {
  const dia = diaMadrid(momento)
  return { carpetas: [CARPETA_RECIBIDO, dia.slice(0, 7)], nombre: `${dia} ${canal} - ${nombreFichero(original)}` }
}
