// SAL5 · El año elegido, entre las pestañas de una empresa.
import { describe, expect, it } from 'vitest'
import { recordar, type Recordado } from '@/modules/conta/empresa/ejercicioElegido'

/** Una visita detrás de otra: [empresa, ?ejercicio=, dirección]. */
const pasos = (...xs: [string, string | null, string][]) => xs.reduce<Recordado | null>((r, [e, a, d]) => recordar(r, e, a, d), null)!

describe('SAL5 · el año elegido', () => {
  it('se mantiene al pasar a otra pestaña, y el último elegido manda', () => {
    expect(pasos(['A', null, '1']).code).toBeNull()
    expect(pasos(['A', null, '1'], ['A', '2026', '2'], ['A', null, '3']).code).toBe('2026')
    expect(pasos(['A', '2026', '1'], ['A', null, '2'], ['A', '2027', '3'], ['A', null, '4']).code).toBe('2027')
  })
  it('otra empresa empieza en el año en curso, aunque la dirección siga diciendo 2026', () => {
    expect(pasos(['A', '2026', '1'], ['B', '2026', '1']).code).toBeNull()
    expect(pasos(['A', '2026', '1'], ['B', '2026', '1'], ['B', null, '2']).code).toBeNull()
    expect(pasos(['A', '2026', '1'], ['B', null, '2'], ['A', null, '3']).code).toBeNull()
  })
  it('un enlace a otra empresa con su año sí vale', () => {
    expect(pasos(['A', '2027', '1'], ['B', '2026', '2']).code).toBe('2026')
  })
  it('mirarlo dos veces da lo mismo', () => {
    const r = pasos(['A', '2026', '1'], ['B', '2026', '1'])
    expect(recordar(r, 'B', '2026', '1')).toEqual(r)
  })
})
