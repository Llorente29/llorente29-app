// src/modules/conta/lib/seriesAsiento.ts
//
// E5a · Las series de asientos de cada empresa (Definiciones › Series, calcada de «Series de asientos» de ERP10;
// migración 20261214T0400). Núcleo puro: lee lo que devuelve la base y pone los nombres de la empresa elegida en
// NOMBRE_SERIE, que es donde los leen todas las pantallas (el Libro, el asiento, la recibida…). Sin leerlos todavía, o
// si no se pueden leer (la base sin la tanda E5a), los de siempre (NOMBRE_SERIE_DE_SIEMPRE).

import { NOMBRE_SERIE, NOMBRE_SERIE_DE_SIEMPRE, type Serie } from '@/modules/conta/lib/libro'

export interface FilaSerie {
  codigo: number
  descripcion: string
  /** Los asientos de la serie en el ejercicio (lo que añade Sumied: la columna gris «Asientos <año>»). */
  asientos: number
  /** Una de las cinco que Sumied usa sola (1, 2, 3, 4 y 9): no se borra. */
  deSiempre: boolean
  /** Tiene algún asiento, de cualquier ejercicio: no se borra. */
  conAsientos: boolean
}

export interface SeriesDeLaEmpresa { ejercicio: string | null; series: FilaSerie[] }

const num = (x: unknown): number => (typeof x === 'number' ? x : Number(x ?? 0) || 0)

/** Lo que devuelve conta_series_asiento, en su forma. Lo que no es una serie, fuera. */
export function seriesDe(r: unknown): SeriesDeLaEmpresa {
  const o = (r ?? {}) as { ejercicio?: unknown; series?: unknown }
  const lista = Array.isArray(o.series) ? o.series : []
  const series = lista.flatMap((x): FilaSerie[] => {
    const f = (x ?? {}) as Record<string, unknown>
    const codigo = num(f.codigo)
    const descripcion = typeof f.descripcion === 'string' ? f.descripcion : ''
    if (!codigo || !descripcion.trim()) return []
    return [{ codigo, descripcion, asientos: num(f.asientos), deSiempre: f.de_siempre === true, conAsientos: f.con_asientos === true }]
  }).sort((a, b) => a.codigo - b.codigo)
  return { ejercicio: typeof o.ejercicio === 'string' ? o.ejercicio : null, series }
}

/** Por qué no se puede borrar una serie (como lo dice la base); null si se puede. */
export function porQueNoSeBorra(f: FilaSerie): string | null {
  if (f.conAsientos) return 'Una serie con asientos no se puede borrar; solo cambiarle el nombre.'
  if (f.deSiempre) return `La serie ${f.codigo} la usa Sumied para apuntar solo: no se borra; solo se le cambia el nombre.`
  return null
}

/** Si lo escrito se puede guardar como nombre de la serie: no vacío, de 60 letras como mucho y distinto del que tiene. */
export function sePuedeGuardar(escrito: string, actual: string): boolean {
  const t = escrito.trim()
  return t.length > 0 && t.length <= 60 && t !== actual
}

/** El aviso de «Nueva»: Sumied aún no apunta en series que no sean las cinco (el CHECK de journal_entry). */
export const AVISO_NUEVA = 'Sumied aún no apunta en series nuevas: solo en la 1, 2, 3, 4 y 9. Sí se puede cambiar el nombre de cada una.'

// ── Los nombres de la empresa elegida, en NOMBRE_SERIE ──────────────────────────────────────────────────────────────

type Oyente = () => void
const oyentes = new Set<Oyente>()

/**
 * Pone en NOMBRE_SERIE los nombres de la empresa (los de su tabla; las que no tiene, los de siempre). Con null, los de
 * siempre. Avisa a quien escucha (el marco vuelve a pintar) solo si algo ha cambiado.
 */
export function ponerNombresDeSerie(series: readonly Pick<FilaSerie, 'codigo' | 'descripcion'>[] | null): void {
  const nuevos: Record<number, string> = { ...NOMBRE_SERIE_DE_SIEMPRE }
  for (const s of series ?? []) if (s.codigo in nuevos && s.descripcion.trim()) nuevos[s.codigo] = s.descripcion.trim()
  const claves = Object.keys(NOMBRE_SERIE_DE_SIEMPRE).map(Number) as Serie[]
  if (claves.every((k) => NOMBRE_SERIE[k] === nuevos[k])) return
  for (const k of claves) NOMBRE_SERIE[k] = nuevos[k]
  for (const o of oyentes) o()
}

/** Escucha los cambios de nombre de las series (devuelve cómo dejar de escuchar). */
export function escucharNombresDeSerie(o: Oyente): () => void {
  oyentes.add(o)
  return () => { oyentes.delete(o) }
}
