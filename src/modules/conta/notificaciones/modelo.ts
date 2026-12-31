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
  /** LEC1 · Lo que calcula la base de una carta por revisar con lo que dice su documento. Nulo si no dice ningún plazo. */
  calculo?: Calculo | null
}
/**
 * «hasta»: cuándo acaba lo que hay que hacer. «recurso»: hasta cuándo se puede recurrir, que es opcional. «segura»: consta el día en que se notificó o
 * la carta escribe la fecha; si no, se cuenta desde que llegó el correo y puede acabar antes. «pasada»: contando así, ya habría acabado.
 */
export interface Calculo { que: 'obligacion' | 'recurso'; hasta?: string; recurso?: string; desde: string; segura: boolean; pasada: boolean }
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

type DeCarta = Partial<Pick<Notificacion, 'tipo' | 'origen' | 'asunto' | 'detalle' | 'propuesta' | 'calculo'>>
/** Recogida del correo, leída entera y sin plazo: tarjetas de NIF, concesiones, levantamientos de embargo… Nunca un requerimiento, una sanción o un embargo. */
export const noPideNada = (f: DeCarta): boolean =>
  f.origen === 'correo' && (f.tipo === 'otra' || (f.tipo === 'embargo' && /^levantamiento/i.test(f.asunto ?? ''))) && !f.propuesta?.plazo && !f.propuesta?.hasta && !/no ha podido leer/.test(f.detalle ?? '')

export type Prisa = 'falta' | 'duda' | 'normal' | 'nada'
/** Lo que queda, en palabras, y para qué. */
export function plazo(f: Pick<Notificacion, 'estado' | 'plazo_hasta' | 'abrir_hasta' | 'contestada_at'> & DeCarta, ahora: Date): { texto: string; detalle: string; prisa: Prisa } {
  if (f.estado === 'por_revisar' && noPideNada(f)) return { texto: 'Compruébala', detalle: 'la carta no da ningún plazo', prisa: 'duda' }
  if (f.estado === 'por_revisar') return porRevisar(f, ahora)
  if (f.estado === 'contestada') return { texto: `Contestada el ${fecha(f.contestada_at)}`, detalle: f.plazo_hasta ? `el plazo era el ${fecha(f.plazo_hasta)}` : '', prisa: 'nada' }
  if (f.estado === 'archivada') return { texto: 'Archivada', detalle: 'ya no avisa', prisa: 'nada' }
  if (f.estado === 'caducada') return { texto: `Pasó el ${fecha(f.abrir_hasta)}`, detalle: 'se da por notificada: el plazo corre', prisa: 'falta' }
  const d = dia(f)
  if (!d) return { texto: 'Sin plazo', detalle: 'no hay que contestar', prisa: 'nada' }
  const q = diasHasta(d, ahora), para = f.estado === 'abierta' ? 'contestar' : 'abrirla'
  const texto = q < 0 ? `Venció hace ${-q} ${q === -1 ? 'día' : 'días'}` : q === 0 ? 'Hoy' : q === 1 ? 'Mañana' : `Quedan ${q} días`
  return { texto, detalle: `para ${para}, ${fecha(d)}`, prisa: q <= 1 ? 'falta' : q <= 5 ? 'duda' : 'normal' }
}

/** LEC1 · Una por revisar: la fecha que sale de la carta, diciendo si es segura. Sin fecha no se inventa ninguna. */
function porRevisar(f: DeCarta, ahora: Date): { texto: string; detalle: string; prisa: Prisa } {
  const c = f.calculo, desde = c?.segura ? 'confírmalo en la carta' : 'contando desde el correo; puede acabar antes'
  if (c?.hasta) {
    const q = diasHasta(c.hasta, ahora)
    if (q < 0) return { texto: 'Puede estar vencida', detalle: c.segura ? `acababa el ${fecha(c.hasta)}` : `desde el correo, acababa el ${fecha(c.hasta)}`, prisa: 'falta' }
    return { texto: q === 0 ? 'Acaba hoy' : `${c.segura ? 'Hasta' : 'Como tarde,'} el ${fecha(c.hasta)}`, detalle: desde, prisa: q <= 1 ? 'falta' : q <= 5 ? 'duda' : 'normal' }
  }
  if (c?.que === 'recurso' && c.recurso) return diasHasta(c.recurso, ahora) < 0 ? { texto: 'No pide respuesta', detalle: `se podía recurrir hasta el ${fecha(c.recurso)}`, prisa: 'normal' }
    : { texto: 'Solo si se recurre', detalle: `${c.segura ? 'hasta' : 'como tarde,'} el ${fecha(c.recurso)}`, prisa: 'normal' }
  if (f.origen === 'correo' && !f.propuesta?.plazo && !/no ha podido leer/.test(f.detalle ?? '')) return { texto: 'Pon el plazo', detalle: 'la carta no dice ninguno', prisa: 'duda' }
  return { texto: 'Pon el plazo', detalle: 'puede estar ya corriendo', prisa: 'falta' }
}

