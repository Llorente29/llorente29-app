// Renta · P1 · Los seis ejemplos inventados, fijados al céntimo (diseño de la primera pantalla, §2.6 y §7.1): si el motor
// cambia, esta prueba lo dice. Los importes están en céntimos. Resultado (0670): positivo a ingresar, negativo a devolver.
import { describe, expect, it } from 'vitest'
import { EJEMPLOS, EJERCICIO_EJEMPLOS, calcularEjemplo } from '@/modules/conta/renta/pantalla/ejemplos'
import { ETIQUETA_SENTIDO, euros, importeDeCasilla, sentido } from '@/modules/conta/renta/pantalla/formato'

const individual = (id: string) => {
  const c = calcularEjemplo(EJEMPLOS.find((e) => e.id === id)!)
  if (c.tipo !== 'individual') throw new Error(`${id} no es individual`)
  return c
}

describe('Ejemplos inventados · los seis, al céntimo', () => {
  it('son seis, del ejercicio 2025, con ids E1…E6 y nombres que se ven inventados', () => {
    expect(EJERCICIO_EJEMPLOS).toBe(2025)
    expect(EJEMPLOS.map((e) => e.id)).toEqual(['E1', 'E2', 'E3', 'E4', 'E5', 'E6'])
    for (const e of EJEMPLOS) for (const q of e.quien) expect(q).toMatch(/Prueba|Ejemplo/)
  })
  it('E1 · asalariada en Madrid, a devolver', () => {
    const k = individual('E1').resultado.casillas
    expect([k['0500'], k['0510'], k['0595'], k['0670']]).toEqual([24_200_00, 0, 4_083_72, -416_28])
  })
  it('E2 · autónomo en directa simplificada, a ingresar', () => {
    const k = individual('E2').resultado.casillas
    expect([k['0435'], k['0595'], k['0670']]).toEqual([24_700_00, 4_222_72, 2_222_72])
    expect(k['0222']).toBe(1_300_00) // difícil justificación del 5 %
  })
  it('E3 · matrimonio: la conjunta sale mejor y la propuesta lo dice', () => {
    const c = calcularEjemplo(EJEMPLOS.find((e) => e.id === 'E3')!)
    if (c.tipo !== 'unidad') throw new Error('E3 es un matrimonio')
    expect(c.comparacion.mejor).toBe('conjunta')
    expect([c.comparacion.totalIndividual, c.comparacion.totalConjunta, c.comparacion.ahorro]).toEqual([-182_95, -1_351_62, 1_168_67])
    expect(c.resultadoFinal).toBe(-1_351_62)
    expect(c.elegida).toHaveLength(1)
    const k = c.comparacion.conjunta!.casillas
    expect([k['0500'], k['0595'], k['0670']]).toEqual([26_400_00, 4_248_38, -1_351_62])
  })
  it('E4 · alquiler con reducción e imputación, a ingresar', () => {
    const k = individual('E4').resultado.casillas
    expect([k['0435'], k['0595'], k['0670']]).toEqual([21_680_00, 3_383_16, 583_16])
    expect(k['0155']).toBe(440_00) // 40.000 × 1,1 %
  })
  it('E5 · venta de un fondo y de acciones: base del ahorro', () => {
    const k = individual('E5').resultado.casillas
    expect([k['0435'], k['0510'], k['0595'], k['0670']]).toEqual([11_182_00, 3_000_00, 1_493_99, -6_01])
  })
  it('E6 · dos hijos, guardería y maternidad, a devolver', () => {
    const k = individual('E6').resultado.casillas
    expect([k['0435'], k['0595'], k['0611'], k['0613'], k['0670']]).toEqual([22_300_00, 2_035_71, 1_200_00, 833_33, -3_897_62])
  })
  it('el motor calcula al momento y dos veces da lo mismo (puro, sin estado)', () => {
    for (const e of EJEMPLOS) expect(calcularEjemplo(e)).toEqual(calcularEjemplo(e))
  })
})

describe('Formato de importes', () => {
  it('puntos de los miles también en cuatro cifras, coma decimal, menos de verdad', () => {
    expect(euros(123_456)).toBe('1.234,56 €')
    expect(euros(-41_628)).toBe('−416,28 €')
    expect(euros(5)).toBe('0,05 €')
    expect(euros(1_000_000_00)).toBe('1.000.000,00 €')
  })
  it('sentido del resultado y tipos medios (que no son euros)', () => {
    expect(sentido(-1)).toBe('devolver'); expect(sentido(1)).toBe('ingresar'); expect(sentido(0)).toBe('cero')
    expect(ETIQUETA_SENTIDO.devolver).toBe('A devolver')
    expect(importeDeCasilla('0534', 1234)).toBe('12,34 %')
    expect(importeDeCasilla('0500', 1234)).toBe('12,34 €')
  })
})
