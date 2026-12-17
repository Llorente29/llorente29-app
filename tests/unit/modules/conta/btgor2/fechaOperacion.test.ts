// tests/unit/modules/conta/btgor2/fechaOperacion.test.ts
//
// btgor2 (17/12) · La fecha de operación de una factura emitida, cuando no es la de expedición:
//   · el PDF la dice («Fecha de operación: dd/mm/aaaa») solo si es otra;
//   · la salida a ERP10: por la conexión va en FechaOperacion; en el Excel, que lleva las tres fechas en una columna, solo si
//     es del mismo trimestre que la factura (si no, ERP10 la declararía en el de la factura: no sale y dice por qué).
// Datos inventados (T11).

import { jsPDF } from 'jspdf'
import { describe, expect, it } from 'vitest'
import { facturaVentaPdf, type DatosFacturaPdf } from '../../../../../supabase/functions/_shared/facturaVentaPdf'
import { facturaEmitidaErp10 } from '../../../../../supabase/functions/_shared/erp10Escribir'
import { emitidaParaApi, leerEmitida, trimestre, type EmitidaParaErp10, type LineaEmitida } from '../../../../../supabase/functions/_shared/erp10Ficheros'

const texto = (b: Uint8Array) => new TextDecoder('latin1').decode(b)
const D: DatosFacturaPdf = {
  empresa: { nombre: 'Gestoría Prueba btgor2 SL', nif: 'B00000000', direccion: null },
  numero: '2026/3/145', fecha: '2026-12-17', vence: null, formaCobro: 'Tarjeta',
  cliente: { nombre: 'Cliente Inventado btgor2', nif: 'B11111111', direccion: null },
  lineas: [{ concepto: 'Emisión de certificado', cantidad: 1, precio: 50, descuento: 0, tipo: 21, importe: 50 }],
  porTipo: [{ tipo: 21, base: 50, iva: 10.5, recargo: 0 }], base: 50, iva: 10.5, recargo: 0, retencion: null, total: 60.5, notas: null, rectifica: null,
}

describe('btgor2 · el PDF', () => {
  it('con fecha de operación distinta, la dice debajo de la de la factura', () => {
    const t = texto(facturaVentaPdf(jsPDF, { ...D, fechaOperacion: '2026-10-20' }))
    expect(t).toContain('Fecha de operaci')
    expect(t).toContain('20/10/2026')
    expect(t).toContain('17/12/2026')
  })
  it('sin ella, o igual a la de la factura, no dice nada', () => {
    expect(texto(facturaVentaPdf(jsPDF, D))).not.toContain('Fecha de operaci')
    expect(texto(facturaVentaPdf(jsPDF, { ...D, fechaOperacion: '2026-12-17' }))).not.toContain('Fecha de operaci')
  })
})

const L = (cuenta: string, debe: number, haber: number, iva?: [number, number]): LineaEmitida =>
  ({ cuenta, debe, haber, tipoIva: iva ? iva[0] : null, baseIva: iva ? iva[1] : null })
const FACTURA = (operacion: string | null): EmitidaParaErp10 => ({
  entryId: '00000000-0000-4000-8000-000000000145', fecha: '2026-12-17',
  factura: { numero: '2026/3/145', fecha: '2026-12-17', operacion }, cliente: { nombre: 'Cliente Inventado btgor2', nif: 'B11111111' },
  rectificativa: false, tipoFactura: 'F1', operacion: 'interior', recargo: 0, retencion: 0, tienePdf: true, serie: '3',
  lineas: [L('43000773', 60.5, 0), L('70500000', 0, 50), L('47700021', 0, 10.5, [21, 50])],
})
const PLAN = new Map<string, string>()

describe('btgor2 · la salida a ERP10', () => {
  it('el trimestre de una fecha', () => {
    expect([trimestre('2026-10-20'), trimestre('2026-12-17'), trimestre('2026-09-30'), trimestre('2026-01-01')]).toEqual(['2026-4T', '2026-4T', '2026-3T', '2026-1T'])
  })
  it('del mismo trimestre: sale, y por la conexión lleva FechaOperacion', () => {
    const x = leerEmitida(FACTURA('2026-10-20'))
    expect('porque' in x).toBe(false)
    if ('porque' in x) return
    expect(x.fechaOperacion).toBe('2026-10-20')
    const api = emitidaParaApi(x, { fecha: '2026-12-17', cliente: { nombre: 'Cliente Inventado btgor2', nif: 'B11111111' }, serie: '3' }, PLAN)
    const h = facturaEmitidaErp10(api, { hoy: '2026-12-17' })
    expect('factura' in h && h.factura).toMatchObject({ FechaFactura: 20261217, FechaOperacion: 20261020 })
  })
  it('sin fecha de operación (o igual a la de la factura): como siempre, sin FechaOperacion', () => {
    for (const op of [null, '2026-12-17']) {
      const x = leerEmitida(FACTURA(op))
      if ('porque' in x) throw new Error(x.porque)
      expect(x.fechaOperacion).toBeUndefined()
      const h = facturaEmitidaErp10(emitidaParaApi(x, { fecha: '2026-12-17', cliente: { nombre: 'X', nif: 'B11111111' }, serie: '3' }, PLAN), { hoy: '2026-12-17' })
      expect('factura' in h && 'FechaOperacion' in h.factura).toBe(false)
    }
  })
  it('de otro trimestre: no sale por el Excel, y dice por qué', () => {
    const x = leerEmitida(FACTURA('2026-09-30'))
    expect('porque' in x && x.porque).toContain('otro trimestre')
  })
})
