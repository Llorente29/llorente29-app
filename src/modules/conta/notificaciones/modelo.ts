// src/modules/conta/notificaciones/modelo.ts
//
// NOT1 · El buzón de notificaciones oficiales: los tipos de lo que devuelve la base (20261224T2030_4ujgub_not1_buzon) y lo que decide la
// pantalla sin leer nada: qué fecha manda en cada una, cuánto queda, en qué orden salen y en qué pestaña están. Los días, en hora de Madrid.
import { diaMadrid, diasHasta, fecha } from '@/modules/conta/certificados/modelo'
import type { PestanaEstado } from '@/modules/conta/diseno/plantillas'
import type { TonoChip } from '@/modules/conta/diseno'

export type Estado = 'por_revisar' | 'sin_abrir' | 'caducada' | 'abierta' | 'contestada' | 'archivada'

export interface Notificacion {
  id: string; party_id: string | null; cliente: string | null; nif: string | null; notificado: string | null
  organismo: string; via: string; tipo: string; asunto: string; detalle: string | null; referencia: string | null
  puesta_at: string; abrir_hasta: string; estado: Estado; estado_origen: string | null
  abierta_at: string | null; abierta_por: string | null; plazo_hasta: string | null; contestada_at: string | null
  responsable_id: string | null; responsable: string | null; tarea_id: string | null
  origen: 'manual' | 'agente' | 'msnotifica' | 'correo'; creado_at: string; documentos: number
  /** COR1 · Lo leído en el documento, sin comprobar: qué día se notificó, hasta cuándo se contesta y cómo lo dice. */
  propuesta?: { abierta?: string; hasta?: string; plazo?: string } | null
}
export interface Buzon { anteriores: number; filas: Notificacion[] }

export const ESTADO: Record<Estado, { nombre: string; tono: TonoChip }> = {
  por_revisar: { nombre: 'Falta el plazo', tono: 'duda' },
  sin_abrir: { nombre: 'Sin abrir', tono: 'accion' },
  caducada: { nombre: 'Se pasó sin abrir', tono: 'falta' },
  abierta: { nombre: 'Por contestar', tono: 'propuesto' },
  contestada: { nombre: 'Contestada', tono: 'seguro' },
  archivada: { nombre: 'Archivada', tono: 'neutro' },
}
export const VIAS: Record<string, string> = { dehu: 'DEHú', seg_social: 'Seguridad Social', otra: 'Otra sede o por correo postal' }
export const ORIGEN: Record<Notificacion['origen'], string> = { manual: 'Apuntada a mano', agente: 'Recogida por Sumied', msnotifica: 'Recibida de MsNotifica', correo: 'Recogida del correo de contacto@' }
export const ORGANISMOS = ['Agencia Tributaria', 'Seguridad Social (TGSS)', 'INSS', 'Inspección de Trabajo', 'SEPE', 'Ayuntamiento', 'Comunidad autónoma', 'Dirección General de Tráfico', 'Registro Mercantil']
/** Los organismos cuyas notificaciones llegan por la sede de la Seguridad Social. */
export const viaDe = (organismo: string): string => (/seguridad social|tgss|inss/i.test(organismo) ? 'seg_social' : 'dehu')

export const pendiente = (e: Estado): boolean => e !== 'contestada' && e !== 'archivada'

/** El día que manda: para abrirla, los diez días; abierta, el plazo para contestar. */
export function dia(f: Pick<Notificacion, 'estado' | 'plazo_hasta' | 'abrir_hasta'>): string | null {
  if (f.estado === 'abierta') return f.plazo_hasta
  return f.estado === 'sin_abrir' || f.estado === 'caducada' ? diaMadrid(new Date(f.abrir_hasta)) : null
}

/** Recogida del correo, leída entera y sin plazo: tarjetas de NIF, concesiones… Nunca un requerimiento, una sanción o un embargo. */
export const noPideNada = (f: Partial<Pick<Notificacion, 'tipo' | 'origen' | 'detalle' | 'propuesta'>>): boolean =>
  f.origen === 'correo' && f.tipo === 'otra' && !f.propuesta?.plazo && !f.propuesta?.hasta && !/no ha podido leer/.test(f.detalle ?? '')

