import { describe, expect, it } from 'vitest'
import { actividadDeUnaEmpresa, tramoDeFacturacion } from '../../../supabase/functions/_shared/erp10Semaforo'

const e = (ej: number, base: number) => ({ Ejercicio: ej, ImporteIngreso1: base })
describe('actividad del semáforo', () => {
  it('tramos', () => {
    expect([0, 1, 9999, 10000, 59999, 60000, 300000].map(tramoDeFacturacion)).toEqual([0, 1, 1, 2, 3, 4, 6])
  })
  it('usa el ejercicio anterior y cuenta sus documentos; no guarda importes', () => {
    const r = actividadDeUnaEmpresa({ ejercicioAbierto: 2026, emitidas: [e(2025, 20000), e(2025, '15000,5'), e(2026, 99)], recibidas: [{ Ejercicio: 2025 }, { Ejercicio: 2026 }], otrosIngresos: [], otrosGastos: [{ Ejercicio: 2025 }] })
    expect(r).toEqual({ ejercicio: 2025, tramo: 3, movimientos: 4, movimientos_abierto: 2 })
  })
  it('sin emitidas del anterior, el abierto', () => {
    expect(actividadDeUnaEmpresa({ ejercicioAbierto: 2026, emitidas: [e(2026, 70000)], recibidas: [], otrosIngresos: [], otrosGastos: [] })).toEqual({ ejercicio: 2026, tramo: 4, movimientos: 1, movimientos_abierto: 1 })
  })
})
