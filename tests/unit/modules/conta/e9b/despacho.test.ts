// tests/unit/modules/conta/e9b/despacho.test.ts
//
// E9b · paso 5 · El nombre del despacho en las pantallas (nada de «QBO» escrito a mano): el de la cuenta, o «el despacho».

import { describe, expect, it } from 'vitest'
import { DESPACHO_SIN_NOMBRE, loDecide, nombreDelDespacho } from '../../../../../src/modules/conta/lib/nombreDespacho'

describe('E9b · paso 5 · el nombre del despacho', () => {
  it('el guardado, sin espacios de más', () => expect(nombreDelDespacho('  Gestoría   Inventada Sur ')).toBe('Gestoría Inventada Sur'))
  it('sin nombre, «el despacho»', () => {
    for (const v of [null, undefined, '', '   ', 7]) expect(nombreDelDespacho(v)).toBe(DESPACHO_SIN_NOMBRE)
  })
  it('«Lo decide …»', () => {
    expect(loDecide('Gestoría Inventada Sur')).toBe('Lo decide Gestoría Inventada Sur')
    expect(loDecide('')).toBe('Lo decide el despacho')
  })
})
