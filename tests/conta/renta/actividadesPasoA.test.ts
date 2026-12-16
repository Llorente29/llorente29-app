// Las 5 pruebas que quedaron pendientes del PR A (modalidad por actividad y difícil justificación).
// Casos INVENTADOS (T11); los números salen del art. 30.2.4.ª y del art. 28.1 RIRPF.
import { describe, it, expect } from 'vitest'
import { calcular } from '../../../src/modules/conta/renta/motor/calcular'
import { compararTributacion } from '../../../src/modules/conta/renta/motor/tributacion'
import { PARAMETROS_2025 as P } from '../../../src/modules/conta/renta/motor/parametros2025'

const base = { edad: 45, ccaa: 'MADRID' }
const eur = (x: number) => x * 100
const act = { '0171': eur(30_000), '0186': eur(5_000) }

describe('Rezagados del PR A', () => {
  it('principal en simplificada y cónyuge en normal: (0231) es la suma de las dos individuales', () => {
    const c = compararTributacion({ miembros: [{ entrada: act, datos: base }, { entrada: act, datos: { ...base, edad: 44, modalidad: 'normal' } }] }, P)
    expect(c.sinConjunta).toBeUndefined()
    // simplificada: 25.000 − 5 % (1.250) = 23.750 · normal: 25.000
    expect(c.individuales[0].casillas['0231']).toBe(eur(23_750))
    expect(c.individuales[1].casillas['0231']).toBe(eur(25_000))
    expect(c.conjunta?.casillas['0231']).toBe(eur(48_750))
    expect(c.conjunta?.casillas['0222']).toBe(eur(1_250))
    expect(c.conjunta?.actividades?.[0]['0222']).toBeUndefined()
  })

  it('un 5 % que pasa de 2.000 €: se queda en el tope', () => {
    // 100.000 − 20.000 = 80.000 → 5 % = 4.000 → 2.000
    const r = calcular({ '0171': eur(100_000), '0186': eur(20_000) }, base, P).casillas
    expect(r['0222']).toBe(eur(2_000))
    expect(r['0224']).toBe(eur(78_000))
  })

  it('dos actividades del mismo titular con el tope pasado: se reparte a prorrata (1.500 + 500)', () => {
    const r = calcular({ '0171': eur(80_000), '0186': eur(20_000) }, { ...base, actividades: [{ casillas: { '0171': eur(30_000), '0186': eur(10_000) } }] }, P)
    // 5 % de 60.000 = 3.000 y 5 % de 20.000 = 1.000; tope 2.000 → 1.500 y 500
    expect(r.casillas['0222']).toBe(eur(1_500))
    expect(r.actividades?.[0]['0222']).toBe(eur(500))
    expect(r.casillas['0231']).toBe(eur(60_000 - 1_500 + 20_000 - 500))
  })

  it('rendimiento negativo: sin 5 % y el negativo cuenta en la suma', () => {
    const r = calcular({ '0171': eur(10_000), '0186': eur(15_000) }, base, P).casillas
    expect(r['0221']).toBe(-eur(5_000))
    expect(r['0222']).toBe(0)
    expect(r['0231']).toBe(-eur(5_000))
    // con otra actividad positiva del mismo titular, el 5 % es solo de la positiva
    const d = calcular({ '0171': eur(10_000), '0186': eur(15_000) }, { ...base, actividades: [{ casillas: { '0171': eur(30_000), '0186': eur(10_000) } }] }, P)
    expect(d.casillas['0222']).toBe(0)
    expect(d.actividades?.[0]['0222']).toBe(eur(1_000))
    expect(d.casillas['0231']).toBe(-eur(5_000) + eur(20_000) - eur(1_000))
  })

  it('actividad solo en `actividades[]`: la primera no tiene casillas y sale igual', () => {
    const r = calcular({}, { ...base, actividades: [{ casillas: act }] }, P)
    expect(r.casillas['0231']).toBe(eur(23_750))
    expect(r.actividades?.[0]['0222']).toBe(eur(1_250))
    expect(r.casillas['0222']).toBeUndefined()
  })

  it('el error del art. 28.1 dentro de una conjunta: sale claro, no «sin conjunta»', () => {
    const mezcla = { ...base, edad: 44, modalidad: 'normal' as const, actividades: [{ casillas: { '0171': eur(10_000) }, modalidad: 'simplificada' as const }] }
    expect(() => compararTributacion({ miembros: [{ entrada: act, datos: base }, { entrada: act, datos: mezcla }] }, P)).toThrow(/28\.1/)
  })
})
