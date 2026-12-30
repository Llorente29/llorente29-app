// tests/unit/modules/conta/pdf-falta/pdfQueFalta.test.ts
//
// El PDF que falta, en el servidor: de lo que devuelve conta_facturas_sin_pdf al modelo de QBO, con las mismas cifras; lo que el modelo no
// pinta, falla y se dice; y una que falla no para a las demás. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { datosDe, datosDeSinPdf, hacerLosQueFaltan, type EmitidaSinPdf, type FacturaSinPdf, type PiezasPdf } from '../../../../../supabase/functions/_shared/factura/pdfQueFalta'
import { comprobarFacturaQbo, facturaQboPdf } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const emisor = { nombre: 'Gestoría Inventada SL', nif: 'B00000000', direccion: ['Calle Falsa 1', '28000 Madrid'], contacto: null, logo: null }
const factura = (o: Partial<FacturaSinPdf> = {}): FacturaSinPdf => ({
  id: 'a', numero: '2026/1/9001', fecha: '2026-11-17', vence: '2026-11-17', fechaOperacion: null, notas: null,
  cliente: { nombre: 'Cliente Inventado SL', nif: 'B11111111', calle: 'Calle Inventada 2', cp: '28001', ciudad: 'Madrid', provincia: 'Madrid' },
  codigo: 9001, formaCobro: null, base: 444.3, iva: 93.3, recargo: 0, retencion: 0, retencionPct: 0, total: 537.6,
  tipos: [{ pct: 21, base: 444.3, iva: 93.3, rec: 0 }],
  lineas: [{ concepto: 'Servicio A', cantidad: 1, precio: 80, descuento: 0, tipo: 21, importe: 80 }, { concepto: 'Servicio B', cantidad: 1, precio: 364.3, descuento: 0, tipo: 21, importe: 364.3 }],
  suplidos: 0, porque: null, verifactu: false, cobros: [{ fecha: '2026-11-12', importe: 537.6 }], corrige: null, ...o,
})
const exenta = factura({ numero: '2026/4/9012', base: 244.38, iva: 0, total: 244.38, tipos: [{ pct: 0, base: 244.38, iva: 0, rec: 0 }], porque: 'E1', cobros: [],
  lineas: [{ concepto: 'Comisión inventada', cantidad: 1, precio: 244.38, descuento: 0, tipo: 0, importe: 244.38 }] })
const abono = factura({ numero: '2026/2/9037', base: -40, iva: -8.4, total: -48.4, tipos: [{ pct: 21, base: -40, iva: -8.4, rec: 0 }], cobros: [],
  lineas: [{ concepto: 'Servicio A', cantidad: 1, precio: -40, descuento: 0, tipo: 21, importe: -40 }], corrige: { numero: '2026/1/9000', tipo: 'importes', motivo: 'Devolución', lineas: [] } })

