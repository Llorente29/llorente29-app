// src/modules/conta/nucleo/listado/fechaDeOtroAnio.ts
//
// SAL4 · Escribir una fecha de otro año lleva a ese ejercicio. Puro.

/**
 * Al escribir una fecha (`cual`): su ejercicio y las dos fechas dentro de él. Manda la que se acaba de escribir; la otra se queda
 * si cabe, y si no, en el principio o el final. null si ningún ejercicio tiene esa fecha.
 */
export function fechasAlEscribir<E extends { inicio: string; fin: string }>(
  ejercicios: readonly E[], cual: 'desde' | 'hasta', escrita: string, otra: string,
): { ejercicio: E; desde: string; hasta: string } | null {
  const ejercicio = ejercicios.find((e) => escrita >= e.inicio && escrita <= e.fin)
  if (!ejercicio) return null
  const cabe = otra >= ejercicio.inicio && otra <= ejercicio.fin
  if (cual === 'desde') return { ejercicio, desde: escrita, hasta: !cabe ? ejercicio.fin : otra < escrita ? escrita : otra }
  return { ejercicio, desde: !cabe ? ejercicio.inicio : otra > escrita ? escrita : otra, hasta: escrita }
}
