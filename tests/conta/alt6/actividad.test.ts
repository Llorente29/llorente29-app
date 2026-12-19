import { describe, it, expect } from 'vitest'
import { actividadDelCuadre } from '../../../supabase/functions/_shared/erp10CuadreSumied'
import { PLAN_GENERAL, type ModoSalida } from '../../../supabase/functions/_shared/erp10LibroIngresos'

const regla = (numero: number | null) => ({ actividadPorDefecto: numero == null ? null : { numero } })

describe('ALT6 · la actividad con la que se cuadra', () => {
  it('con libro de ingresos, la del libro (Anny: la 2)', () => {
    const modo: ModoSalida = { modo: 'libro_ingresos', actividad: '2', grupos: {}, cambiadoPor: 'x', cambiadoEn: 'y' }
    expect(actividadDelCuadre({ modo, reglas: regla(4) })).toBe(2)
  })
  it('libro de ingresos sin actividad: no se cuadra', () => {
    const modo: ModoSalida = { modo: 'libro_ingresos', actividad: null, grupos: {}, cambiadoPor: 'x', cambiadoEn: 'y' }
    expect(actividadDelCuadre({ modo, reglas: regla(1) })).toBeNull()
  })
  it('sin ninguna fila de libro (el 22 y el 78): la principal viva con su número de ERP10', () => {
    expect(actividadDelCuadre({ modo: PLAN_GENERAL, reglas: regla(1) })).toBe(1)
    expect(actividadDelCuadre({ modo: PLAN_GENERAL, reglas: regla(null) })).toBeNull()
  })
  it('una fila «plan general» (sociedad): no se cuadra', () => {
    const modo: ModoSalida = { modo: 'plan_general', actividad: null, grupos: {}, cambiadoPor: 'x', cambiadoEn: 'y' }
    expect(actividadDelCuadre({ modo, reglas: regla(1) })).toBeNull()
  })
})
