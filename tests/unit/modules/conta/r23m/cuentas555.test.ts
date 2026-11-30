// tests/unit/modules/conta/r23m/cuentas555.test.ts
//
// R23m · Qué 555 va con un nombre, para «Es un suplido recibido». Cuentas y nombres inventados (T11).
import { describe, expect, it } from 'vitest'
import { cuentaElegida, cuentasDelNombre } from '@/modules/conta/gestoria/r23m/cuentas555'

const c = (id: string, code: string, name: string) => ({ id, code, name, saldoCent: 0, coincide: false })
const cuentas = [c('a', '55500001', 'Suplidos SOCIEDAD INVENTADA UNO, S.L.'), c('b', '55500002', 'Suplidos Prueba Dos SL'), c('d', '55500003', 'Suplidos Prueba Dos Constitución')]

describe('R23m · la 555 de un nombre', () => {
  it('sin tildes, mayúsculas, comas ni «SL»: la que lleva todas sus palabras', () => {
    expect(cuentasDelNombre(cuentas, 'sociedad inventada uno sl').map((x) => x.code)).toEqual(['55500001'])
    expect(cuentaElegida(cuentas, 'Inventada Uno', '')).toBe('a')
  })
  it('si hay varias o ninguna, no elige: se elige en pantalla o se abre una nueva', () => {
    expect(cuentaElegida(cuentas, 'Prueba Dos', '')).toBeNull()
    expect(cuentaElegida(cuentas, 'Nadie', '')).toBeNull()
    expect(cuentaElegida(cuentas, 'Nadie', 'd')).toBe('d')
  })
})
