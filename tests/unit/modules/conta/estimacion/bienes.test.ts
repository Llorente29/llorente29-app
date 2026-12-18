// tests/unit/modules/conta/estimacion/bienes.test.ts
//
// BIE1 · La amortización de los bienes de inversión (bienes.ts) contra la maqueta aprobada (el portátil de 1.299,00 € al 26 %
// desde el 18/11/2025: 40,71 en 2025 y 84,44 · 168,87 · 253,31 · 337,74 acumulados en 2026) y contra las reglas de la
// estimación directa simplificada (tabla de la Orden de 27/03/1998; art. 30.1.ª del Reglamento del IRPF): base = precio −
// valor residual, coeficiente sobre la base, primer año por días (366 en bisiesto), el último lo que quede, la venta corta
// ese día. La AEAT no publica ejemplos con cifras para la tabla simplificada: cada regla con un caso que la haría fallar.
// Todo inventado (T11): ningún bien de un cliente.
import { describe, expect, it } from 'vitest'
import {
  acumuladaAlTrimestre, amortizacionFichas, amortizadoAntes, anotacionesAmortizacion, anotacionesPersonal, cuotaDelAno, cuotasTrimestrales, gastoPersonal, grupoGasto, grupoPorCoeficiente,
  planAmortizacion, TABLA_SIMPLIFICADA, type Bien, type Personal,
} from '@/modules/conta/estimacion/bienes'
import { armarLibro } from '@/modules/conta/estimacion/libro'
import { calcular130 } from '@/modules/conta/estimacion/modelo130'

const bien = (x: Partial<Bien>): Bien => ({
  id: 'b1', codigo: 1, descripcion: 'Ordenador portátil', actividadId: 'a1', proveedor: null, proveedorNif: null, fechaFuncionamiento: '2025-11-18', fechaCompra: null, facturaCompra: null,
  precio: 129900, valorResidual: 0, porcentaje: 26, grupoTabla: 5, inmaterial: false, fechaBaja: null, motivoBaja: null, importeVenta: null, observaciones: null, origen: 'sumied', guardadas: new Map(), ...x,
})
const PORTATIL = bien({})

describe('bienes · la maqueta aprobada (#inmovilizado y #libro-bienes)', () => {
  it('2025: del 18/11 al 31/12, 44 días → 1.299,00 × 26 % × 44 / 365 = 40,71', () => {
    expect(cuotaDelAno(PORTATIL, 2025, 2026)?.cuota).toBe(4071)
  })
  it('2026: 337,74 al año (1.299,00 × 26 %), 84,44 · 168,87 · 253,31 · 337,74 acumulado', () => {
    expect(cuotaDelAno(PORTATIL, 2026, 2026)?.cuota).toBe(33774)
    expect(([1, 2, 3, 4] as const).map((t) => acumuladaAlTrimestre(PORTATIL, 2026, t, 2026))).toEqual([8444, 16887, 25331, 33774])
    expect(cuotasTrimestrales(PORTATIL, 2026, 2026)).toEqual([8444, 8443, 8444, 8443])
  })
  it('el libro de bienes: años anteriores 40,71, pendiente al 4T 920,55', () => {
    expect(amortizadoAntes(PORTATIL, 2026, 2026)).toBe(4071)
    expect(129900 - 4071 - acumuladaAlTrimestre(PORTATIL, 2026, 4, 2026)).toBe(92055)
  })
  it('el 130 del 3T de la maqueta con la amortización de las fichas: 02 = 7.303,37 (5.896,39 + 253,31 + 1.153,67)', () => {
    const r = calcular130({ regimen: 'directa_simplificada', ejercicio: 2025, trimestre: 3, ingresosComputables: 2922312, retenciones: 372000, gastosComputables: 589639, amortizacionAnual: 0,
      amortizacionFichas: amortizacionFichas([PORTATIL], 2026, 3, 2026), anteriores: [], rendimientoAnterior: null })
    expect(r.desglose.amortizacionFichas).toBe(25331)
    expect(r.desglose.amortizacionTecleada).toBe(0)
    expect(r.casillas['02']).toBe(730337)
  })
  it('sin fichas, el 130 sigue con la tecleada (una cuarta parte por trimestre)', () => {
    const r = calcular130({ regimen: 'directa_simplificada', ejercicio: 2025, trimestre: 3, ingresosComputables: 2922312, retenciones: 0, gastosComputables: 589639, amortizacionAnual: 33774, anteriores: [], rendimientoAnterior: null })
    expect(r.desglose.amortizacion).toBe(25331)
    expect(r.casillas['02']).toBe(730337)
  })
  it('el libro de gastos lleva una anotación por trimestre en el grupo 22, y su grupo 22 es lo del libro de bienes', () => {
    const extras = anotacionesAmortizacion([PORTATIL], 2026, [1, 2, 3], 2026, 'a1')
    expect(extras.map((a) => [a.fecha, a.grupo, a.base])).toEqual([['2026-03-31', '22', 8444], ['2026-06-30', '22', 8443], ['2026-09-30', '22', 8444]])
    const libro = armarLibro({ tipo: 'gastos', facturas: [], otros: [], puestos: new Map(), actividades: [], reglas: { porSerie: {}, actividadPorDefecto: null },
      grupos: [{ codigo: '22', descripcion: 'AMORTIZACIÓN INMOV. MATERIAL', tipoOficial: '', casilla130: '02', noComputa: false }], extras })
    expect(libro.porGrupo[0].base).toBe(acumuladaAlTrimestre(PORTATIL, 2026, 3, 2026))
    expect(libro.amortizacionCalculada).toBe(25331)
  })
})

