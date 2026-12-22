// tests/unit/modules/conta/fqm1/qboDeVenta.test.ts
//
// FQM1 · Una factura hecha a mano sale con el modelo de «Facturar el mes» (facturaQboPdf): de los datos de la V01 a los del
// modelo, y el modelo pinta lo que solo trae una manual (rectificativa, recargo, notas, sin forma de pago). Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { jsPDF } from 'jspdf'
import { datosQboDeVenta, direccionQbo, guardadoEsLaFactura, pagadoDeCobros } from '../../../../../supabase/functions/_shared/factura/qboDeVenta'
import { comprobarFacturaQbo, facturaQboPdf } from '../../../../../supabase/functions/_shared/facturaQboPdf'
import type { DatosFacturaPdf } from '../../../../../supabase/functions/_shared/facturaVentaPdf'

const emisor = { nombre: 'Gestoría Inventada SL', nif: 'B00000000', direccion: ['Calle Falsa 1', '28000 Madrid'], contacto: null, logo: null }
const venta = (o: Partial<DatosFacturaPdf> = {}): DatosFacturaPdf => ({
  empresa: { nombre: 'Gestoría Inventada SL', nif: 'B00000000', direccion: null }, numero: '2026/1/9001', fecha: '2026-12-21', vence: null,
  formaCobro: 'Transferencia bancaria', cliente: { nombre: 'Cliente Inventado SL', nif: 'B11111111', direccion: null },
  lineas: [{ concepto: 'Gestoría mensual', cantidad: 1, precio: 175.28, descuento: 0, tipo: 21, importe: 175.28 }],
  porTipo: [{ tipo: 21, base: 175.28, iva: 36.81, recargo: 0 }], base: 175.28, iva: 36.81, recargo: 0, retencion: null, total: 212.09,
  notas: null, rectifica: null, ...o,
})
const extras = { emisor, codigo: 167, direccion: ['Calle Inventada 2', '28001 Madrid'], pagado: null }
const texto = (pdf: Uint8Array) => new TextDecoder('latin1').decode(pdf)

