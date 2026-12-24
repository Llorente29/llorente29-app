// src/modules/conta/gestoria/g05/pausaVista.ts
//
// C4 (16/12/2026) · Cómo se dice en pantalla el estado de cada suscripción de GoCardless (PausaSuscripciones.tsx).
// Lo prueba tests/unit/modules/conta/c4/pausaVista.test.ts.

import { diaYHora } from '@/lib/fechas'
import type { SuscripcionPausable } from '@/modules/conta/services/gestoriaService'

const ddmm = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—')
const fechaHora = (iso: string | null) => (iso ? diaYHora(iso) : '')

/** Cómo está cada suscripción, en palabras de oficina. */
export function estadoDeSuscripcion(s: SuscripcionPausable): { texto: string; tono: 'verde' | 'ambar' | 'gris' } {
  if (s.estado === 'active') return { texto: `Activa · cobra el ${ddmm(s.proximo)}`, tono: 'verde' }
  if (s.estado === 'paused' && s.ultimo?.accion === 'pausar' && s.ultimo.estado === 'hecha') {
    return { texto: `Pausada por Sumied${s.ultimo.cuando ? ` el ${fechaHora(s.ultimo.cuando)}` : ''}${s.ultimo.quien ? ` (${s.ultimo.quien})` : ''}`, tono: 'ambar' }
  }
  if (s.estado === 'paused') return { texto: 'Pausada en GoCardless (no por Sumied)', tono: 'gris' }
  return { texto: s.estado, tono: 'gris' }
}
/** La pausó Sumied y sigue pausada: es de las que «Reanudar» devuelve. */
export const pausadaPorSumied = (s: SuscripcionPausable) => s.estado === 'paused' && s.ultimo?.accion === 'pausar' && s.ultimo.estado === 'hecha'

/**
 * PAU1 · Las activas que cobran en el próximo mes con cargos, que son las que se pausan: una anual que cobra más adelante no (GoCardless
 * escribiría a su cliente sin que nadie se lo haya explicado).
 */
export function lasQueSePausan(activas: readonly SuscripcionPausable[]): { mes: string | null; subs: SuscripcionPausable[] } {
  const mes = activas.flatMap((s) => (s.proximo ? [s.proximo.slice(0, 7)] : [])).sort()[0] ?? null
  return { mes, subs: activas.filter((s) => mes !== null && s.proximo?.slice(0, 7) === mes) }
}

/** PAU1 · Los clientes de la tanda a los que ningún aviso de cargo les ha explicado la pausa, una vez cada uno. */
export function sinExplicar(filas: readonly { id: string; cliente: string; hacer: boolean }[], explicadas: ReadonlySet<string>): string[] {
  return [...new Set(filas.filter((f) => f.hacer && !explicadas.has(f.id)).map((f) => f.cliente))]
}
