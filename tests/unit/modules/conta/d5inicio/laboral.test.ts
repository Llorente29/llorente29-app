// tests/unit/modules/conta/d5inicio/laboral.test.ts
//
// D5 · El Inicio de Laboral (modulos/laboral/vista.ts): altas y bajas del mes de los contratos y las nóminas del mes que se cierra.

import { describe, expect, it } from 'vitest'
import { altasYBajas, mesQueSeCierra, nominasDelMes } from '@/modules/conta/inicio/modulos/laboral/vista'

describe('D5 · Laboral', () => {
  it('altas y bajas: solo las del mes, por fecha', () => {
    const r = altasYBajas([
      { employeeId: 'a', nombre: 'Bea', alta: '2026-12-15', baja: null, motivo: null },
      { employeeId: 'b', nombre: 'Ana', alta: '2026-12-01', baja: null, motivo: null },
      { employeeId: 'c', nombre: 'Carlos', alta: '2025-01-01', baja: '2026-12-31', motivo: 'Fin de contrato' },
      { employeeId: 'd', nombre: 'Dani', alta: '2026-11-01', baja: '2027-01-15', motivo: null },
    ], '2026-12-08')
    expect(r.altas.map((x) => x.nombre)).toEqual(['Ana', 'Bea'])
    expect(r.bajas).toEqual([{ employeeId: 'c', nombre: 'Carlos', fecha: '2026-12-31', motivo: 'Fin de contrato' }])
  })
  it('el mes que se cierra', () => {
    expect(mesQueSeCierra('2026-12-08')).toEqual({ year: 2026, month: 11 })
    expect(mesQueSeCierra('2027-01-03')).toEqual({ year: 2026, month: 12 })
  })
  it('nóminas del mes: cuántas, el coste que se sabe (sin inventar el que falta) y las que piden algo', () => {
    const d = nominasDelMes([
      { year: 2026, month: 11, status: 'definitiva', totalCost: 1000.1, needsReview: false },
      { year: 2026, month: 11, status: 'borrador', totalCost: 500.2, needsReview: false },
      { year: 2026, month: 11, status: 'definitiva', totalCost: null, needsReview: true },
      { year: 2026, month: 10, status: 'definitiva', totalCost: 999, needsReview: false },
    ], 2026, 11)
    expect(d).toEqual({ n: 3, coste: 1500.3, sinCoste: 1, porRevisar: 2 })
  })
})
