// src/modules/conta/facturacion/recibos/seleccionRecobro.ts
//
// SEL3 · La misma barra del cobro (SEL1) en el recobro: filtros por camino (RS1), nº de aviso, deuda desde/hasta,
// antigüedad y promesa, y la marca de «lo que sale hoy». Puro: no lee nada.
// La marca es de «Hoy toca»: por defecto sale todo lo preparado; lo desmarcado NO sale hoy y vuelve mañana (el calendario
// CAL3 no se toca: solo cuenta los avisos enviados). Reclamados y con promesa no se pueden marcar (no salen solos).

import type { Camino } from '../../../../../supabase/functions/_shared/cobros/camino.ts'
import { euros } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import type { FilaRecibo } from './modelo'
import { puedeReclamar, totalAPagar, type PreparadoHoy } from './reclamar'

export interface FiltrosRecobro {
  camino: '' | Camino
  /** Nº del aviso que toca (0: la suspensión). Vacío: todos. */
  aviso: string
  /** Deuda (euros) desde / hasta, tecleada tal cual. */
  deudaDesde: string
  deudaHasta: string
  /** Días desde la devolución, como mínimo. */
  diasDesde: string
  promesa: '' | 'con' | 'sin'
}
export const FILTROS_RECOBRO_VACIOS: Readonly<FiltrosRecobro> = { camino: '', aviso: '', deudaDesde: '', deudaHasta: '', diasDesde: '', promesa: '' }

export const hayFiltroRecobro = (f: FiltrosRecobro) => Object.keys(FILTROS_RECOBRO_VACIOS).some((k) => f[k as keyof FiltrosRecobro] !== FILTROS_RECOBRO_VACIOS[k as keyof FiltrosRecobro])

/** «12,50» o «12.5» → 1250 céntimos; vacío o ilegible → null (el filtro no se aplica). */
export function aCent(s: string): number | null {
  const t = s.trim().replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')
  if (!t || !/^\d+(\.\d{1,2})?$/.test(t)) return null
  return Math.round(Number(t) * 100)
}

const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** El aviso que toca hoy: su número, 0 para la suspensión, null si hoy no toca nada. */
export const avisoQueToca = (f: Pick<FilaRecibo, 'tocaHoy'>): number | null => (f.tocaHoy ? (f.tocaHoy.tipo === 'aviso' ? f.tocaHoy.n : f.tocaHoy.tipo === 'suspension' ? 0 : null) : null)

export function filtrarRecobro(fs: readonly FilaRecibo[], f: FiltrosRecobro, hoy: string): FilaRecibo[] {
  const desde = aCent(f.deudaDesde)
  const hasta = aCent(f.deudaHasta)
  const dd = f.diasDesde.trim() === '' ? null : Number(f.diasDesde)
  return fs.filter((x) => {
    if (f.camino && x.camino !== f.camino) return false
    if (f.aviso !== '' && avisoQueToca(x) !== Number(f.aviso)) return false
    if (desde !== null && x.debeCent < desde) return false
    if (hasta !== null && x.debeCent > hasta) return false
    if (dd !== null && Number.isFinite(dd) && (!x.devueltoEl || dias(x.devueltoEl, hoy) < dd)) return false
    if (f.promesa === 'con' && !x.promesaCrm) return false
    if (f.promesa === 'sin' && x.promesaCrm) return false
    return true
  })
}

/** Un reclamado (RS1 encendido) no sale solo: lo decide una persona. */
export const esReclamado = (f: Pick<FilaRecibo, 'camino'>, caminoEncendido: boolean) => caminoEncendido && f.camino === 'reclamado'

/** Por qué una fila no se puede marcar (null: se puede). Solo se marca lo que hoy toca y puede salir. */
export function noSeMarca(f: FilaRecibo, preparados: ReadonlySet<string>, caminoEncendido = true): string | null {
  if (esReclamado(f, caminoEncendido)) return 'Lo ha reclamado el cliente: no sale solo, lo decide una persona'
  if (preparados.has(f.clave)) return null
  const p = puedeReclamar(f)
  if (!p.puede) return p.porque
  return 'Hoy no sale ningún aviso para este recibo (sin correo, ya suspendido o recogido en otro recibo del mismo cliente)'
}

/** Lo que sale hoy: los preparados menos los desmarcados. */
export const losMarcados = (listos: readonly PreparadoHoy[], desmarcados: ReadonlySet<string>) => listos.filter((p) => !desmarcados.has(p.f.clave))
export const totalMarcado = (m: readonly PreparadoHoy[]) => m.reduce((s, p) => s + totalAPagar(p.f), 0)

/** La frase de la barra: «3 de 5 marcados · 1.234,56 €». */
export function resumenMarca(listos: readonly PreparadoHoy[], desmarcados: ReadonlySet<string>): string {
  const m = losMarcados(listos, desmarcados)
  return `${m.length} de ${listos.length} marcados · ${euros(totalMarcado(m))}`
}

/** Marcar o desmarcar un grupo (los que se ven). Devuelve el conjunto nuevo de desmarcados. */
export function marcarGrupo(claves: readonly string[], marcar: boolean, desmarcados: ReadonlySet<string>): Set<string> {
  const s = new Set(desmarcados)
  for (const c of claves) { if (marcar) s.delete(c); else s.add(c) }
  return s
}
