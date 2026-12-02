// src/modules/conta/gestoria/r22/revision.ts
//
// R22b · Lo revisado de cada factura («Está bien» / «Hay un error», conta_factura_revision, la 1925) frente a las
// facturas de la revisión (borradores.ts). Puro: no lee ni escribe nada.
//
// Una revisión vale para su factura solo si se hizo sobre el MISMO total: si lo mandado a Cegid cambia después, la
// factura vuelve a estar sin revisar (y lo dice). Así «Todo correcto» nunca da el visto bueno a una factura que ya no es
// la que se miró. La base lo comprueba otra vez (conta_factura_revision_todo_correcto: N facturas bien, con su total).
// R22e · Y si después de revisarla se marcó o se deshizo un suplido (Borrador.suplidosAt), la factura ya no es la que se
// miró: también vuelve a estar sin revisar, aunque el total sea el mismo.
// R22f · «Corregir» sustituye a «Hay un error»: la revisión se hace sobre lo MANDADO de la factura (Borrador.mandadoCent,
// que no cambia con lo que no se factura), y una corrección hecha o deshecha después de revisarla también la deja sin
// revisar. Las de «Hay un error» que ya estén guardadas se siguen viendo como antes. «· N corregidas» cuenta las facturas
// con alguna corrección o suplido vivos.
// R23v (01/12, Julio: «Ha cambiado» sin decir qué) · Una revisada cuyo importe cambió dice en palabras qué entró o salió
// después de revisarla (queHaCambiado: las líneas con mandada_at o deshecha_at posteriores), y quién lo hizo.
// Lo prueba tests/unit/modules/conta/r22/revision.test.ts.

import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { Borrador, MovimientoDeLinea } from './borradores'

export type EstadoRevision = 'bien' | 'error'
export interface RevisionGuardada {
  cliente: number
  serie: string
  totalCent: number
  estado: EstadoRevision
  frase: string | null
  quien: string | null
  at: string
  /** R23r · «Revisada al decidir: …» si la escribió una decisión de una persona (2340), y cuándo se decidió. */
  porDecision?: string | null
  decisionAt?: string | null
}

/** Lo que se ve de cada factura: sin revisar, bien, con error, o revisada con otro total (vuelve a estar sin revisar). */
export type EstadoFactura =
  | { que: 'sin_revisar' }
  | { que: 'bien'; quien: string | null; at: string; porDecision?: string | null }
  | { que: 'error'; frase: string; quien: string | null; at: string }
  | { que: 'cambiada'; antesCent: number; porSuplido?: boolean; porCorreccion?: boolean; /** R23v · Cuándo se revisó. */ revisadaAt?: string }

/**
 * R23u · Lo revisado, por la clave de la factura («<serie>|<cliente>»; la simplificada, «S|<cobro>»): un mismo cliente puede
 * tener factura en la serie 1 y en la 3 (la 54 de QBO). Por el cliente solo, como antes, si se lee así.
 */
export type Revisiones = ReadonlyMap<number | string, RevisionGuardada>

export function estadoDe(f: Borrador, revisiones: Revisiones): EstadoFactura {
  const r = revisiones.get(f.clave) ?? revisiones.get(f.cliente.codigo)
  if (!r || r.serie !== f.serie) return { que: 'sin_revisar' }
  const mandado = f.mandadoCent ?? f.totalCent
  if (r.totalCent !== mandado) return { que: 'cambiada', antesCent: r.totalCent, revisadaAt: r.at }
  if (f.suplidosAt && Date.parse(f.suplidosAt) > Date.parse(r.at)) return { que: 'cambiada', antesCent: r.totalCent, porSuplido: true }
  if (f.correccionesAt && Date.parse(f.correccionesAt) > Date.parse(r.at)) return { que: 'cambiada', antesCent: r.totalCent, porCorreccion: true }
  // R23r · Una revisada al decidir dice cuándo se decidió (no cuándo se apuntó) y qué se decidió.
  return r.estado === 'bien' ? { que: 'bien', quien: r.quien, at: r.porDecision && r.decisionAt ? r.decisionAt : r.at, ...(r.porDecision ? { porDecision: r.porDecision } : {}) } : { que: 'error', frase: r.frase ?? '', quien: r.quien, at: r.at }
}

export interface Avance {
  total: number
  revisadas: number
  conError: number
  /** Todas revisadas y ninguna con error: se puede dar el visto bueno. */
  todasBien: boolean
  /** R22f · Las facturas con alguna corrección o suplido vivos. */
  corregidas: number
}

export function avance(fs: readonly Borrador[], revisiones: Revisiones): Avance {
  let revisadas = 0
  let conError = 0
  let corregidas = 0
  for (const f of fs) {
    if (f.suplidos?.length || f.fuera?.length || f.lineas.some((l) => l.correccion)) corregidas += 1
    const e = estadoDe(f, revisiones)
    if (e.que === 'bien' || e.que === 'error') revisadas += 1
    if (e.que === 'error') conError += 1
  }
  return { total: fs.length, revisadas, conError, todasBien: fs.length > 0 && revisadas === fs.length && conError === 0, corregidas }
}

/** La frase del avance, arriba: «Revisadas 40 de 187 · 3 corregidas» (y «· 2 con error», si quedan de antes). */
export function fraseAvance(a: Avance): string {
  const n = (x: number) => x.toLocaleString('es-ES')
  return `Revisadas ${n(a.revisadas)} de ${n(a.total)}${a.corregidas ? ` · ${n(a.corregidas)} ${a.corregidas === 1 ? 'corregida' : 'corregidas'}` : ''}${a.conError ? ` · ${n(a.conError)} con error` : ''}`
}

