// Motor de Renta con casos INVENTADOS (T11): los reales viven fuera del repo
// (muestraReal.test.ts). Los números esperados salen de la ley, no del motor.
import { describe, it, expect } from 'vitest'
import { calcular, aplicarEscala } from '../../../src/modules/conta/renta/motor/calcular'
import { PARAMETROS_2025 as P } from '../../../src/modules/conta/renta/motor/parametros2025'

const madrid = P.autonomicos.MADRID

describe('Escalas de 2025', () => {
  it('estatal general por tramos', () => {
    // 12.450 × 9,5 % + 7.750 × 12 % + 15.000 × 15 % + 7.975,60 × 18,5 %
    expect(aplicarEscala(43_175_60, P.escalaGeneralEstatal)).toBe(5_838_24)
  })
  it('Madrid general por tramos', () => {
    expect(aplicarEscala(43_175_60, madrid.escalaGeneral)).toBe(5_189_91)
  })
  it('ahorro: 6.000 al 9,5 % y el resto al 10,5 %', () => {
    expect(aplicarEscala(15_000_00, P.escalaAhorroEstatal)).toBe(570_00 + 945_00)
  })
})

describe('Una renta inventada de nóminas en Madrid', () => {
  // 16.000 € brutos, 1.000 de Seguridad Social, 2.000 retenidos, 40 años.
  const r = calcular({ '0003': 16_000_00, '0013': 1_000_00, '0596': 2_000_00 }, { edad: 40, ccaa: 'MADRID' }, P).casillas
  it('rendimiento del trabajo y su reducción (art. 20)', () => {
    expect(r['0018']).toBe(15_000_00)
    expect(r['0019']).toBe(2_000_00)
    // 7.302 − 1,75 × (15.000 − 14.852) = 7.043
    expect(r['0023']).toBe(7_043_00)
    expect(r['0025']).toBe(13_000_00 - 7_043_00)
  })
  it('mínimos y cuotas', () => {
    expect(r['0511']).toBe(5_550_00)
    expect(r['0512']).toBe(5_956_65)
    expect(r['0532']).toBe(aplicarEscala(5_957_00, P.escalaGeneralEstatal) - aplicarEscala(5_550_00, P.escalaGeneralEstatal))
  })
  it('deducción del SMI: 340 € con 16.000 € de ingresos, sin pasar de la cuota', () => {
    expect(r['0414']).toBe(Math.min(340_00, r['0587']))
    expect(r['0610']).toBe(r['0595'] - 2_000_00)
  })
})

describe('Un autónomo inventado en estimación directa simplificada', () => {
  const r = calcular({ '0171': 30_000_00, '0186': 3_000_00, '0199': 1_000_00, '0604': 2_000_00 }, { edad: 35, ccaa: 'MADRID' }, P).casillas
  it('5 % de difícil justificación', () => {
    expect(r['0221']).toBe(26_000_00)
    expect(r['0222']).toBe(1_300_00)
    expect(r['0224']).toBe(24_700_00)
  })
  it('sin reducción por rentas bajas con más de 12.000 €', () => {
    expect(r['0233']).toBe(0)
    expect(r['0435']).toBe(24_700_00)
  })
  it('con inicio de actividad, el 20 %', () => {
    const i = calcular({ '0171': 30_000_00, '0186': 3_000_00 }, { edad: 35, ccaa: 'MADRID', inicioActividad: true }, P).casillas
    expect(i['0234']).toBe(redondo(0.2 * i['0231']))
  })
})

describe('Conjunta', () => {
  it('3.400 € de reducción, sin pasar de la base general', () => {
    const r = calcular({ '0003': 2_000_00 }, { edad: 40, ccaa: 'MADRID', conjunta: 'matrimonio', edadConyuge: 66 }, P).casillas
    expect(r['0491']).toBe(r['0435'])
    expect(r['0511']).toBe(5_550_00 + 1_150_00)
  })
})

function redondo(x: number) {
  return Math.round(x)
}
