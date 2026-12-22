// tests/unit/modules/conta/estimacion/cie2Rendimiento.test.ts
//
// CIE2 · El rendimiento neto del año anterior para la casilla 13 del 130 sale del cierre del año (la 03 del 4T presentado),
// manda lo tecleado (la Renta) y, sin actividad el año anterior, es cero (instrucciones del modelo 130 de la AEAT).
// Cifras de prueba: las del 3T de 2026 presentado en ERP10 (03 = 15.069,59 €) y tramos de la minoración en sus bordes.
import { describe, expect, it } from 'vitest'
import { CASILLAS_130, calcular130, rendimientoAnterior130, type Casillas, type Entrada130, type Presentado } from '@/modules/conta/estimacion/modelo130'

const cero = (): Casillas => Object.fromEntries(CASILLAS_130.map((k) => [k, 0])) as Casillas
const cuarto = (c03: number, origen: 'sumied' | 'erp10' = 'erp10'): Presentado => ({ trimestre: 4, casillas: { ...cero(), '03': c03 }, origen, presentadoEl: '2027-01-29', presentadoEn: '2027-01-29T10:00:00Z' })
const base = (x: Partial<Entrada130>): Entrada130 => ({ regimen: 'directa_simplificada', ejercicio: 2025, trimestre: 1, ingresosComputables: 0, retenciones: 0, gastosComputables: 0, amortizacionAnual: 0, anteriores: [], rendimientoAnterior: null, ...x })

describe('CIE2 · rendimiento del año anterior', () => {
  it('sin teclear, es la 03 del 4T del año anterior presentado, y lo dice', () => {
    const r = rendimientoAnterior130({ anio: 2027, tecleado: null, cuartoAnterior: cuarto(1506959), inicios: ['2019-03-01'] })
    expect(r).toEqual({ importe: 1506959, origen: 'cuarto', texto: 'casilla 03 del 130 del 4T de 2026, presentado en ERP10' })
  })
  it('manda lo tecleado aunque haya 4T (la Renta corrige el cierre)', () => {
    expect(rendimientoAnterior130({ anio: 2027, tecleado: 850000, cuartoAnterior: cuarto(1506959), inicios: [] })?.importe).toBe(850000)
    expect(rendimientoAnterior130({ anio: 2027, tecleado: 0, cuartoAnterior: cuarto(1506959), inicios: [] })?.origen).toBe('tecleado')
  })
  it('una 03 negativa (pérdidas) se usa tal cual: minora 100 €', () => {
    const r = rendimientoAnterior130({ anio: 2027, tecleado: null, cuartoAnterior: cuarto(-12345, 'sumied'), inicios: [] })
    expect(r?.importe).toBe(-12345)
    expect(r?.texto).toBe('casilla 03 del 130 del 4T de 2026, presentado')
    expect(calcular130(base({ ingresosComputables: 300000, rendimientoAnterior: r!.importe })).casillas['13']).toBe(10000)
  })
  it('sin actividad el año anterior (todas de alta este año o después) es cero', () => {
    expect(rendimientoAnterior130({ anio: 2027, tecleado: null, cuartoAnterior: null, inicios: ['2027-01-01', '2027-05-10'] })?.importe).toBe(0)
  })
  it('una actividad de antes, o sin fecha de alta, sin 4T presentado: sin poner (el 130 avisa)', () => {
    expect(rendimientoAnterior130({ anio: 2027, tecleado: null, cuartoAnterior: null, inicios: ['2027-02-01', '2026-12-31'] })).toBeNull()
    expect(rendimientoAnterior130({ anio: 2027, tecleado: null, cuartoAnterior: null, inicios: ['2027-02-01', null] })).toBeNull()
    expect(rendimientoAnterior130({ anio: 2027, tecleado: null, cuartoAnterior: null, inicios: [] })).toBeNull()
  })
  it('el 4T con 12.000,00 € justos minora 25 €; con 12.000,01 €, nada', () => {
    const c13 = (c03: number) => calcular130(base({ ingresosComputables: 300000, rendimientoAnterior: rendimientoAnterior130({ anio: 2027, tecleado: null, cuartoAnterior: cuarto(c03), inicios: [] })!.importe })).casillas['13']
    expect(c13(1200000)).toBe(2500)
    expect(c13(1200001)).toBe(0)
  })
})