// R23r (30/11, Julio: «si se han revisado, ¿cuántas veces hay que revisar de nuevo?») · Lo que falta por revisar es lo
// único pendiente. Una factura con «Está bien» sobre su importe actual no vuelve a pedir que se mire: sus avisos dejan de
// contar en la píldora «Con avisos», en los filtros y en la lista de avisos (en su panel se ven en gris, como ya vistos).
// Una marcada con «Hay un error» (de antes del R22f) cuenta como revisada, como en el avance: sale en Pendientes.

/** Si la factura falta por revisar: sin «Está bien» o revisada con otro importe («Ha cambiado»). */
export function faltaPorRevisar(f: Borrador, revisiones: Revisiones): boolean {
  const e = estadoDe(f, revisiones).que
  return e === 'sin_revisar' || e === 'cambiada'
}

/** Las facturas que faltan por revisar, en su orden: «Sin revisar (N)». Son las que no cuenta «Revisadas X de N». */
export const sinRevisar = (fs: readonly Borrador[], revisiones: Revisiones): Borrador[] => fs.filter((f) => faltaPorRevisar(f, revisiones))

/** Las facturas que faltan por revisar y tienen avisos: «Con avisos (N)». Las ya revisadas no cuentan. */
export const conAvisosSinRevisar = (fs: readonly Borrador[], revisiones: Revisiones): Borrador[] =>
  fs.filter((f) => f.avisos.length > 0 && faltaPorRevisar(f, revisiones))

export type FiltroFacturas = 'todas' | 'sin_revisar' | 'con_avisos'

/** Las facturas que se ven con el filtro y el buscador (nombre, código o NIF). */
export function filtrarFacturas(fs: readonly Borrador[], revisiones: Revisiones, filtro: FiltroFacturas, busqueda: string): Borrador[] {
  const q = sinTildes(busqueda.trim())
  return fs.filter((f) => (filtro === 'todas' || (faltaPorRevisar(f, revisiones) && (filtro === 'sin_revisar' || f.avisos.length > 0)))
    && (!q || sinTildes(f.cliente.nombre).includes(q) || String(f.cliente.codigo).includes(q) || sinTildes(f.cliente.nif ?? '').includes(q)))
}
const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Después de «Está bien» en la factura `desde` (su clave): la siguiente que falta por revisar detrás de ella y, si no
 * queda ninguna detrás, la primera de delante. null si no queda ninguna (sin contar `desde`).
 */
export function siguienteSinRevisar(fs: readonly Borrador[], revisiones: Revisiones, desde: string): string | null {
  const i = fs.findIndex((f) => f.clave === desde)
  const orden = [...fs.slice(i + 1), ...fs.slice(0, Math.max(0, i))]
  return orden.find((f) => f.clave !== desde && faltaPorRevisar(f, revisiones))?.clave ?? null
}

/** R23v · Lo que cambió en una factura después de revisarla, en palabras. */
export interface CambioExplicado {
  /** Una frase por línea que entró o salió: «Se añadió el cobro de 121,00 € del 27/11: «Trámite contrato laboral»». */
  frases: string[]
  /** Lo que entró menos lo que salió da justo la diferencia de importe: lo dicho es TODO lo que cambió. */
  explica: boolean
  /** Quién lo hizo y cuándo (la última línea que entró), si se sabe. */
  quien: string | null
  at: string | null
}

const MAX_TEXTO_CAMBIO = 90
const corto = (t: string) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > MAX_TEXTO_CAMBIO ? `${x.slice(0, MAX_TEXTO_CAMBIO - 1).trimEnd()}…` : x }
const diaMes = (fecha: string | null) => (fecha && /^\d{4}-\d{2}-\d{2}/.test(fecha) ? ` del ${fecha.slice(8, 10)}/${fecha.slice(5, 7)}` : '')
const fraseMovimiento = (m: MovimientoDeLinea) =>
  `${m.que === 'entra' ? 'Se añadió' : 'Se quitó'} el cobro de ${euros(m.totalCent)}${diaMes(m.fecha)}${m.texto.trim() ? `: «${corto(m.texto)}»` : ''}`

/**
 * R23v · Qué entró o salió de la factura después de revisarla (`revisadaAt`), con lo que traen sus líneas (mandada_at y
 * deshecha_at). Un cobro que salió y volvió a entrar igual («Volver a mandar») no cuenta. null si no se sabe nada.
 */
export function queHaCambiado(f: Pick<Borrador, 'movimientos' | 'mandadoCent' | 'totalCent'>, antesCent: number, revisadaAt: string | undefined): CambioExplicado | null {
  if (!revisadaAt || !f.movimientos?.length) return null
  const desde = Date.parse(revisadaAt)
  let ms = f.movimientos.filter((m) => Date.parse(m.at) > desde)
  const igual = (a: MovimientoDeLinea, b: MovimientoDeLinea) => a.gcCobroId === b.gcCobroId && a.totalCent === b.totalCent && a.que !== b.que
  ms = ms.filter((m) => !ms.some((o) => igual(m, o)))
  if (!ms.length) return null
  ms.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const neto = ms.reduce((t, m) => t + (m.que === 'entra' ? m.totalCent : -m.totalCent), 0)
  const ultima = [...ms].reverse().find((m) => m.que === 'entra') ?? ms[ms.length - 1]
  return { frases: ms.map(fraseMovimiento), explica: neto === (f.mandadoCent ?? f.totalCent) - antesCent, quien: ultima.por, at: ultima.at }
}
