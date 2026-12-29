import { describe, expect, it } from 'vitest'
import { aniosDe, ausenciasDelAnio, hayBase, hayOtros, importe, nombreDeNomina, pieDeNominas, suma } from '@/modules/conta/laboral/ficha/historialTextos'
import type { NominaMes } from '@/modules/conta/laboral/ficha/fichaService'

const nomina = (mes: number, extra: Partial<NominaMes> = {}): NominaMes => ({ anio: 2026, mes, recibo: 1, codigo: '7', dias: 30, devengado: 1244, base: 1244, ss: 80.1, irpf: 99.52, otros: 0, liquido: 1064.38, coste: 1620.5, ...extra })
const aus = (id: string, start_date: string, days: number, status = 'aprobada') => ({ id, type: 'vacaciones', start_date, end_date: start_date, days, status })

describe('ASP3c · nóminas y ausencias de la ficha', () => {
  it('el pie suma al céntimo y devengado menos descuentos es el líquido', () => {
    const p = pieDeNominas(Array.from({ length: 12 }, (_, i) => nomina(i + 1)))
    expect(p.liquido).toBe(12772.56)
    expect(Math.round((p.devengado! - p.ss! - p.irpf! - p.otros!) * 100)).toBe(Math.round(p.liquido! * 100))
  })
  it('si falta un importe no se suma a medias', () => {
    expect(suma([1, null])).toBeNull()
    expect(importe(null)).toBe('—')
    expect(importe(1244)).toBe('1.244,00')
  })
  it('«Otros» solo sale si hay algo', () => {
    expect(hayOtros([nomina(1)])).toBe(false)
    expect(hayOtros([nomina(1, { otros: 50 })])).toBe(true)
  })
  it('LAB3g: sin base de cotización no sale su columna, y la liquidación se dice', () => {
    expect(hayBase([nomina(1, { base: null })])).toBe(false)
    expect(hayBase([nomina(1, { base: null }), nomina(2)])).toBe(true)
    expect(nombreDeNomina(nomina(5))).toBe('Mayo')
    expect(nombreDeNomina(nomina(5, { liquidacion: true }))).toBe('Mayo (liquidación)')
  })
  it('se abre el último año con nóminas y salen también el de hoy y los de las ausencias', () => {
    expect(aniosDe([nomina(1, { anio: 2025 })], [aus('a', '2027-01-02', 1)], '2026-12-27')).toEqual({ anios: [2027, 2026, 2025], elegido: 2025 })
    expect(aniosDe([], [], '2026-12-27')).toEqual({ anios: [2026], elegido: 2026 })
  })
  it('solo las aprobadas cuentan en los días del año', () => {
    const r = ausenciasDelAnio([aus('a', '2026-04-07', 9), aus('b', '2026-08-03', 21), aus('c', '2026-09-01', 2, 'solicitada'), aus('d', '2025-08-01', 5)], 2026)
    expect(r.filas.map((f) => f.id)).toEqual(['c', 'b', 'a'])
    expect(r.aprobados).toBe(30)
    expect(r.filas[0].estado).toBe('pedida')
  })
})
