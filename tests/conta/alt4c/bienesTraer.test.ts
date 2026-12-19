// tests/conta/alt4c/bienesTraer.test.ts
// ALT4c · Los bienes de inversión de la API de ERP10 en la forma de la base. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { bienDeApi, bienesParaLaBase, RUTA_TRAER_BIENES } from '../../../supabase/functions/_shared/erp10BienesTraer'

const ok = { Empresa: 1, Codigo: 3, Actividad: 1, Denominacion: 'Ordenador inventado', Proveedor: 12, FechaDisposicion: 20250310, FechaCompra: 20250301, FechaVenta: 0,
  PrecioCompra: 1000, ImporteVenta: 0, ValorResidual: 0, TipoElemento: 1, Clasificacion: 1, NumFacturaCompra: 'F-1', PorcentAmortizacionAnual: 26 }

describe('ALT4c · bienDeApi', () => {
  it('un bien conocido entra con su % y su grupo, sin marcar', () => {
    const { fila, aviso, revisar } = bienDeApi(ok)
    expect(aviso).toBeNull(); expect(revisar).toBe(false)
    expect(fila).toMatchObject({ codigo: 3, descripcion: 'Ordenador inventado', actividad: 1, proveedor_erp10: 12, fecha_funcionamiento: '2025-03-10', fecha_compra: '2025-03-01',
      factura_compra: 'F-1', precio: 1000, valor_residual: 0, porcentaje: 26, grupo_tabla: 5, inmaterial: false, fecha_baja: null, observaciones: null })
    expect(fila?.erp10).toMatchObject({ TipoElemento: 1, Clasificacion: 1, revisar: false })
  })
  it('Clasificacion distinta: a revisar, no amortiza, el valor tal cual y nada de inmaterial', () => {
    const { fila, aviso, revisar } = bienDeApi({ ...ok, Clasificacion: 2 })
    expect(revisar).toBe(true); expect(aviso).toMatch(/A REVISAR/)
    expect(fila).toMatchObject({ porcentaje: null, grupo_tabla: null, inmaterial: false })
    expect(fila?.erp10).toMatchObject({ Clasificacion: 2, PorcentAmortizacionAnual: 26, revisar: true })
    expect(fila?.observaciones).toMatch(/A revisar/)
  })
  it('0 % o sin %: a revisar y sin porcentaje', () => {
    for (const p of [0, null]) {
      const { fila, revisar } = bienDeApi({ ...ok, PorcentAmortizacionAnual: p })
      expect(revisar).toBe(true); expect(fila).toMatchObject({ porcentaje: null, grupo_tabla: null })
    }
  })
  it('otro TipoElemento: a revisar', () => {
    expect(bienDeApi({ ...ok, TipoElemento: 3 }).revisar).toBe(true)
  })
  it('una venta con fecha posterior a la puesta en funcionamiento es baja; anterior, se ignora', () => {
    expect(bienDeApi({ ...ok, FechaVenta: 20260601, ImporteVenta: 300 }).fila).toMatchObject({ fecha_baja: '2026-06-01', motivo_baja: 'venta', importe_venta: 300 })
    expect(bienDeApi({ ...ok, FechaVenta: 20240101 }).fila).toMatchObject({ fecha_baja: null, motivo_baja: null, porcentaje: null })
  })
  it('el valor residual no supera el precio', () => {
    expect(bienDeApi({ ...ok, ValorResidual: 5000 }).fila?.valor_residual).toBe(1000)
  })
  it('lo que la base rechazaría entra limpio y a revisar', () => {
    const a = bienDeApi({ ...ok, ValorResidual: -5, ImporteVenta: -3, FechaVenta: 20260601 })
    expect(a.revisar).toBe(true); expect(a.fila).toMatchObject({ valor_residual: 0, importe_venta: 0, porcentaje: null })
    expect(bienDeApi({ ...ok, PorcentAmortizacionAnual: 150 }).fila).toMatchObject({ porcentaje: null, grupo_tabla: null })
    expect(bienDeApi({ ...ok, FechaVenta: 20240101 }).revisar).toBe(true)
    expect(bienDeApi({ ...ok, FechaDisposicion: 0 }).revisar).toBe(true)
    expect(bienDeApi({ ...ok, Codigo: 1000000 }).fila).toBeNull()
  })
  it('guarda tal cual el valor de ERP10 aunque no sea entero', () => {
    expect(bienDeApi({ ...ok, Clasificacion: '2.5' }).fila?.erp10).toMatchObject({ Clasificacion: '2.5', revisar: true })
  })
  it('sin fecha, sin código o sin precio: no entra y dice por qué', () => {
    for (const f of [{ ...ok, FechaDisposicion: 0, FechaCompra: 0 }, { ...ok, Codigo: 0 }, { ...ok, PrecioCompra: null }]) {
      const x = bienDeApi(f); expect(x.fila).toBeNull(); expect(x.aviso).toMatch(/no entra/)
    }
  })
  it('sin fecha de disposición usa la de compra', () => {
    expect(bienDeApi({ ...ok, FechaDisposicion: 0 }).fila).toMatchObject({ fecha_funcionamiento: '2025-03-01', porcentaje: null })
  })
})

describe('ALT4c · bienesParaLaBase', () => {
  it('cuenta los a revisar y no repite códigos', () => {
    const r = bienesParaLaBase([ok, { ...ok, Codigo: 4, Clasificacion: 2 }, { ...ok, Codigo: 4 }, { ...ok, Codigo: 0 }])
    expect(r.bienes.map((b) => b.codigo)).toEqual([3, 4]); expect(r.aRevisar).toBe(1); expect(r.avisos).toHaveLength(3)
  })
  it('la ruta lleva solo dígitos', () => { expect(RUTA_TRAER_BIENES('22')).toBe('/api/facturasestimaciones/inmovilizados/22'); expect(RUTA_TRAER_BIENES('2/../x')).toBe('/api/facturasestimaciones/inmovilizados/2') })
})
