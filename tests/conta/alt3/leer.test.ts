// tests/conta/alt3/leer.test.ts
// ALT3 · Lo que la función de alta cuenta de lo leído de ERP10 (resumen para ALT1) y la frase del resultado. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { baseDeEmitida, fraseAlta, llevaIva, resumenDeLoLeido } from '../../../supabase/functions/_shared/erp10AltaLeer'
import { proponerAlta } from '../../../supabase/functions/_shared/erp10Alta'

const em = (Ejercicio: number, Actividad: number, Base1: number, Cuota1 = 0, extra = {}) => ({ Ejercicio, Actividad, Base1, Cuota1, ...extra })

describe('ALT3 · resumenDeLoLeido', () => {
  it('cuenta emitidas del ejercicio por actividad y suma las bases del anterior', () => {
    const r = resumenDeLoLeido({
      ejercicio: 2026,
      emitidas: [em(2026, 1, 100, 21), em(2026, 1, 50, 0), em(2026, 2, 10, 2.1), em(2025, 1, 1000, 210), em(2025, 1, 500.5, 0, { Base2: 100 }), em(2024, 1, 9999)],
      recibidas: [{ Ejercicio: 2026, CuotaRetencion: 15 }, { Ejercicio: 2026, CuotaRetencion: 0 }, { Ejercicio: 2025, CuotaRetencion: 7 }],
    })
    expect(r.emitidasPorActividad).toEqual({ 1: 2, 2: 1 })
    expect(r.emitidasConIva).toBe(2)
    expect(r.emitidasAnteriorImporte).toBe(1600.5)
    expect(r.recibidasTotal).toBe(2)
    expect(r.recibidasConRetencion).toBe(1)
  })
  it('sin nada leído: ceros (y el territorio se pedirá)', () => {
    const r = resumenDeLoLeido({ ejercicio: 2026, emitidas: [], recibidas: [] })
    expect(r).toMatchObject({ emitidasPorActividad: {}, emitidasAnteriorImporte: 0, emitidasConIva: 0, emitidasAnteriorConIva: 0, recibidasConRetencion: 0, recibidasTotal: 0 })
  })
  it('bases y cuotas con coma decimal o texto', () => {
    expect(baseDeEmitida({ Base1: '10,5', Base2: 2 })).toBe(12.5)
    expect(llevaIva({ Cuota1: '0', Cuota3: '4,2' })).toBe(true)
    expect(llevaIva({})).toBe(false)
  })
  it('el resumen encaja con proponerAlta: más de 600.000 € el año anterior → normal obligatoria', () => {
    const resumen = resumenDeLoLeido({ ejercicio: 2026, emitidas: [em(2026, 1, 10, 2.1), em(2025, 1, 700_000, 147_000)], recibidas: [] })
    const p = proponerAlta({
      codigo: '22', catalogoIae: new Set(['1_844']),
      parametros: { CIF: 'X1234567L', NombreFiscal: 'Ficticia Uno', TipoContabilidad: 1 },
      actividades: [{ Codigo: 1, Epigrafe: '844', TipoActividad: 1, FechaInicio: 20180101, FechaFin: 0 }], resumen,
    })
    expect(p.ok).toBe(true)
    expect(p.perfil?.tax_regime_propuesto).toBe('normal')
    expect(p.perfil?.puede_elegir_simplificada).toBe(false)
    expect(p.documentos).toEqual({ emitidas: 1, recibidas: 0 })
  })
})

describe('ALT3 · fraseAlta', () => {
  it('dice qué ha entrado, con números', () => {
    expect(fraseAlta({ codigo: '22', nombre: 'Ficticia Uno', actividades: 1, recibidas: 172, otros: 28, ejercicios: [2025, 2026], avisos: 0 }))
      .toBe('Dada de alta: 22 · Ficticia Uno · 1 actividad · traídas 0 emitidas, 0 otros ingresos, 172 recibidas y 28 otros gastos (2025 y 2026). Los bienes de inversión y los PDF llegan en los siguientes pasos.')
  })
  it('plural y avisos', () => {
    expect(fraseAlta({ codigo: '1', nombre: 'A', actividades: 4, recibidas: 0, otros: 0, ejercicios: [], avisos: 2 })).toContain('4 actividades')
    expect(fraseAlta({ codigo: '1', nombre: 'A', actividades: 4, recibidas: 0, otros: 0, ejercicios: [], avisos: 2 })).toContain('2 avisos')
  })
})
