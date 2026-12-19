// src/modules/conta/estimacion/presentadoFuera131.ts
//
// M131d2 · Lo puro del «Presentado fuera de Sumied» del 131 (importes tecleados y aritmética del impreso).
import type { Casillas131 } from './modulos'

/** «1.234,56» o «1234.56» → céntimos; null si no es un importe. */
export function centimos131(s: string): number | null {
  const v = s.trim().replace(/\s/g, '')
  if (!v) return null
  const n = Number(v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v)
  return Number.isFinite(n) ? Math.round(n * 100) : null
}

/** Lo que falla de las 15 casillas tecleadas (null si cuadra): lo mismo que comprueba la base. */
export function errorCasillas131(c: Casillas131): string | null {
  if (c['07'] !== c['02'] + c['04'] + c['06']) return 'La casilla 07 no es 02 + 04 + 06.'
  if (c['10'] !== c['07'] - c['08'] - c['09']) return 'La casilla 10 no es 07 − 08 − 09.'
  if (c['13'] !== c['10'] - c['11'] - c['12']) return 'La casilla 13 no es 10 − 11 − 12.'
  if (c['15'] !== c['13'] - c['14']) return 'La casilla 15 no es 13 − 14.'
  return null
}