describe('bienes · las reglas de la amortización simplificada', () => {
  it('la tabla de la Orden de 27/03/1998: diez grupos; los equipos informáticos al 26 % en 10 años', () => {
    expect(TABLA_SIMPLIFICADA).toHaveLength(10)
    expect(TABLA_SIMPLIFICADA.find((g) => g.grupo === 5)).toMatchObject({ coeficiente: 26, anos: 10 })
    expect(TABLA_SIMPLIFICADA.find((g) => g.grupo === 1)).toMatchObject({ coeficiente: 3, anos: 68 })
  })
  it('el grupo por el coeficiente solo si es de uno: el 16 % es de transporte y de ganado, no se adivina', () => {
    expect(grupoPorCoeficiente(26)).toBe(5)
    expect(grupoPorCoeficiente(16)).toBeNull()
    expect(grupoPorCoeficiente(null)).toBeNull()
  })
  it('año bisiesto: 366 días (puesto en funcionamiento el 20/02/2024: 316 días)', () => {
    const b = bien({ fechaFuncionamiento: '2024-02-20', precio: 100000 })
    expect(cuotaDelAno(b, 2024, 2026)?.cuota).toBe(Math.round((26000 * 316) / 366))
  })
  it('valor residual: se amortiza el precio menos el residual, y el último año lo que quede', () => {
    const b = bien({ fechaFuncionamiento: '2025-01-20', precio: 121000, valorResidual: 100000 })
    const plan = planAmortizacion(b, 2029, 2026)
    expect(plan.map((x) => x.cuota)).toEqual([Math.round((5460 * 346) / 365), 5460, 5460, 21000 - Math.round((5460 * 346) / 365) - 10920, 0])
    expect(plan.at(-1)?.pendiente).toBe(0)
  })
  it('sin coeficiente no se amortiza', () => {
    expect(planAmortizacion(bien({ porcentaje: null }), 2027, 2026).every((x) => x.cuota === 0)).toBe(true)
  })
  it('la venta corta la amortización ese día (y los trimestres de después no llevan nada)', () => {
    const b = bien({ fechaFuncionamiento: '2025-01-01', fechaBaja: '2026-06-30', motivoBaja: 'venta', importeVenta: 50000 })
    expect(cuotaDelAno(b, 2026, 2026)?.cuota).toBe(Math.round((33774 * 181) / 365))
    const q = cuotasTrimestrales(b, 2026, 2026)
    expect(q[2]).toBe(0); expect(q[3]).toBe(0)
    expect(q[0] + q[1]).toBe(cuotaDelAno(b, 2026, 2026)?.cuota)
  })
  it('un bien que empieza a mitad de año: nada en los trimestres de antes, y el 4T acaba en la cuota del año', () => {
    const b = bien({ fechaFuncionamiento: '2026-08-16' })
    expect(acumuladaAlTrimestre(b, 2026, 1, 2026)).toBe(0)
    expect(acumuladaAlTrimestre(b, 2026, 2, 2026)).toBe(0)
    expect(acumuladaAlTrimestre(b, 2026, 4, 2026)).toBe(cuotaDelAno(b, 2026, 2026)?.cuota)
    expect(acumuladaAlTrimestre(b, 2026, 3, 2026)).toBeGreaterThan(0)
  })
  it('los años pasados con cifra de ERP10 se respetan aunque no cuadren, y se dice; el año en curso es el cálculo', () => {
    const b = bien({ fechaFuncionamiento: '2024-01-01', precio: 100000, guardadas: new Map([[2024, 25000], [2026, 1]]) })
    const plan = planAmortizacion(b, 2026, 2026)
    expect(plan[0]).toMatchObject({ ejercicio: 2024, cuota: 25000, origen: 'erp10', calculada: 26000, cuadra: false })
    expect(plan[2]).toMatchObject({ ejercicio: 2026, cuota: 26000, origen: 'calculada', erp10: 1, cuadra: false })
  })
  it('material al grupo 22, inmaterial al 23', () => {
    expect(grupoGasto({ inmaterial: false })).toBe('22')
    expect(grupoGasto({ inmaterial: true })).toBe('23')
  })
})

describe('personal (018) · al libro de gastos con los grupos de ERP10', () => {
  const p: Personal = { id: 'p1', actividadId: 'a1', ejercicio: 2026, mes: 2, linea: 1, trabajadores: 1, sueldo: 100000, especie: 0, baseIrpf: 100000, cuotaIrpf: 15000,
    seguridadSocial: 33000, indemnizaciones: 0, dietas: 2000, aportaciones: 0, mutua: 0 }
  it('sueldo al 04 (con su retención), Seguridad Social al 08, dietas al 06; el último día del mes', () => {
    const a = anotacionesPersonal([p], '2026-01-01', '2026-12-31')
    expect(a.map((x) => [x.fecha, x.grupo, x.base, x.retencion, x.total])).toEqual([['2026-02-28', '04', 100000, 15000, 85000], ['2026-02-28', '06', 2000, 0, 2000], ['2026-02-28', '08', 33000, 0, 33000]])
  })
  it('la retención no es gasto', () => expect(gastoPersonal(p)).toBe(135000))
  it('fuera del periodo, nada', () => expect(anotacionesPersonal([p], '2026-04-01', '2026-06-30')).toEqual([]))
})
