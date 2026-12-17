// tests/unit/modules/conta/erp10/libroApi.test.ts
// API1 · De la factura leída para el libro al cuerpo de ERP10 (medido en la 99999, 17/12).
import { describe, expect, it } from 'vitest'
import { altaDeLeida, cuantasSalen, diferencias, siguienteNumero } from '../../../../../supabase/functions/_shared/erp10LibroApi'
import type { LeidaLibro } from '../../../../../supabase/functions/_shared/erp10LibroIngresos'

const x: LeidaLibro = {
  id: 'i1', entryId: null, serie: '1', numero: '2026/1/574', fecha: '2026-12-03', nif: 'B00000000', nombre: 'CLIENTE INVENTADO SL', grupo: '01',
  iva: [{ pct: 21, base: 10000, cuota: 2100 }], retencion: { base: 10000, pct: 15, cuota: 1500 }, base: 10000, cuotas: 2100, total: 10600,
  descripcion: 'Gestoría de diciembre', pdf: 'a/b.pdf',
}

describe('altaDeLeida', () => {
  it('arma el cuerpo con su Numero, su empresa y la retención', () => {
    const r = altaDeLeida(x, { actividad: 2, empresa: 1625, numero: 634 })
    if ('porque' in r) throw new Error(r.porque)
    expect(r.cuerpo).toMatchObject({
      Empresa: 1625, Numero: 634, Ejercicio: 2026, Fecha: 20261203, Actividad: 2, NumeroFactura: '2026/1/574', GrupoIngresos: '01',
      Base1: 100, Iva1: 21, Cuota1: 21, BaseRetencion: 100, PorcentajeRetencion: 15, CuotaRetencion: 15, TipoRetencion: 1, Total: 106,
    })
  })
  it('no va sin grupo, ni con un número de factura de más de 20 letras, ni sin Numero', () => {
    expect('porque' in altaDeLeida({ ...x, grupo: null }, { actividad: 2, empresa: 1, numero: 1 })).toBe(true)
    expect('porque' in altaDeLeida({ ...x, numero: '2026/1/5740000000000000' }, { actividad: 2, empresa: 1, numero: 1 })).toBe(true)
    expect('porque' in altaDeLeida(x, { actividad: 2, empresa: 1, numero: 0 })).toBe(true)
  })
})

describe('lo que se lee de vuelta', () => {
  it('sin diferencias si ERP10 guarda lo mandado', () => {
    const r = altaDeLeida(x, { actividad: 2, empresa: 1, numero: 5 })
    if ('porque' in r) throw new Error(r.porque)
    expect(diferencias(r.cuerpo, { ...r.cuerpo, GrupoIngresos: '01 ' })).toEqual([])
    expect(diferencias(r.cuerpo, { ...r.cuerpo, Total: 105.99, Fecha: 20261204 })).toEqual(['Total', 'Fecha'])
  })
})

describe('Numero y primera vez', () => {
  it('el siguiente al más alto, y 1 si no hay', () => {
    expect(siguienteNumero([])).toBe(1)
    expect(siguienteNumero([{ Numero: 633 }, { Numero: 12 }])).toBe(634)
  })
  it('en una empresa que no es de pruebas, la primera vez sale una sola', () => {
    expect(cuantasSalen({ pendientes: 58, yaSalioPorApi: false, esPruebas: false })).toBe(1)
    expect(cuantasSalen({ pendientes: 58, yaSalioPorApi: true, esPruebas: false })).toBe(58)
    expect(cuantasSalen({ pendientes: 58, yaSalioPorApi: false, esPruebas: true })).toBe(58)
    expect(cuantasSalen({ pendientes: 1, yaSalioPorApi: false, esPruebas: false })).toBe(1)
  })
})
