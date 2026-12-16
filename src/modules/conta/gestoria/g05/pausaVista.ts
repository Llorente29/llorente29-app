// src/modules/conta/gestoria/g05/pausaVista.ts
//
// C4 (16/12/2026) · Cómo se dice en pantalla el estado de cada suscripción de GoCardless (PausaSuscripciones.tsx).
// Lo prueba tests/unit/modules/conta/c4/pausaVista.test.ts.

import type { SuscripcionPausable } from '@/modules/conta/services/gestoriaService'

const ddmm = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—')
const fechaHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '')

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

