// Conjunta o individual, con casos inventados calculados a mano.
import { describe, it, expect } from 'vitest'
import { compararTributacion } from '../../../src/modules/conta/renta/motor/tributacion'
import { PARAMETROS_2025 as P } from '../../../src/modules/conta/renta/motor/parametros2025'

const madrid = (edad: number) => ({ edad, ccaa: 'MADRID' })

describe('Conjunta o individual (arts. 82–84)', () => {
  it('un sueldo y el cónyuge sin rentas: conjunta, 3.400 € menos de base al 15 % + 12,8 %', () => {
    const c = compararTributacion({ miembros: [{ entrada: { '0003': 30_000_00 }, datos: madrid(45) }, { entrada: {}, datos: madrid(44) }] }, P)
    expect(c.mejor).toBe('conjunta')
    expect(c.conjunta?.casillas['0491']).toBe(3_400_00)
    // 3.400 × (15 % estatal + 12,8 % Madrid) = 945,20
    expect(c.ahorro).toBe(945_20)
    expect(c.individuales[1].casillas['0670']).toBe(0)
  })

  it('dos sueldos iguales: individual', () => {
    const c = compararTributacion({ miembros: [{ entrada: { '0003': 30_000_00 }, datos: madrid(45) }, { entrada: { '0003': 30_000_00 }, datos: madrid(44) }] }, P)
    expect(c.mejor).toBe('individual')
    // en conjunta, 2.000 € de otros gastos para los dos juntos (art. 84.1)
    expect(c.conjunta?.casillas['0019']).toBe(2_000_00)
    expect(c.ahorro).toBeGreaterThan(0)
  })

  it('monoparental con un hijo menor: 2.150 € menos de base', () => {
    const c = compararTributacion({ miembros: [{ entrada: { '0003': 25_000_00 }, datos: madrid(40) }], descendientes: [{ edad: 5, de: 0 }] }, P)
    expect(c.mejor).toBe('conjunta')
    expect(c.conjunta?.casillas['0491']).toBe(2_150_00)
    // 2.150 × 27,8 % = 597,70
    expect(c.ahorro).toBe(597_70)
    // el hijo entero en las dos
    expect(c.individuales[0].casillas['0513']).toBe(2_400_00)
    expect(c.conjunta?.casillas['0513']).toBe(2_400_00)
  })

  it('el hijo de los dos va a medias en cada individual y entero en la conjunta', () => {
    const c = compararTributacion({ miembros: [{ entrada: { '0003': 30_000_00 }, datos: madrid(45) }, { entrada: { '0003': 10_000_00 }, datos: madrid(44) }], descendientes: [{ edad: 10, de: 'ambos' }] }, P)
    expect(c.individuales[0].casillas['0513']).toBe(1_200_00)
    expect(c.individuales[1].casillas['0513']).toBe(1_200_00)
    expect(c.conjunta?.casillas['0513']).toBe(2_400_00)
  })

  it('sin hijos menores no hay monoparental', () => {
    const c = compararTributacion({ miembros: [{ entrada: { '0003': 25_000_00 }, datos: madrid(60) }], descendientes: [{ edad: 22, de: 0 }] }, P)
    expect(c.conjunta).toBeUndefined()
    expect(c.mejor).toBe('individual')
    expect(c.sinConjunta).toMatch(/monoparental/)
  })

  it('planes de pensiones: el límite del 30 % es de cada partícipe con sus rendimientos', () => {
    const c = compararTributacion({
      miembros: [
        { entrada: { '0003': 30_000_00 }, datos: { ...madrid(45), previsionSocial: { propias: 1_500_00 } } },
        { entrada: { '0003': 4_000_00 }, datos: { ...madrid(44), previsionSocial: { propias: 1_500_00 } } },
      ],
    }, P)
    // 1.500 del primero y 30 % de (4.000 − 2.000) = 600 del segundo
    expect(c.conjunta?.casillas['0468']).toBe(2_100_00)
  })

  it('dos autónomos: cada uno con su tope de difícil justificación', () => {
    const act = { '0171': 30_000_00, '0186': 5_000_00 }
    const c = compararTributacion({ miembros: [{ entrada: act, datos: madrid(45) }, { entrada: act, datos: madrid(44) }] }, P)
    // 5 % de 25.000 = 1.250 cada uno, sin llegar a 2.000: 2 × 23.750
    expect(c.conjunta?.casillas['0222']).toBe(1_250_00)
    expect(c.conjunta?.actividades?.[0]['0222']).toBe(1_250_00)
    expect(c.conjunta?.casillas['0231']).toBe(47_500_00)
    expect(c.individuales[1].casillas['0231']).toBe(23_750_00)
    expect(c.mejor).toBe('individual')
  })

  it('un cónyuge en directa normal y otro en simplificada: la conjunta sale y su (0231) es la suma de las dos individuales', () => {
    const act = { '0171': 30_000_00, '0186': 5_000_00 }
    const c = compararTributacion({ miembros: [{ entrada: act, datos: { ...madrid(45), modalidad: 'normal' } }, { entrada: act, datos: madrid(44) }] }, P)
    expect(c.sinConjunta).toBeUndefined()
    // normal: 30.000 − 5.000 = 25.000 · simplificada: 25.000 − 5 % (1.250) = 23.750
    expect(c.individuales[0].casillas['0231']).toBe(25_000_00)
    expect(c.individuales[1].casillas['0231']).toBe(23_750_00)
    expect(c.conjunta?.casillas['0231']).toBe(48_750_00)
    // la difícil justificación solo cuenta a quien está en simplificada
    expect(c.conjunta?.casillas['0222']).toBeUndefined()
    expect(c.conjunta?.actividades?.[0]['0222']).toBe(1_250_00)
  })

  it('un mismo contribuyente con actividades en dos modalidades: error claro (art. 28.1)', () => {
    const act = { '0171': 30_000_00, '0186': 5_000_00 }
    const extra = { casillas: { '0171': 10_000_00 }, modalidad: 'simplificada' as const }
    expect(() => compararTributacion({ miembros: [{ entrada: act, datos: { ...madrid(45), modalidad: 'normal', actividades: [extra] } }] }, P)).toThrow(/28\.1/)
  })
})
