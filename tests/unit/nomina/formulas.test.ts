import { describe, expect, it } from 'vitest'
import casos from './formulas-casos.json'
import { calcularFormula, escribirCentimos, escribirNumero, Fraccion, leerFormula } from '../../../supabase/functions/_shared/nomina/formulas.ts'
import { probarFormula } from '../../../supabase/functions/_shared/nomina/conceptos.ts'

const f = (texto: string) => { const l = leerFormula(texto); if (!l.ok) throw new Error(l.error); return l.formula }

describe('las fórmulas de los conceptos de nómina', () => {
  it.each(casos.bien as [string, number][])('«%s» da %i céntimos', (texto, centimos) => {
    expect(probarFormula(texto)).toMatchObject({ ok: true, centimos })
  })
  it.each(casos.mal)('«%s» no se admite', (texto) => {
    const l = leerFormula(texto)
    expect(l.ok).toBe(false)
    if (!l.ok) expect(l.error).toMatch(/^[A-ZÁÉÍÓÚ].*[.…]$/)
  })
  it('dice qué está mal y en qué letra', () => {
    expect(leerFormula('importe * 1.5')).toEqual({ ok: false, error: 'Los decimales van con coma, y los miles, sin punto.', en: 11 })
    expect(leerFormula('importe * salario')).toEqual({ ok: false, error: 'No se conoce «salario». Los conceptos van entre corchetes.', en: 10 })
    expect(leerFormula('min(1; 2')).toEqual({ ok: false, error: 'Falta cerrar «min».', en: 8 })
    expect(leerFormula('1'.padEnd(501, '+1'))).toMatchObject({ ok: false, en: 500 })
  })
  it('apunta los conceptos y los datos que usa, una vez cada uno', () => {
    expect(f('si(antiguedad > 3; [a] + [b]; [a] * dias)')).toMatchObject({ conceptos: ['a', 'b'], datos: ['antiguedad', 'dias'] })
  })
  it('escribe la cuenta con sus números', () => {
    expect(probarFormula('([salario_base] + [plus]) * 5 %', { salario_base: 123456, plus: 100 })).toMatchObject({ ok: true, cuenta: '(1.234,56 + 1,00) × 5 %', centimos: 6178 })
    expect(probarFormula('si(antiguedad >= 3; importe + 1; 0) * 2')).toMatchObject({ cuenta: '(1.200,00 + 1) × 2' })
    expect(probarFormula('max(importe; 1300)')).toMatchObject({ cuenta: 'el mayor de (1.200,00; 1300)' })
  })
  it('sin un dato no calcula, y dice cuál; el de la rama que no toca no se pide', () => {
    const datos = { importe: Fraccion.centimos(100) }
    expect(calcularFormula(f('importe * dias / dias_mes'), { datos })).toEqual({ ok: false, faltan: ['Faltan los días.', 'Faltan los días del mes.'] })
    expect(calcularFormula(f('si(importe > 5; dias; importe)'), { datos })).toMatchObject({ ok: true })
    expect(calcularFormula(f('[otro]'), { datos })).toEqual({ ok: false, faltan: ['Falta lo que vale «otro».'] })
  })
  it('entre cero no calcula', () => {
    expect(probarFormula('1 / (1 - 1)')).toEqual({ ok: false, error: 'La fórmula divide entre cero.', en: null })
  })
  it('es exacto: un tercio por tres es uno, y se redondea una vez, con el medio céntimo hacia fuera', () => {
    expect(Fraccion.de(1n, 3n).por(Fraccion.de(3n)).comparar(Fraccion.de(1n))).toBe(0)
    expect(Fraccion.leer('1.005').aCentimos()).toBe(101)
    expect(Fraccion.leer('1.00499999').aCentimos()).toBe(100)
    expect(Fraccion.leer('-0.004').aCentimos()).toBe(0)
    expect(() => Fraccion.leer('1e3')).toThrow()
    expect(() => Fraccion.centimos(1.5)).toThrow()
  })
  it('escribe los números en español', () => {
    expect(escribirCentimos(123456789)).toBe('1.234.567,89')
    expect(escribirCentimos(-5)).toBe('−0,05')
    expect(escribirNumero(Fraccion.leer('7.33333'))).toBe('7,3333')
    expect(escribirNumero(Fraccion.leer(1800))).toBe('1.800')
    expect(escribirNumero(Fraccion.leer('0.5'))).toBe('0,5')
  })
})
