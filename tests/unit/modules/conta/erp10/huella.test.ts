// tests/unit/modules/conta/erp10/huella.test.ts
// SYN1 · La huella de una emitida: igual desde Sumied y desde lo leído de ERP10; un céntimo distinto la cambia.
import { describe, expect, it } from 'vitest'
import { altaDeLeida } from '../../../../../supabase/functions/_shared/erp10LibroApi'
import { contenidoDeErp10, contenidoDeLeida, huellaErp10, huellaSumied } from '../../../../../supabase/functions/_shared/erp10Huella'
import type { LeidaLibro } from '../../../../../supabase/functions/_shared/erp10LibroIngresos'

const x: LeidaLibro = {
  id: 'i1', entryId: null, serie: '1', numero: '2026/1/574', fecha: '2026-12-03', nif: 'b00000000', nombre: 'CLIENTE INVENTADO SL', grupo: '01',
  iva: [{ pct: 21, base: 10000, cuota: 2100 }], retencion: { base: 10000, pct: 15, cuota: 1500 }, base: 10000, cuotas: 2100, total: 10600,
  descripcion: 'Gestoría de diciembre', pdf: null,
}
const cuerpo = (l: LeidaLibro) => {
  const r = altaDeLeida(l, { actividad: 2, empresa: 1, numero: 7 })
  if ('porque' in r) throw new Error(r.porque)
  return r.cuerpo
}

describe('huella de una emitida', () => {
  it('la misma factura leída de Sumied y de ERP10 da la misma huella', async () => {
    expect(await huellaErp10(cuerpo(x))).toBe(await huellaSumied(x))
    expect(contenidoDeErp10(cuerpo(x))).toEqual(contenidoDeLeida(x))
  })
  it('da la misma con dos tipos de I.V.A., sin retención y con espacios y textos largos', async () => {
    const y: LeidaLibro = {
      ...x, numero: '  2026/1/575 ', nombre: 'N'.repeat(60), retencion: null,
      iva: [{ pct: 21, base: 10000, cuota: 2100 }, { pct: 10, base: 5000, cuota: 500 }], base: 15000, cuotas: 2600, total: 17600,
    }
    expect(await huellaErp10({ ...cuerpo(y), NombreCliente: 'N'.repeat(40) })).toBe(await huellaSumied(y))
  })
  it('un céntimo distinto, o otro dato, la cambia', async () => {
    const h = await huellaSumied(x)
    const c = cuerpo(x)
    expect(await huellaErp10({ ...c, Total: 105.99 })).not.toBe(h)
    expect(await huellaErp10({ ...c, Cuota1: 21.01 })).not.toBe(h)
    expect(await huellaErp10({ ...c, Fecha: 20261204 })).not.toBe(h)
    expect(await huellaErp10({ ...c, CifCliente: 'B00000001' })).not.toBe(h)
    expect(await huellaErp10({ ...c, GrupoIngresos: '02' })).not.toBe(h)
    expect(await huellaSumied({ ...x, retencion: null, total: 12100 })).not.toBe(h)
  })
  it('es un SHA-256 en hexadecimal', async () => {
    expect(await huellaSumied(x)).toMatch(/^[0-9a-f]{64}$/)
  })
})

import { contenidoDeAsiento, contenidoDeAsientoErp10, contenidoDeOtro, contenidoDeOtroErp10, huellaAsiento, huellaOtro } from '../../../../../supabase/functions/_shared/erp10Huella'

describe('huella de un otro movimiento', () => {
  const sumied = contenidoDeOtro({ tipo: 'gasto', fecha: '2026-11-05' }, { grupo: '03', concepto: 'Cuota de autónomos', importe: 294.0 })
  it('igual desde Sumied y desde ERP10 (concepto recortado a 40)', async () => {
    const largo = contenidoDeOtro({ tipo: 'gasto', fecha: '2026-11-05' }, { grupo: '03', concepto: 'C'.repeat(60), importe: 294 })
    expect(await huellaOtro(contenidoDeOtroErp10('gasto', { Fecha: 20261105, TipoGasto: '03', Concepto: 'Cuota de autónomos', Importe: 294 }))).toBe(await huellaOtro(sumied))
    expect(await huellaOtro(contenidoDeOtroErp10('gasto', { Fecha: 20261105, TipoGasto: '03', Concepto: 'C'.repeat(40), Importe: 294 }))).toBe(await huellaOtro(largo))
  })
  it('un céntimo, otro grupo o ingreso en vez de gasto la cambian', async () => {
    const h = await huellaOtro(sumied)
    expect(await huellaOtro(contenidoDeOtroErp10('gasto', { Fecha: 20261105, TipoGasto: '03', Concepto: 'Cuota de autónomos', Importe: 294.01 }))).not.toBe(h)
    expect(await huellaOtro(contenidoDeOtroErp10('gasto', { Fecha: 20261105, TipoGasto: '04', Concepto: 'Cuota de autónomos', Importe: 294 }))).not.toBe(h)
    expect(await huellaOtro(contenidoDeOtroErp10('ingreso', { Fecha: 20261105, TipoIngreso: '03', Concepto: 'Cuota de autónomos', Importe: 294 }))).not.toBe(h)
  })
})

describe('huella de un asiento de sociedad', () => {
  const lineas = [
    { cuenta: '4000000001', debit: 0, credit: 121 },
    { cuenta: '6290000000', debit: 100, credit: 0 },
    { cuenta: '4720000021', debit: 21, credit: 0 },
  ]
  const sumied = contenidoDeAsiento('2026-05-02', lineas)
  const deErp10 = (cambia: (d: Record<string, unknown>[]) => void = () => {}) => {
    const d: Record<string, unknown>[] = [
      { Cuenta: '4720000021', Debe: 21, Haber: 0 }, { Cuenta: '4000000001', Debe: 0, Haber: 121 }, { Cuenta: '6290000000', Debe: 100, Haber: 0 },
    ]
    cambia(d)
    return contenidoDeAsientoErp10({ Fecha: 20260502, Detalles: d })
  }
  it('el mismo asiento leído de los dos lados da la misma huella, en cualquier orden de líneas', async () => {
    expect(await huellaAsiento(deErp10())).toBe(await huellaAsiento(sumied))
  })
  it('un céntimo, una subcuenta o la fecha distintos la cambian', async () => {
    const h = await huellaAsiento(sumied)
    expect(await huellaAsiento(deErp10((d) => { d[0].Debe = 21.01 }))).not.toBe(h)
    expect(await huellaAsiento(deErp10((d) => { d[2].Cuenta = '6290000001' }))).not.toBe(h)
    expect(await huellaAsiento(contenidoDeAsiento('2026-05-03', lineas))).not.toBe(h)
  })
})