export type Prisa = 'falta' | 'duda' | 'normal' | 'nada'
/** Lo que queda, en palabras, y para qué. */
export function plazo(f: Pick<Notificacion, 'estado' | 'plazo_hasta' | 'abrir_hasta' | 'contestada_at'> & Partial<Pick<Notificacion, 'tipo' | 'origen' | 'detalle' | 'propuesta'>>, ahora: Date): { texto: string; detalle: string; prisa: Prisa } {
  if (f.estado === 'por_revisar' && noPideNada(f)) return { texto: 'Compruébala', detalle: 'la carta no da ningún plazo', prisa: 'duda' }
  if (f.estado === 'por_revisar') return { texto: 'Pon el plazo', detalle: 'puede estar ya corriendo', prisa: 'falta' }
  if (f.estado === 'contestada') return { texto: `Contestada el ${fecha(f.contestada_at)}`, detalle: f.plazo_hasta ? `el plazo era el ${fecha(f.plazo_hasta)}` : '', prisa: 'nada' }
  if (f.estado === 'archivada') return { texto: 'Archivada', detalle: 'ya no avisa', prisa: 'nada' }
  if (f.estado === 'caducada') return { texto: `Pasó el ${fecha(f.abrir_hasta)}`, detalle: 'se da por notificada: el plazo corre', prisa: 'falta' }
  const d = dia(f)
  if (!d) return { texto: 'Sin plazo', detalle: 'no hay que contestar', prisa: 'nada' }
  const q = diasHasta(d, ahora), para = f.estado === 'abierta' ? 'contestar' : 'abrirla'
  const texto = q < 0 ? `Venció hace ${-q} ${q === -1 ? 'día' : 'días'}` : q === 0 ? 'Hoy' : q === 1 ? 'Mañana' : `Quedan ${q} días`
  return { texto, detalle: `para ${para}, ${fecha(d)}`, prisa: q <= 1 ? 'falta' : q <= 5 ? 'duda' : 'normal' }
}

/** Primero lo que ya está mal o puede estarlo, después por el día que manda, y al final lo que no tiene plazo y lo cerrado (lo último, arriba). */
export function ordenar(filas: readonly Notificacion[]): Notificacion[] {
  const grupo = (f: Notificacion) => (f.estado === 'caducada' || f.estado === 'por_revisar' ? (noPideNada(f) ? 0.5 : 0) : !pendiente(f.estado) ? 3 : dia(f) ? 1 : 2)
  return [...filas].sort((a, b) => grupo(a) - grupo(b) || (grupo(a) === 1 ? dia(a)!.localeCompare(dia(b)!) : b.puesta_at.localeCompare(a.puesta_at)))
}

export type Pestana = 'pendientes' | 'revisar' | 'abrir' | 'contestar' | 'cerradas'
export const enPestana = (f: Pick<Notificacion, 'estado'>, p: Pestana): boolean =>
  p === 'pendientes' ? pendiente(f.estado) : p === 'revisar' ? f.estado === 'por_revisar'
    : p === 'abrir' ? f.estado === 'sin_abrir' || f.estado === 'caducada' : p === 'contestar' ? f.estado === 'abierta' : !pendiente(f.estado)

export function pestanas(filas: readonly Notificacion[]): PestanaEstado[] {
  const n = (p: Pestana) => filas.filter((f) => enPestana(f, p)).length
  const todas: PestanaEstado[] = [
    { id: 'pendientes', etiqueta: 'Pendientes', n: n('pendientes'), siempre: true }, { id: 'revisar', etiqueta: 'Falta el plazo', n: n('revisar') },
    { id: 'abrir', etiqueta: 'Por abrir', n: n('abrir'), siempre: true }, { id: 'contestar', etiqueta: 'Por contestar', n: n('contestar'), siempre: true },
    { id: 'cerradas', etiqueta: 'Cerradas', n: n('cerradas'), siempre: true }]
  return todas.filter((p) => p.siempre || p.n > 0)
}
export const pestanaDe = (v: string | null): Pestana => (['revisar', 'abrir', 'contestar', 'cerradas'].includes(v ?? '') ? v as Pestana : 'pendientes')