/** Primero lo que ya está mal o puede estarlo, después por el día que manda, y al final lo que no tiene plazo y lo cerrado (lo último, arriba). */
export function ordenar(filas: readonly Notificacion[]): Notificacion[] {
  const grupo = (f: Notificacion) => (f.estado === 'caducada' || f.estado === 'por_revisar' ? (noPideNada(f) ? 0.5 : 0) : !pendiente(f.estado) ? 3 : dia(f) ? 1 : 2)
  // Entre las que faltan por revisar: por la fecha calculada; después las que no la tienen, y al final las que solo se pueden recurrir.
  const calculada = (f: Notificacion) => (f.estado !== 'por_revisar' ? '9998' : f.calculo?.hasta ?? (f.calculo?.que === 'recurso' ? `9999${f.calculo.recurso ?? ''}` : '9998'))
  return [...filas].sort((a, b) => grupo(a) - grupo(b) || (grupo(a) === 0 ? calculada(a).localeCompare(calculada(b)) : 0) || (grupo(a) === 1 ? dia(a)!.localeCompare(dia(b)!) : b.puesta_at.localeCompare(a.puesta_at)))
}

export type Pestana = 'pendientes' | 'vencidas' | 'revisar' | 'abrir' | 'contestar' | 'cerradas'
export const enPestana = (f: Pick<Notificacion, 'estado' | 'calculo'>, p: Pestana): boolean =>
  p === 'pendientes' ? pendiente(f.estado) : p === 'vencidas' ? f.estado === 'por_revisar' && !!f.calculo?.pasada : p === 'revisar' ? f.estado === 'por_revisar'
    : p === 'abrir' ? f.estado === 'sin_abrir' || f.estado === 'caducada' : p === 'contestar' ? f.estado === 'abierta' : !pendiente(f.estado)

export function pestanas(filas: readonly Notificacion[]): PestanaEstado[] {
  const n = (p: Pestana) => filas.filter((f) => enPestana(f, p)).length
  const todas: PestanaEstado[] = [
    { id: 'pendientes', etiqueta: 'Pendientes', n: n('pendientes'), siempre: true }, { id: 'vencidas', etiqueta: 'Pueden estar vencidas', n: n('vencidas') }, { id: 'revisar', etiqueta: 'Falta el plazo', n: n('revisar') },
    { id: 'abrir', etiqueta: 'Por abrir', n: n('abrir'), siempre: true }, { id: 'contestar', etiqueta: 'Por contestar', n: n('contestar'), siempre: true },
    { id: 'cerradas', etiqueta: 'Cerradas', n: n('cerradas'), siempre: true }]
  return todas.filter((p) => p.siempre || p.n > 0)
}
export const pestanaDe = (v: string | null): Pestana => (['vencidas', 'revisar', 'abrir', 'contestar', 'cerradas'].includes(v ?? '') ? v as Pestana : 'pendientes')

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

/** «30/12/2026, 21:40», en hora de Madrid. */
export const diaYHora = (iso: string): string =>
  new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Con qué se abre el formulario del plazo: lo que ya tiene; si no, lo leído en el documento; si no, hoy (o el último de los diez días si se pasó). La que ya llegó recogida, el día en que llegó: contar desde hoy alargaría el plazo. */
export function plazoInicial(n: Notificacion, hoy: string): Plazo {
  const abierta = n.estado === 'abierta', p = n.propuesta
  return {
    abierta: n.abierta_at ? diaMadrid(new Date(n.abierta_at)) : p?.abierta ? p.abierta : n.estado === 'caducada' ? diaMadrid(new Date(n.abrir_hasta)) : n.estado === 'por_revisar' ? diaMadrid(new Date(n.puesta_at)) : hoy,
    hasta: n.plazo_hasta ?? (abierta || !p?.hasta ? '' : n.calculo?.hasta ?? p.hasta), sin: (abierta && !n.plazo_hasta) || (n.estado === 'por_revisar' && noPideNada(n)), origen: 'leido',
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
