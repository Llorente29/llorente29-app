// Módulos y agrarias en la Renta, con casos INVENTADOS (T11). Los importes salen de la Orden HAC/1425/2025, hechos a mano.
import { describe, it, expect } from 'vitest'
import { calcular, type Datos } from '../../../src/modules/conta/renta/motor/calcular'
import { compararTributacion } from '../../../src/modules/conta/renta/motor/tributacion'
import { MODULOS_RENTA_2026, tablaRenta } from '../../../src/modules/conta/renta/motor/modulos2026'
import { PARAMETROS_2025 } from '../../../src/modules/conta/renta/motor/parametros2025'
import { PARAMETROS_2026 as P } from '../../../src/modules/conta/renta/motor/parametros2026'
import { TABLAS_MODULOS } from '../../../supabase/functions/_shared/estimacion/modulosTablas.ts'

const base: Datos = { edad: 45, ccaa: 'MADRID' }
const bar = { epigrafe: '673.2', unidades: { no_asalariado: 1, potencia: 10, mesas: 8, barra: 5, maquinas_b: 1 } }
const con = (datos: Partial<Datos>, p = P) => calcular({}, { ...base, ...datos }, p)

describe('Las tablas de la Orden', () => {
  it('dicen lo mismo que las del modelo 131 en los epígrafes que tienen las dos', () => {
    const del131 = Object.entries(TABLAS_MODULOS[2026])
    expect(del131.length).toBeGreaterThan(0)
    for (const [epigrafe, t] of del131) {
      const suya = tablaRenta(2026, epigrafe)
      expect(suya, epigrafe).not.toBeNull()
      const importes = (x: typeof t) => Object.fromEntries(x.modulos.map((m) => [m.clave, m.importe]))
      expect([epigrafe, importes(suya!), suya!.exceso]).toEqual([epigrafe, importes(t), t.exceso])
    }
  })
  it('están las 70 actividades del Anexo II, todas con el titular o con el personal', () => {
    const ts = new Set(Object.values(MODULOS_RENTA_2026))
    expect(ts.size).toBe(70)
    for (const t of ts) expect(t.modulos.some((m) => m.clave === 'no_asalariado'), t.nombre).toBe(true)
  })
})

describe('Una actividad en módulos', () => {
  it('un bar: previo, reducción del 10 % de 2026 y a la base general', () => {
    const r = con({ modulos: [bar] })
    // 17.081,79 − 1.708,18
    expect(r.modulos?.[0]).toMatchObject({ '1465': 17_081_79, '1474': 17_081_79, '1475': 1_708_18, '1479': 15_373_61, '1481': 15_373_61 })
    expect(r.casillas).toMatchObject({ '1482': 15_373_61, '1484': 15_373_61, '0432': 15_373_61, '0435': 15_373_61 })
  })
  it('en Ceuta la reducción es del 15 %', () => {
    // 15 % de 17.081,79 = 2.562,27
    expect(con({ modulos: [{ ...bar, ceuta: true }] }).modulos?.[0]['1475']).toBe(2_562_27)
  })
  it('la reducción por rentas bajas es una sola aunque haya varias, y un epígrafe sin tabla se dice', () => {
    const poco = { epigrafe: '673.2', unidades: { potencia: 10 } }
    const uno = con({ modulos: [poco] }).casillas
    expect(uno['1484']).toBe(Math.max(0, uno['1482'] - 1_620_00))
    expect(con({ modulos: [poco, poco] }).casillas['1483'] ?? 0).toBeLessThanOrEqual(1_620_00)
    expect(() => con({ modulos: [{ epigrafe: '999.9', unidades: {} }] })).toThrow(/999\.9/)
  })
  it('en la conjunta entran las de los dos, cada una con su titular', () => {
    const m = { entrada: {}, datos: { ...base, modulos: [bar] } }
    const c = compararTributacion({ miembros: [m, { entrada: {}, datos: { ...base, edad: 40, modulos: [bar] } }] }, P)
    expect(c.conjunta?.casillas['1482']).toBe(2 * 15_373_61)
  })
})

describe('Una actividad agraria en módulos', () => {
  const cereal = { productos: [{ producto: 'cereales_citricos_horticolas_olivar' as const, ingresos: 40_000_00 }], gasoleo: 2_000_00, fertilizantes: 1_000_00, amortizacion: 1_550_00 }
  it('índice del producto, insumos, amortización, índice de pequeña explotación y 15 %', () => {
    // 40.000 × 0,26 = 10.400; − 700 − 150 = 9.550; − 1.550 = 8.000; × 0,90 = 7.200; − 15 % = 6.120; − 1.620 (art. 32.2.3.º) = 4.500
    const r = con({ agrarias: [cereal] })
    expect(r.agrarias?.[0]).toMatchObject({ '1537': 9_550_00, '1539': 8_000_00, '1548': 7_200_00, '1549': 1_080_00, '1553': 6_120_00 })
    expect(r.casillas).toMatchObject({ '1558': 6_120_00, '1559': 1_620_00, '1560': 4_500_00, '0435': 4_500_00 })
  })
  it('las forestales van aparte de las demás, y en 2025 no hay índices cargados', () => {
    expect(() => con({ agrarias: [{ productos: [...cereal.productos, { producto: 'forestal_hasta_30', ingresos: 1 }] }] })).toThrow(/forestales/)
    expect(() => con({ agrarias: [cereal] }, PARAMETROS_2025)).toThrow(/2025/)
  })
})
