// tests/unit/modules/conta/a09/partirCobro.test.ts
//
// A09 · Partir un cobro en líneas como las factura Cegid (supabase/functions/_shared/factura/partirCobro.ts). Las 8 facturas
// de 2026 de un cliente de la autónoma, con el cliente y los números de factura INVENTADOS (T11) y las mismas cifras: el
// cálculo da exactamente su base, su IVA, su retención y su total.
import { describe, expect, it } from 'vitest'
import { cifrasDeLineas, comprobarReparto, propuestaDeSuFactura, precioEnPalabras, type FacturaCegidParaPartir } from '../../../../../supabase/functions/_shared/factura/partirCobro'

const L = (codigoConcepto: string, cantidad: number, importe: number, llevaRetencion: boolean, tituloConcepto: string) => ({ codigoConcepto, cantidad, importe, llevaRetencion, tituloConcepto })
const ASESORIA = L('00026', 1, 50, true, 'Asesoria Emprendimiento')
const VIGILANCIA = L('0023', 1, 10, false, 'VIGILANCIA DE NOTIFICACIONES')
const RECARGO2 = L('0013', 2, 1.6529, false, 'Recargo Aplicado por Cobro Devuelto')
const RECARGO1 = L('0013', 1, 1.6529, false, 'Recargo Aplicado por Cobro Devuelto')
const TEXTO = (t: string) => ({ codigoConcepto: '', cantidad: 0, importe: 0, llevaRetencion: false, tituloConcepto: t })
const CLIENTE = 999
// Las 8, como están en Cegid (orden de sus líneas incluido), con base, IVA, retención y total de Cegid.
const OCHO: (FacturaCegidParaPartir & { base: number; iva: number; ret: number })[] = [
  { codigo: 9001, fecha: 20260120, total: 67.1, base: 61.65, iva: 12.95, ret: 7.5, lineas: [ASESORIA, VIGILANCIA, RECARGO1, TEXTO('16 01 26')] },
  { codigo: 9002, fecha: 20260317, total: 69.1, base: 63.31, iva: 13.29, ret: 7.5, lineas: [ASESORIA, RECARGO2, VIGILANCIA, TEXTO('PAGO 17 03 26')] },
  { codigo: 9003, fecha: 20260326, total: 69.1, base: 63.31, iva: 13.29, ret: 7.5, lineas: [ASESORIA, VIGILANCIA, TEXTO('PAGO 26 03 26'), RECARGO2] },
  { codigo: 9004, fecha: 20260401, total: 69.1, base: 63.31, iva: 13.29, ret: 7.5, lineas: [ASESORIA, RECARGO2, VIGILANCIA, TEXTO('PAGO 01 04 26')] },
  { codigo: 9005, fecha: 20260514, total: 69.1, base: 63.31, iva: 13.29, ret: 7.5, lineas: [ASESORIA, RECARGO2, VIGILANCIA, TEXTO('PAGO 14.05')] },
  { codigo: 9006, fecha: 20260710, total: 69.1, base: 63.31, iva: 13.29, ret: 7.5, lineas: [ASESORIA, VIGILANCIA, RECARGO2, TEXTO('PAGO 10.07.26')] },
  { codigo: 9007, fecha: 20260729, total: 69.1, base: 63.31, iva: 13.29, ret: 7.5, lineas: [ASESORIA, RECARGO2, VIGILANCIA, TEXTO('PAGO 29.07.26')] },
  { codigo: 9008, fecha: 20261014, total: 69.1, base: 63.31, iva: 13.29, ret: 7.5, lineas: [ASESORIA, VIGILANCIA, TEXTO('PAGO 14.10.26'), RECARGO2] },
].map((f) => ({ ...f, ejercicio: 2026, serie: '1', cliente: CLIENTE }))
const c = (e: number) => Math.round(e * 100)

