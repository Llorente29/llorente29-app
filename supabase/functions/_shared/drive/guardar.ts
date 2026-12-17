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

/** ¿Se copia este adjunto? Devuelve null si sí, o el porqué si no. */
export function porQueNoSeGuarda(a: AdjuntoCorreo): string | null {
  if (a.enLinea) return 'imagen en línea (firma o logo)'
  if (a.tamano && a.tamano < MIN_BYTES) return 'muy pequeño (firma o icono)'
  if (a.tamano > MAX_BYTES) return 'demasiado grande'
  const n = a.nombre ?? ''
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
export function buscarCarpetaDelCliente(hijas: SubcarpetaDrive[], nombre: string, nif: string | null): Hallada | null {
  const orden = [...hijas].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  const n = nifLimpio(nif)
  if (n.length >= 8) {
    const porNif = orden.filter((h) => nifLimpio(h.name).includes(n))
    if (porNif.length) return { id: porNif[0].id, nombre: porNif[0].name, origen: 'nif', repetidas: porNif.length - 1 }
  }
  const norm = normalizarNombre(nombre)
  if (norm.length >= 3) {
    const porNombre = orden.filter((h) => normalizarNombre(h.name) === norm)
    if (porNombre.length) return { id: porNombre[0].id, nombre: porNombre[0].name, origen: 'nombre', repetidas: porNombre.length - 1 }
  }
  return null
}

/** Cómo se llama la carpeta que se crea: «NOMBRE DEL CLIENTE (NIF)», sin barras. */
export function nombreCarpetaNueva(nombre: string, nif: string | null): string {
  const base = (nombre ?? '').normalize('NFC').replace(/[\\/]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 120) || 'CLIENTE'
  const n = nifLimpio(nif)
  return n ? `${base} (${n})` : base
}

/** Limpia un nombre de fichero para Drive. */
export function nombreFichero(s: string): string {
  return (s ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 150) || 'adjunto'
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