describe('FQM1 · de la V01 al modelo de QBO', () => {
  it('una manual normal: mismas cifras en céntimos, cuadra y hace PDF', () => {
    const d = datosQboDeVenta(venta(), extras)
    expect(d.baseCent).toBe(17528); expect(d.ivaCent).toBe(3681); expect(d.totalCent).toBe(21209)
    expect(d.filas).toEqual([{ tipo: 'linea', nombre: 'Gestoría mensual', mes: null, explicacion: null, cantidad: 1, precioCent: 17528, importeCent: 17528 }])
    expect(d.cliente).toEqual({ nombre: 'Cliente Inventado SL', nif: 'B11111111', direccion: extras.direccion, codigo: 167 })
    expect(comprobarFacturaQbo(d)).toEqual([])
    expect(facturaQboPdf(jsPDF, d).length).toBeGreaterThan(1000)
  })
  it('el precio con 4 decimales y el descuento, explicado', () => {
    const d = datosQboDeVenta(venta({ lineas: [{ concepto: 'X', cantidad: 2, precio: 1.6529, descuento: 10, tipo: 21, importe: 2.98 }], porTipo: [{ tipo: 21, base: 2.98, iva: 0.63, recargo: 0 }], base: 2.98, iva: 0.63, total: 3.61 }), extras)
    expect(d.filas[0]).toMatchObject({ precioCent: 165.29, importeCent: 298, explicacion: 'Descuento 10 %' })
    expect(comprobarFacturaQbo(d)).toEqual([])
  })
  it('borrador: sin número ni fecha', () => {
    const d = datosQboDeVenta(venta({ numero: 'Borrador' }), { ...extras, borrador: true })
    expect(d.numero).toBeNull(); expect(d.fecha).toBeNull()
  })
  it('rectificativa: título, «Rectifica la …» y sus cifras son la diferencia (no se exige que las líneas sumen la base)', () => {
    const d = datosQboDeVenta(venta({ porTipo: [{ tipo: 21, base: -10, iva: -2.1, recargo: 0 }], base: -10, iva: -2.1, total: -12.1,
      rectifica: { numero: '2026/1/9000', motivo: 'Precio mal puesto', que: 'corrige los importes' } }), extras)
    expect(comprobarFacturaQbo(d)).toEqual([])
    expect(d.notas?.slice(0, 2)).toEqual(['Rectifica la 2026/1/9000: corrige los importes. Motivo: Precio mal puesto.', 'Los importes son la diferencia con la factura que rectifica.'])
    const t = texto(facturaQboPdf(jsPDF, d))
    expect(t.length).toBeGreaterThan(1000)
  })
  it('rectificativa de importes con diferencias: pinta solo lo que cambia, no la factura entera', () => {
    const d = datosQboDeVenta(venta({ porTipo: [{ tipo: 21, base: -20, iva: -4.2, recargo: 0 }], base: -20, iva: -4.2, total: -24.2,
      lineas: [{ concepto: 'Gestoría mensual', cantidad: 1, precio: 150, descuento: 0, tipo: 21, importe: 150 }, { concepto: 'Laboral · Persona Inventada', cantidad: 1, precio: 0, descuento: 0, tipo: 21, importe: 0 }],
      rectifica: { numero: '2026/1/9000', motivo: 'Baja', que: 'corrige los importes', diferencias: [{ concepto: 'Laboral · Persona Inventada', importe: -20, tipo: 21 }] } }), extras)
    expect(d.filas).toHaveLength(1)
    expect(d.filas[0]).toMatchObject({ nombre: 'Laboral · Persona Inventada', importeCent: -2000 })
    expect(comprobarFacturaQbo(d)).toEqual([])
  })
  it('recargo de equivalencia en el total', () => {
    const d = datosQboDeVenta(venta({ porTipo: [{ tipo: 21, base: 100, iva: 21, recargo: 5.2 }], lineas: [{ concepto: 'X', cantidad: 1, precio: 100, descuento: 0, tipo: 21, importe: 100 }], base: 100, iva: 21, recargo: 5.2, total: 126.2 }), extras)
    expect(d.recargoCent).toBe(520); expect(d.porTipo[0].recargoCent).toBe(520); expect(comprobarFacturaQbo(d)).toEqual([])
    expect(comprobarFacturaQbo({ ...d, porTipo: [{ ...d.porTipo[0], recargoCent: 500 }] })).toHaveLength(1)
    expect(facturaQboPdf(jsPDF, d).length).toBeGreaterThan(1000)
  })
  it('retención, sin IVA, vencimiento y notas van a las notas; sin forma de cobro no se inventa', () => {
    const d = datosQboDeVenta(venta({ formaCobro: null, vence: '2027-01-20', notas: ' Gracias ', sinIva: 'Exenta (art. 20 LIVA)',
      porTipo: [{ tipo: 21, base: 175.28, iva: 36.81, recargo: 0 }], retencion: { pct: 15, importe: 26.29 }, total: 185.8 }), extras)
    expect(d.pago.forma).toBe('')
    expect(d.retencion).toEqual({ pct: 15, cent: 2629 })
    expect(d.notas).toEqual(['Exenta (art. 20 LIVA)', 'Vencimiento: 20/01/2027', 'Gracias'])
    expect(comprobarFacturaQbo(d)).toEqual([])
    expect(facturaQboPdf(jsPDF, d).length).toBeGreaterThan(1000)
  })
  it('«consumidor final» no sale como NIF', () => {
    expect(datosQboDeVenta(venta({ cliente: { nombre: 'X', nif: 'consumidor final', direccion: null } }), extras).cliente.nif).toBeNull()
  })
  it('con QR de VERI*FACTU no se calla: lanza', () => {
    expect(() => datosQboDeVenta(venta({ verifactu: { modulos: [[true]], prueba: false } }), extras)).toThrow(/VERI\*FACTU/)
  })
  it('si no cuadra, el modelo no hace PDF', () => {
    expect(() => facturaQboPdf(jsPDF, datosQboDeVenta(venta({ total: 999 }), extras))).toThrow(/no cuadra/)
  })
})