describe('el PDF que falta', () => {
  it('una normal: sus cifras, su cliente con su código y su cobro, y cuadra', () => {
    const d = datosDeSinPdf(factura(), emisor)
    expect([d.baseCent, d.ivaCent, d.totalCent]).toEqual([44430, 9330, 53760])
    expect(d.cliente).toEqual({ nombre: 'Cliente Inventado SL', nif: 'B11111111', direccion: ['Calle Inventada 2', '28001 Madrid'], codigo: 9001 })
    expect(d.pagado).toEqual({ fecha: '2026-11-12', cent: 53760 })
    expect(comprobarFacturaQbo(d)).toEqual([])
    expect(facturaQboPdf(jsPDF, d).length).toBeGreaterThan(1000)
  })
  it('una exenta dice por qué, y sin el porqué no hay PDF', () => {
    const d = datosDeSinPdf(exenta, emisor)
    expect(d.notas).toContain('Operación exenta de IVA (art. 20 de la Ley 37/1992).')
    expect(facturaQboPdf(jsPDF, d).length).toBeGreaterThan(1000)
    expect(() => datosDeSinPdf({ ...exenta, porque: null }, emisor)).toThrow(/no dice por qué/)
  })
  it('un abono dice a cuál rectifica y pinta su diferencia', () => {
    const d = datosDeSinPdf(abono, emisor)
    expect(d.rectifica?.numero).toBe('2026/1/9000')
    expect(d.filas).toEqual([expect.objectContaining({ nombre: 'Servicio A', importeCent: -4000 })])
    expect(d.totalCent).toBe(-4840)
    expect(facturaQboPdf(jsPDF, d).length).toBeGreaterThan(1000)
  })
  it('las cifras que llegan como texto (numeric de la base) valen igual', () => {
    expect(datosDeSinPdf(factura({ base: '444.30', iva: '93.30', total: '537.60' }), emisor).totalCent).toBe(53760)
  })
  it('la traída cuyo PDF de Cegid está a nombre de otro: con la línea que se dejó dicha, sin cobros ni forma de pago', () => {
    const d = datosDeSinPdf(factura({ numero: '2026/1/9400', vence: null, codigo: null, base: 50, iva: 10.5, retencionPct: null, total: 60.5, tipos: [{ pct: 21, base: 50, iva: 10.5, rec: 0 }], cobros: [],
      lineas: [{ concepto: 'Certificado inventado', cantidad: 1, precio: 50, descuento: 0, tipo: 21, importe: 50 }] }), emisor)
    expect([d.baseCent, d.ivaCent, d.totalCent]).toEqual([5000, 1050, 6050])
    expect(comprobarFacturaQbo(d)).toEqual([])
    expect(facturaQboPdf(jsPDF, d).length).toBeGreaterThan(1000)
  })
  it('lo que el modelo no pinta no se calla: QR de VERI*FACTU y suplidos', () => {
    expect(() => datosDeSinPdf(factura({ verifactu: true }), emisor)).toThrow(/VERI\*FACTU/)
    expect(() => datosDeSinPdf(factura({ suplidos: 1 }), emisor)).toThrow(/suplidos/)
  })
  it('una que falla no para a las demás, se dice cuál, y el emisor se lee una vez por empresa', async () => {
    const guardados: string[] = []; let leidos = 0
    const p: PiezasPdf = {
      pendientes: async () => [factura(), factura({ id: 'b', numero: '2026/1/9002', suplidos: 1 }), factura({ id: 'c', numero: '2026/1/9003' })].map((f) => ({ id: f.id, account_id: 'cta', company_id: 'emp', factura: f })),
      emisor: async () => { leidos++; return emisor }, pintar: (d) => facturaQboPdf(jsPDF, d), guardar: async (_c, id) => { guardados.push(id) },
    }
    const r = await hacerLosQueFaltan(p)
    expect(r.hechos).toEqual(['2026/1/9001', '2026/1/9003']); expect(guardados).toEqual(['a', 'c']); expect(leidos).toBe(1)
    expect(r.fallos).toEqual([{ numero: '2026/1/9002', motivo: expect.stringContaining('suplidos') }])
  })
  it('hace como mucho los del tope, y las que fallan no gastan sitio', async () => {
    const p: PiezasPdf = {
      pendientes: async () => ['1', '2', '3', '4', '5', '6'].map((k) => ({ id: k, account_id: 'cta', company_id: 'emp', factura: factura({ id: k, numero: k, suplidos: Number(k) <= 3 ? 1 : 0 }) })),
      emisor: async () => emisor, pintar: () => new Uint8Array(1), guardar: async () => {},
    }
    const r = await hacerLosQueFaltan(p, 2)
    expect(r.hechos).toEqual(['4', '5']); expect(r.fallos).toHaveLength(3)
  })
  it('una de «Facturar el mes» sale con lo guardado al emitirla: sus filas, su periodo, su cobro y sus suplidos', async () => {
    const f: EmitidaSinPdf = { id: 'm', numero: '2026/1/9100', guardada: { invoice_id: 'm', serie: '1', cliente: 9100, numero: '2026/1/9100', fecha: '2026-12-29', con_pdf: false,
      customer: { nombre: 'Cliente Inventado SL', nif: 'B11111111', calle: 'Calle Inventada 2', cp: '28001', ciudad: 'Madrid', provincia: 'Madrid' },
      base_cent: 10000, iva_cent: 2100, total_cent: 13100, retencion_cent: 0, retencion_pct: null, retencion_tipos: 0, suplidos: [{ frase: 'Tasa inventada', cent: 1000 }],
      datos: { filas: [{ tipo: 'linea', nombre: 'Servicio A', mes: 'noviembre 2026', explicacion: null, cantidad: 1, precioCent: 10000, importeCent: 10000 }], pago: { forma: 'Transferencia bancaria', detalle: null },
        pagado: { fecha: '2026-11-12', cent: 13100 }, mes_servicio: 'noviembre 2026' } } }
    const d = datosDe(f, emisor)
    expect([d.baseCent, d.ivaCent, d.totalCent, d.periodo, d.cliente.codigo, d.pago.forma]).toEqual([10000, 2100, 13100, 'noviembre 2026', 9100, 'Transferencia bancaria'])
    expect(d.pagado).toEqual({ fecha: '2026-11-12', cent: 13100 }); expect(d.suplidos).toEqual([{ frase: 'Tasa inventada', cent: 1000 }])
    expect(comprobarFacturaQbo(d)).toEqual([])
    const guardados: string[] = []
    const p: PiezasPdf = { pendientes: async () => [f, { ...f, id: 'n', numero: '2026/1/9101', guardada: { ...f.guardada, datos: null } }].map((x) => ({ id: x.id, account_id: 'cta', company_id: 'emp', factura: x })),
      emisor: async () => emisor, pintar: (x) => facturaQboPdf(jsPDF, x), guardar: async (_c, id) => { guardados.push(id) } }
    const r = await hacerLosQueFaltan(p)
    expect(guardados).toEqual(['m']); expect(r.fallos).toEqual([{ numero: '2026/1/9101', motivo: expect.stringContaining('no tiene guardado') }])
  })
})
