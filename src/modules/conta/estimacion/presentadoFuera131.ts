// src/modules/conta/estimacion/presentadoFuera131.ts
//
// M131d2 · Lo puro del «Presentado fuera de Sumied» del 131 (importes tecleados y aritmética del impreso).
import type { Casillas131 } from './modulos'

/** «1.234,56» o «1234.56» → céntimos; null si no es un importe. */
export function centimos131(s: string): number | null {
  const v = s.trim().replace(/\s/g, '')
  if (!v) return null
  let n: string
  if (v.includes(',')) {
    if (!/^-?\d{1,3}(\.\d{3})*(,\d{1,2})?$|^-?\d+(,\d{1,2})?$/.test(v)) return null
    n = v.replace(/\./g, '').replace(',', '.')
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(v)) n = v.replace(/\./g, '') // «12.500» son miles, no 12,50
  else if (/^-?\d+(\.\d{1,2})?$/.test(v)) n = v
  else return null
  return Math.round(Number(n) * 100)
}

/** Lo que falla de las 15 casillas tecleadas (null si cuadra): lo mismo que comprueba la base. */
export function errorCasillas131(c: Casillas131): string | null {
  if (c['07'] !== c['02'] + c['04'] + c['06']) return 'La casilla 07 no es 02 + 04 + 06.'
  if (c['10'] !== c['07'] - c['08'] - c['09']) return 'La casilla 10 no es 07 − 08 − 09.'
  if (c['13'] !== c['10'] - c['11'] - c['12']) return 'La casilla 13 no es 10 − 11 − 12.'
  if (c['15'] !== c['13'] - c['14']) return 'La casilla 15 no es 13 − 14.'
  return null
}