describe('A09 · las 8 facturas de 2026, como las calcula Cegid', () => {
  for (const f of OCHO) {
    it(`la ${f.serie}/${f.codigo}: base ${f.base}, IVA ${f.iva}, retención ${f.ret}, total ${f.total}`, () => {
      const ls = (f.lineas ?? []).filter((l) => String(l.codigoConcepto)).map((l) => ({ concepto: String(l.codigoConcepto), texto: String(l.tituloConcepto), cantidad: Number(l.cantidad),
        precio: Number(l.importe), retencion: l.llevaRetencion === true }))
      const r = cifrasDeLineas(ls, true)
      expect(r.ok).toBe(true)
      if (!r.ok) return
      expect([r.baseCent, r.ivaCent, r.retencionCent, r.totalCent]).toEqual([c(f.base), c(f.iva), c(f.ret), c(f.total!)])
      expect(r.comoCegid).toBe(true)
      // El reparto del IVA por línea suma el de la factura, y cada línea da su parte de lo cobrado.
      expect(r.lineas.reduce((t, l) => t + l.ivaCent, 0)).toBe(r.ivaCent)
      expect(r.lineas.reduce((t, l) => t + l.totalCent, 0)).toBe(c(f.total!))
    })
  }
  it('con precios de 2 decimales no sale: 3,31 de recargo da 69,11', () => {
    const r = comprobarReparto([{ concepto: '00026', texto: null, cantidad: 1, precio: 50, retencion: true }, { concepto: '0023', texto: null, cantidad: 1, precio: 10, retencion: false },
      { concepto: '0013', texto: null, cantidad: 1, precio: 3.31, retencion: false }], 6910, true)
    expect(r.cuadra).toBe(false)
    expect(r.frase).toContain('69,11 €')
    expect(r.frase).toContain('sobran 0,01 €')
  })
  it('con cantidad 2 y precio 1,6529, cuadra con lo cobrado', () => {
    const r = comprobarReparto([{ concepto: '00026', texto: null, cantidad: 1, precio: 50, retencion: true }, { concepto: '0023', texto: null, cantidad: 1, precio: 10, retencion: false },
      { concepto: '0013', texto: null, cantidad: 2, precio: 1.6529, retencion: false }], 6910, true)
    expect(r.cuadra).toBe(true)
    expect(r.frase).toBe('Base 63,31 € + IVA 13,29 € − retención 7,50 € = 69,10 €: lo cobrado.')
    if (!r.ok) return
    expect(r.lineas.map((l) => [l.importeCent, l.ivaCent, l.retencionCent, l.totalCent])).toEqual([[5000, 1050, 750, 5300], [1000, 210, 0, 1210], [331, 69, 0, 400]])
  })
})

describe('A09 · lo de siempre no cambia', () => {
  it('céntimos exactos: el IVA línea a línea (R23r), aunque sobre la suma diera otro', () => {
    // 3 × 10,02: línea a línea 2,10 × 3 = 6,30; sobre la suma (30,06 × 21 % = 6,3126) sería 6,31.
    const r = cifrasDeLineas([1, 2, 3].map(() => ({ concepto: '0039', texto: null, cantidad: 1, precio: 10.02, retencion: false })), false)
    expect(r.ok && [r.ivaCent, r.comoCegid]).toEqual([630, false])
  })
  it('una empresa que no retiene no lleva retención', () => {
    expect(cifrasDeLineas([{ concepto: '0039', texto: null, cantidad: 1, precio: 10, retencion: true }], false)).toEqual({ ok: false, frase: 'La línea 1 lleva retención y esta empresa no factura con retención.' })
  })
  it('precio con 5 decimales o cantidad 0: no', () => {
    expect(cifrasDeLineas([{ concepto: '0039', texto: null, cantidad: 1, precio: 1.65291, retencion: false }], false).ok).toBe(false)
    expect(cifrasDeLineas([{ concepto: '0039', texto: null, cantidad: 0, precio: 1, retencion: false }], false).ok).toBe(false)
  })
})

describe('A09 · «Sí, como su factura de <mes>»', () => {
  it('propone las líneas de su última factura de 2026 si su total es el del cobro', () => {
    const p = propuestaDeSuFactura(OCHO, CLIENTE, 6910, true)
    expect(p?.factura).toBe('1/9008')
    expect(p?.mes).toBe('octubre')
    expect(p?.lineas).toEqual([
      { concepto: '00026', texto: 'Asesoria Emprendimiento', cantidad: 1, precio: 50, retencion: true },
      { concepto: '0023', texto: 'Vigilancia de notificaciones', cantidad: 1, precio: 10, retencion: false },
      { concepto: '0013', texto: 'Recargo Aplicado por Cobro Devuelto', cantidad: 2, precio: 1.6529, retencion: false },
    ])
  })
  it('si la última no tiene el total del cobro, nada (se reparte a mano)', () => {
    expect(propuestaDeSuFactura(OCHO, CLIENTE, 6710, true)).toBeNull()
    expect(propuestaDeSuFactura(OCHO, 12345, 6910, true)).toBeNull()
  })
  it('el precio, con sus 4 decimales', () => {
    expect(precioEnPalabras(1.6529)).toBe('1,6529 €')
    expect(precioEnPalabras(50)).toBe('50,00 €')
  })
})
