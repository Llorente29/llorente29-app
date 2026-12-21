// tests/conta/alt7e/bajas_territorio.test.ts
// 20/12 · Lo que falló en la prueba de alta del día: actividades de baja (462, 841), territorio sin emitidas con IVA (663, 965) y el
// cuadre de los dos años. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { atarActividades, type ActividadSumied } from '../../../supabase/functions/_shared/erp10EstimacionTraer'
import { actividadPrincipal } from '../../../supabase/functions/_shared/estimacion/libro'
import { territorioDeLaPropuesta, todasDeBaja } from '../../../supabase/functions/_shared/erp10Alta'
import { resumenDeLoLeido } from '../../../supabase/functions/_shared/erp10AltaLeer'
import { ejerciciosACuadrar } from '../../../supabase/functions/_shared/erp10CuadreNoche'

describe('actividades de baja con su número de ERP10', () => {
  // Como el 462: dos de baja el 31/08 y una nueva, todas creadas por el alta con su número.
  const sumied: ActividadSumied[] = [
    { id: 'a1', iae: '1_9722', descripcion: 'Uno', viva: false, numeroErp10: 1 },
    { id: 'a2', iae: '1_8495', descripcion: 'Dos', viva: false, numeroErp10: 2 },
    { id: 'a3', iae: '1_8612', descripcion: 'Tres', viva: true, numeroErp10: 3 },
  ]
  it('se atan las tres: la de baja con su número es esa actividad', () => {
    const r = atarActividades([{ Codigo: 1, Epigrafe: '972.2' }, { Codigo: 2, Epigrafe: '849.5' }, { Codigo: 3, Epigrafe: '861.2' }], sumied)
    expect(r.map((x) => [x.numero, x.actividad_id])).toEqual([[1, 'a1'], [2, 'a2'], [3, 'a3']])
  })
  it('dos con el mismo número (una viva atada por epígrafe y la de baja): manda la viva', () => {
    const r = atarActividades([{ Codigo: 2, Epigrafe: '849.5' }], [sumied[1], { ...sumied[2], iae: '1_8495', numeroErp10: 2 }])
    expect(r[0].actividad_id).toBe('a3')
  })
  it('una de baja SIN número sigue sin atarse por epígrafe', () => {
    const r = atarActividades([{ Codigo: 1, Epigrafe: '972.2' }], [{ ...sumied[0], numeroErp10: null }])
    expect(r[0].actividad_id).toBeNull()
    expect(r[0].porque).toBe('ninguna actividad viva de Sumied tiene el epígrafe 972.2')
  })
  it('el cuadre: sin ninguna viva, la principal de baja (841); con viva, la viva', () => {
    expect(actividadPrincipal([{ id: 'b', principal: true, viva: false }])?.id).toBe('b')
    expect(actividadPrincipal([{ id: 'b', principal: true, viva: false }, { id: 'v', principal: false, viva: true }])?.id).toBe('v')
    expect(actividadPrincipal([])).toBeNull()
  })
})

describe('territorio propuesto', () => {
  const sin = { emitidasConIva: 0, emitidasAnteriorConIva: 0 }
  it('con IVA este año o el anterior: península', () => {
    expect(territorioDeLaPropuesta({ emitidasConIva: 3 }, null).territorio).toBe('peninsula_baleares')
    expect(territorioDeLaPropuesta({ emitidasConIva: 0, emitidasAnteriorConIva: 2 }, null).territorio).toBe('peninsula_baleares')
  })
  it('sin IVA pero con provincia de régimen común (663: Madrid): península', () => {
    for (const p of ['MADRID', 'Illes Balears', 'A Coruña', 'Castellón', 'Alicante/Alacant', 'València']) expect(territorioDeLaPropuesta(sin, p).territorio).toBe('peninsula_baleares')
  })
  it('Canarias, Ceuta, Melilla y forales: a mano aunque haya IVA', () => {
    for (const p of ['S.C. TENERIFE', 'Sta. Cruz de Tenerife', 'Las Palmas', 'Palmas de Gran Canaria', 'Melilla', 'VIZCAYA', 'Navarra', 'Álava', 'Araba/Álava', 'Bizkaia/Vizcaya']) {
      const r = territorioDeLaPropuesta({ emitidasConIva: 5 }, p)
      expect(r.territorio).toBeNull()
      expect(r.aviso).toMatch(/a mano/)
    }
  })
  it('sin IVA y provincia que no se reconoce: a mano', () => {
    expect(territorioDeLaPropuesta(sin, 'ALBCOBENDAS').territorio).toBeNull()
    expect(territorioDeLaPropuesta(sin, null).territorio).toBeNull()
  })
  it('el resumen cuenta las emitidas con IVA del año anterior', () => {
    const r = resumenDeLoLeido({ ejercicio: 2026, emitidas: [{ Ejercicio: 2025, Base1: 100, Cuota1: 21 }, { Ejercicio: 2025, Base1: 10, Cuota1: 0 }], recibidas: [] })
    expect(r.emitidasConIva).toBe(0)
    expect(r.emitidasAnteriorConIva).toBe(1)
  })
})

describe('el cuadre mira siempre los dos años', () => {
  it('diciembre y julio también cuadran el anterior', () => {
    expect(ejerciciosACuadrar('2026-12-20')).toEqual([2026, 2025])
    expect(ejerciciosACuadrar('2027-07-01')).toEqual([2027, 2026])
  })
})

describe('21/12 · todas las actividades de baja → empresa no activa', () => {
  it('solo cuando hay actividades y todas tienen fecha de baja', () => {
    expect(todasDeBaja([{ ended_on: '2026-04-30' }, { ended_on: '2025-08-31' }])).toBe(true)
    expect(todasDeBaja([{ ended_on: '2026-04-30' }, { ended_on: null }])).toBe(false)
    expect(todasDeBaja([])).toBe(false)
    expect(todasDeBaja(null)).toBe(false)
  })
})