const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** De quién: '' todas · 'nadie' sin responsable · el id de una persona. */
export function salen(filas: readonly Notificacion[], p: Pestana, texto: string, quien: string): Notificacion[] {
  const palabras = llano(texto).split(/\s+/).filter(Boolean)
  return ordenar(filas.filter((f) => enPestana(f, p) && (!quien || (quien === 'nadie' ? !f.responsable_id : f.responsable_id === quien))
    && palabras.every((w) => llano([f.cliente, f.nif, f.notificado, f.organismo, f.asunto, f.referencia].filter(Boolean).join(' ')).includes(w))))
}

/** Lo que se escribe al poner el plazo. */
export interface Plazo { abierta: string; hasta: string; sin: boolean; origen: 'leido' | 'tabla' | 'persona' }
export const plazoListo = (p: Plazo): boolean => !!p.abierta && (p.sin || !!p.hasta)

/** ¿El plazo de la carta se cuenta desde que se recibe? «Tres meses desde que terminó la fase» no: contarlo desde ese día daría una fecha falsa y tardía. */
export function desdeQueSeRecibe(plazo: string): boolean {
  const t = plazo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const cuentas = [...t.matchAll(/\b(?:desde|a partir de[l]?|a contar|contad[oa]s?|tras|despues de[l]?)\b([^.;]*)/g)]
  if (!cuentas.length) return !/\b(antes de|previ[oa]s?|anterior(es)? a)\b/.test(t)
  return /notific|recep|recib|comunicacion|quincena/.test(cuentas[0][1]) || /quincena/.test(t)
}

/** «30/12/2026, 21:40», en hora de Madrid. */
export const diaYHora = (iso: string): string =>
  new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Con qué se abre el formulario del plazo: lo que ya tiene; si no, lo leído en el documento; si no, hoy (o el último de los diez días si se pasó). La que ya llegó recogida, el día en que llegó: contar desde hoy alargaría el plazo. */
export function plazoInicial(n: Notificacion, hoy: string): Plazo {
  const abierta = n.estado === 'abierta', p = n.propuesta
  return {
    abierta: n.abierta_at ? diaMadrid(new Date(n.abierta_at)) : p?.abierta ? p.abierta : n.estado === 'caducada' ? diaMadrid(new Date(n.abrir_hasta)) : n.estado === 'por_revisar' ? diaMadrid(new Date(n.puesta_at)) : hoy,
    hasta: n.plazo_hasta ?? (abierta ? '' : p?.hasta ?? ''), sin: (abierta && !n.plazo_hasta) || (n.estado === 'por_revisar' && noPideNada(n)), origen: 'leido',
  }
}

/** «5, 2, 1» → [5, 2, 1]. Nulo si no se entiende. */
export function diasDeAviso(texto: string): number[] | null {
  const n = texto.split(/[\s,;y]+/).filter(Boolean).map(Number)
  if (!n.length || n.length > 6 || n.some((x) => !Number.isInteger(x) || x < 1 || x > 60)) return null
  return [...new Set(n)].sort((a, b) => b - a)
}

/** El cliente escrito en el buscador del formulario: por su nombre entero o por su NIF. */
export function clienteDe<C extends { party_id: string; nombre: string; nif: string | null }>(clientes: readonly C[], texto: string): C | null {
  const t = llano(texto.trim())
  if (!t) return null
  const exactos = clientes.filter((c) => llano(etiquetaCliente(c)) === t || llano(c.nombre) === t || (c.nif && llano(c.nif) === t))
  return exactos.length === 1 ? exactos[0] : null
}
export const etiquetaCliente = (c: { nombre: string; nif: string | null }): string => (c.nif ? `${c.nombre} · ${c.nif}` : c.nombre)

/** La dirección que se pega en MsNotifica. */
export const direccionMsNotifica = (base: string, clave: string): string => `${base.replace(/\/+$/, '')}/functions/v1/conta-msnotifica?k=${clave}`

export const MAX_DOCUMENTO = 25 * 1024 * 1024
export const cuantosDocumentos = (n: number): string => (n === 0 ? 'Sin documentos' : n === 1 ? '1 documento' : `${n} documentos`)