describe('FQM1 · piezas', () => {
  it('direccionQbo, como datosDeEmitida', () => {
    expect(direccionQbo({ calle: 'Calle Inventada 2', cp: '28001', ciudad: 'Madrid', provincia: 'Madrid' })).toEqual(['Calle Inventada 2', '28001 Madrid'])
    expect(direccionQbo({ calle: null, cp: '08001', ciudad: 'Barcelona', provincia: 'Barcelona (provincia)' })).toEqual(['08001 Barcelona (Barcelona (provincia))'])
  })
  it('pagadoDeCobros: la fecha del último y la suma, nunca más que el total', () => {
    expect(pagadoDeCobros([], 100)).toBeNull()
    expect(pagadoDeCobros([{ fecha: '2026-12-02', importe: 30 }, { fecha: '2026-12-01', importe: 20 }], 100)).toEqual({ fecha: '2026-12-02', cent: 5000 })
    expect(pagadoDeCobros([{ fecha: '2026-12-02', importe: 150 }], 100)).toEqual({ fecha: '2026-12-02', cent: 10000 })
  })
  it('varios tipos: cada línea dice el suyo y hay base por tipo', () => {
    const d = datosQboDeVenta(venta({ lineas: [{ concepto: 'A', cantidad: 1, precio: 100, descuento: 0, tipo: 21, importe: 100 }, { concepto: 'Tasa', cantidad: 1, precio: 10, descuento: 0, tipo: 0, importe: 10 }],
      porTipo: [{ tipo: 21, base: 100, iva: 21, recargo: 0 }, { tipo: 0, base: 10, iva: 0, recargo: 0 }], base: 110, iva: 21, total: 131 }), extras)
    expect(d.filas.map((f) => f.explicacion)).toEqual(['IVA 21 %', 'Sin IVA'])
    expect(comprobarFacturaQbo(d)).toEqual([])
    expect(facturaQboPdf(jsPDF, d).length).toBeGreaterThan(1000)
  })
})

describe('FQM1 · lo guardado al emitir solo vale si es la factura tal como está', () => {
  const guardado = { ...datosQboDeVenta(venta(), extras), filas: [{ tipo: 'linea' as const, nombre: 'Gestoría mensual', mes: 'octubre 2026', explicacion: null, cantidad: 1, precioCent: 17528, importeCent: 17528 }] }
  const igual = venta({ lineas: [{ concepto: 'Gestoría mensual · octubre 2026', cantidad: 1, precio: 175.28, descuento: 0, tipo: 21, importe: 175.28 }] })
  it('la misma: sí', () => expect(guardadoEsLaFactura(guardado, igual)).toBe(true))
  it('otro cliente, otro importe u otro concepto (Modificar): no', () => {
    expect(guardadoEsLaFactura(guardado, { ...igual, cliente: { ...igual.cliente, nombre: 'Otro Inventado SL' } })).toBe(false)
    expect(guardadoEsLaFactura(guardado, { ...igual, total: 300 })).toBe(false)
    expect(guardadoEsLaFactura(guardado, { ...igual, lineas: [{ ...igual.lineas[0], concepto: 'Otra cosa' }] })).toBe(false)
  })
  it('un grupo de laboral: «nombre · mes · trabajador»', () => {
    const g = { ...guardado, baseCent: 4000, ivaCent: 840, totalCent: 4840, porTipo: [{ tipo: 21, baseCent: 4000, ivaCent: 840 }],
      filas: [{ tipo: 'grupo' as const, nombre: 'Gestión laboral', mes: 'octubre 2026', explicacion: null, trabajadores: [{ nombre: 'Persona Inventada Uno', cantidad: 1, precioCent: 2000, importeCent: 2000 }, { nombre: 'Persona Inventada Dos', cantidad: 1, precioCent: 2000, importeCent: 2000 }] }] }
    const v = venta({ base: 40, iva: 8.4, total: 48.4, porTipo: [{ tipo: 21, base: 40, iva: 8.4, recargo: 0 }], lineas: [
      { concepto: 'Gestión laboral · octubre 2026 · Persona Inventada Dos', cantidad: 1, precio: 20, descuento: 0, tipo: 21, importe: 20 },
      { concepto: 'Gestión laboral · octubre 2026 · Persona Inventada Uno', cantidad: 1, precio: 20, descuento: 0, tipo: 21, importe: 20 }] })
    expect(guardadoEsLaFactura(g, v)).toBe(true)
  })
})
