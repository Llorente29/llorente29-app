// tests/unit/modules/conta/inicioC06.test.ts
//
// C06 · El Inicio del producto vendido solo: lo que se decide sin base.

import { diaDeHoy, primerNombre, saludo, trimestreDe } from '@/modules/conta/lib/inicio'
import { ayerEnMadrid } from '@/modules/conta/services/inicioService'

describe('la cabecera', () => {
  it('saluda según la hora de Madrid', () => {
    expect(saludo(9)).toBe('Buenos días')
    expect(saludo(14)).toBe('Buenas tardes')
    expect(saludo(21)).toBe('Buenas noches')
    expect(saludo(3)).toBe('Buenas noches')
  })
  it('el primer nombre, o nada', () => {
    expect(primerNombre('Marta Inventada')).toBe('Marta')
    expect(primerNombre('  ')).toBeNull()
    expect(primerNombre(null)).toBeNull()
  })
  it('el día como la maqueta', () => {
    expect(diaDeHoy('2026-10-02')).toBe('Viernes 2 de octubre')
    expect(diaDeHoy('2026-10-13')).toBe('Martes 13 de octubre')
  })
  it('ayer a las 00:00 de Madrid, en invierno y en verano', () => {
    expect(ayerEnMadrid('2026-10-13')).toBe('2026-10-12T00:00:00+02:00')
    expect(ayerEnMadrid('2026-12-02')).toBe('2026-12-01T00:00:00+01:00')
    expect(ayerEnMadrid('2027-01-01')).toBe('2026-12-31T00:00:00+01:00')
  })
})

describe('los meses', () => {
  it('el trimestre natural', () => {
    expect(trimestreDe('2026-10-01')).toEqual({ desde: '2026-10-01', hasta: '2026-12-31', nombre: '4.º trimestre' })
    expect(trimestreDe('2026-08-01')).toEqual({ desde: '2026-07-01', hasta: '2026-09-30', nombre: '3.er trimestre' })
    expect(trimestreDe('2026-02-01').hasta).toBe('2026-03-31')
  })
})
