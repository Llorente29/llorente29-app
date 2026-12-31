// src/modules/conta/gestoria/cuotas/quienPrepara.ts
//
// PAP1 · Lo que se dice de quién cambió y quién aprobó un cobro. Puro. Lo prueba tests/unit/modules/conta/gestoria/cuotas/pedirAprobacion.test.tsx.
import type { QuienPrepara } from './datos'

export const cambiosTexto = (n: number) => `${n} cambio${n === 1 ? '' : 's'}`

/** Lo que se le dice a quien va a aprobar algo que ha cambiado; null si no ha cambiado nada. */
export function avisoDeLoPropio(q: QuienPrepara | null | undefined): string | null {
  if (!q || q.mios === 0) return null
  const que = q.n === 1 ? 'El único cambio de este cobro lo has hecho tú' : q.mios === q.n ? `Los ${q.n} cambios de este cobro los has hecho tú` : `${q.mios} de los ${q.n} cambios de este cobro ${q.mios === 1 ? 'lo' : 'los'} has hecho tú`
  return `${que}. Puedes aprobarlo, y quedará escrito que lo cambiaste y lo aprobaste tú.`
}

/** Quién preparó lo que está aprobado; null si no se apuntó (una aprobación de antes) o si no había cambios de nadie. */
export function quienPreparo(q: QuienPrepara | null | undefined): string | null {
  const a = q?.aprobada
  if (!a || (a.cambios === 0 && !a.pedida_por)) return null
  if (a.misma_persona) return `Lo cambió y lo aprobó la misma persona (${cambiosTexto(a.cambios)}).`
  return [a.pedida_por ? `Lo pidió ${a.pedida_por}.` : null, a.propios > 0 ? `Quien aprobó había hecho ${a.propios} de los ${cambiosTexto(a.cambios)}.` : null].filter(Boolean).join(' ') || null
}
