// REN13 · Las reducciones por rentas bajas y la deducción de los sueldos bajos, como salen en rentas de 2025 presentadas. Casos inventados.
import { describe, expect, it } from 'vitest'
import { calcular } from '@/modules/conta/renta/motor/calcular'
import { PARAMETROS_2025 as P } from '@/modules/conta/renta/motor/parametros2025'
import { PARAMETROS_2026 } from '@/modules/conta/renta/motor/parametros2026'

const YO = { edad: 40, ccaa: 'MADRID' }
describe('las demás rentas cuentan enteras (arts. 20 y 32.2)', () => {
  it('los intereses y dividendos suben las rentas de la reducción de actividades', () => {
    // 9.000 − 5 % = 8.550; con 100 de intereses, 8.650: 1.620 − 0,405 × 650.
    const c = calcular({ '0171': 9_000_00, '0027': 100_00 }, YO, P).casillas
    expect(c['0233']).toBe(1_620_00 - 263_25)
  })
  it('con más de 6.500 € de dividendos no hay reducción ni deducción de sueldos bajos', () => {
    const sin = calcular({ '0003': 16_000_00 }, YO, P).casillas, con = calcular({ '0003': 16_000_00, '0029': 7_000_00 }, YO, P).casillas
    expect(sin['0023']).toBeGreaterThan(0)
    expect(sin['0414']).toBeGreaterThan(0)
    expect(con['0023']).toBe(0)
    expect(con['0414']).toBeUndefined()
  })
  it('un alquiler cuenta por su neto antes de la reducción por vivienda', () => {
    const casa = { ingresos: 7_000_00, gastos: 0, reduccion: 60 as const }
    expect(calcular({ '0003': 16_000_00 }, { ...YO, inmueblesAlquilados: [casa] }, P).casillas['0023']).toBe(0)
    // El que llega ya sumado (la pre-renta con las casas del año anterior), por lo que trae.
    expect(calcular({ '0003': 16_000_00, '0156': 7_000_00 }, YO, P).casillas['0023']).toBe(0)
  })
})
describe('la reducción de actividades con sueldo o con módulos (art. 32.2.3.º)', () => {
  it('con la del trabajo no pasa de 3.700 € entre las dos', () => {
    const c = calcular({ '0003': 5_000_00, '0171': 2_500_00 }, YO, P).casillas
    expect(c['0023']).toBe(3_000_00)
    expect(c['0233']).toBe(700_00)
    expect(calcular({ '0003': 8_000_00, '0171': 1_000_00 }, YO, P).casillas['0233']).toBe(0)
  })
  it('se reparte en proporción entre directa y módulos', () => {
    const c = calcular({ '0171': 1_000_00 }, { ...YO, agrarias: [{ productos: [{ producto: 'cereales_citricos_horticolas_olivar', ingresos: 10_000_00 }] }] }, PARAMETROS_2026).casillas
    const total = c['0233'] + c['1559']
    expect(total).toBe(1_620_00)
    expect(c['0233']).toBe(Math.round((1_620_00 * c['0231']) / (c['0231'] + c['1558'])))
  })
})
describe('la deducción de los sueldos bajos (DA 61.ª)', () => {
  it('llega hasta la cuota de la base general, sin contar la del ahorro', () => {
    // La deducción entera es de 340 €; de la base general solo sale una cuota pequeña y los intereses pagan aparte.
    const c = calcular({ '0003': 16_000_00, '0013': 1_000_00, '0027': 6_400_00 }, YO, P).casillas
    const general = c['0532'] + c['0533']
    expect(general).toBeGreaterThan(0)
    expect(general).toBeLessThan(340_00)
    expect(c['0587']).toBeGreaterThan(general)
    expect(c['0414'] ?? 0).toBe(general)
  })
  it('no la lleva quien solo cobra pensión o paro', () => {
    expect(calcular({ '0003': 16_000_00 }, { ...YO, sinSueldo: true }, P).casillas['0414']).toBeUndefined()
  })
})
