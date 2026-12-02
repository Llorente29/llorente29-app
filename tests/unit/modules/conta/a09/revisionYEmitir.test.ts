// tests/unit/modules/conta/a09/revisionYEmitir.test.ts
//
// A09 · La factura de un cobro partido como Cegid, en la revisión (r22/borradores.ts) y en lo que se emite (r23/emitir.ts): base
// 63,31, IVA 13,29 (sobre la suma sin redondear), retención 7,50, total 69,10; la fila del recargo con 2 × 1,6529 €. Y una factura
// de siempre no cambia. Todo INVENTADO (T11) salvo las cifras.
import { describe, expect, it } from 'vitest'
import { armarRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'
import { loteAEmitir } from '@/modules/conta/gestoria/r23/emitir'
import { TABLA_AUTONOMA } from '../../../../../supabase/functions/_shared/cegidMandar'
import { precioQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const k = 'mov:00000000-0000-4000-8000-000000000017'
const m = (x: Partial<LineaMandada> & Pick<LineaMandada, 'gcCobroId' | 'concepto' | 'texto' | 'base' | 'total'>): LineaMandada =>
  ({ cliente: 9589, serie: '1', estado: 'mandada', origen: k, fecha: '2026-11-17', ...x })
const conceptos = [{ codigo: '00026', descripcion: 'Asesoria Emprendimiento', porIva: 21, conRetencion: true }, { codigo: '0023', descripcion: 'VIGILANCIA DE NOTIFICACIONES', porIva: 21, conRetencion: false },
  { codigo: '0013', descripcion: 'Recargo Aplicado por Cobro Devuelto', porIva: 21, conRetencion: false }]
const revisar = (mandado: LineaMandada[]) => armarRevision({ mes: '2026-12', serie: '1', mandado, clientes: [{ codigo: 9589, nombre: 'Cliente de prueba', nif: '00000000T' }],
  conceptos, anteriores: [], retiene: true, comoQbo: { conceptos: TABLA_AUTONOMA.comoQbo!, nombres: TABLA_AUTONOMA.cegid } })

describe('A09 · la factura del cobro partido', () => {
  const r = revisar([
    m({ gcCobroId: k, concepto: '00026', texto: 'Asesoria Emprendimiento', base: 50, total: 53, cantidad: 1, precio: 50, retencionCent: 750 }),
    m({ gcCobroId: `${k}:l2`, concepto: '0023', texto: 'Vigilancia de notificaciones', base: 10, total: 12.1, cantidad: 1, precio: 10, retencionCent: 0 }),
    m({ gcCobroId: `${k}:l3`, concepto: '0013', texto: 'Recargo por cobro devuelto', base: 3.31, total: 4, cantidad: 2, precio: 1.6529, retencionCent: 0 }),
  ])
  it('la revisión: 63,31 + 13,29 − 7,50 = 69,10', () => {
    expect(r.noCuadran).toEqual([])
    const f = r.facturas[0]
    expect([f.baseCent, f.ivaCent, f.retencion?.cent, f.totalCent]).toEqual([6331, 1329, 750, 6910])
    expect(f.ivaFilas.reduce((t, x) => t + x, 0)).toBe(1329)
    const recargo = f.filas.find((x) => x.fila.tipo === 'linea' && x.fila.importeCent === 331)!.fila
    expect(recargo).toMatchObject({ cantidad: 2, precioCent: 165.29, importeCent: 331 })
    if (recargo.tipo === 'linea') expect(precioQbo(recargo.precioCent)).toBe('1,6529 €')
  })
  it('lo que se emite: la línea del recargo con su cantidad y su precio', () => {
    const lote = loteAEmitir(r.facturas)
    expect(lote.fuera).toEqual([])
    const f = lote.facturas[0]
    expect(f.total_cent).toBe(6910)
    expect(f.lineas.reduce((t, l) => t + l.base_cent, 0)).toBe(6331)
    expect(f.lineas.reduce((t, l) => t + l.iva_cent, 0)).toBe(1329)
    expect(f.lineas.reduce((t, l) => t + (l.retencion_cent ?? 0), 0)).toBe(750)
    expect(f.lineas.find((l) => l.base_cent === 331)).toMatchObject({ cantidad: 2, precio: 1.6529 })
    expect(f.lineas.filter((l) => l.precio != null)).toHaveLength(1)
  })
  it('el Bizum de 63,60 € de asesoría (una línea, con retención): 60,00 + 12,60 − 9,00, como sus facturas', () => {
    const b = revisar([m({ gcCobroId: k, concepto: '00026', texto: 'Asesoria Emprendimiento', base: 60, total: 63.6 })])
    expect(b.noCuadran).toEqual([])
    const f = b.facturas[0]
    expect([f.baseCent, f.ivaCent, f.retencion?.cent, f.totalCent]).toEqual([6000, 1260, 900, 6360])
    expect(loteAEmitir(b.facturas).facturas[0].lineas).toEqual([expect.objectContaining({ base_cent: 6000, iva_cent: 1260, retencion_cent: 900 })])
  })
  it('una factura de siempre (céntimos exactos): el IVA línea a línea, sin cantidad ni precio', () => {
    const s = revisar([m({ gcCobroId: 'G1', origen: null, concepto: '0023', texto: 'Vigilancia', base: 10.02, total: 12.12 }),
      m({ gcCobroId: 'G2', origen: null, concepto: '0023', texto: 'Vigilancia 2', base: 10.02, total: 12.12 }),
      m({ gcCobroId: 'G3', origen: null, concepto: '0023', texto: 'Vigilancia 3', base: 10.02, total: 12.12 })])
    expect([s.facturas[0].ivaCent, s.facturas[0].totalCent]).toEqual([630, 3636])
    expect(loteAEmitir(s.facturas).facturas[0].lineas.every((l) => l.precio == null)).toBe(true)
  })
})

// A11 (Julio, 02/12) · Con los nombres de sus conceptos (la autónoma), la línea del recargo sale «Recargo por cobro devuelto ·
// octubre 2026» (cobrado en noviembre, facturado en diciembre: el mes de antes de su cargo, como la asesoría) (no «Recargo Aplicado por Cobro Devuelto» de Cegid), con el mismo criterio de mes que las demás líneas, y
// las cifras no cambian: 2 × 1,6529 € y 63,31 + 13,29 − 7,50 = 69,10. El cliente y los textos, inventados; las cifras, las
// del cliente que lo pidió (medido con SELECT en producción: sus facturas de Cegid de 2026 llevan ese título en el 0013).
describe('A11 · el recargo por cobro devuelto, con su nombre y su mes', () => {
  const anteriores = [{ serie: '1', cliente: 9589, fecha: 20261014, total: 69.1, lineas: [
    { codigoConcepto: '00026', tituloConcepto: 'Asesoria Emprendimiento', importe: 50 }, { codigoConcepto: '0023', tituloConcepto: 'VIGILANCIA DE NOTIFICACIONES', importe: 10 },
    { codigoConcepto: '', tituloConcepto: 'PAGO 14.10.26', importe: 0 }, { codigoConcepto: '0013', tituloConcepto: 'Recargo Aplicado por Cobro Devuelto', importe: 1.6529 }] }]
  const mandado = [
    m({ gcCobroId: k, concepto: '00026', texto: 'Asesoria Emprendimiento', base: 50, total: 53, cantidad: 1, precio: 50, retencionCent: 750 }),
    m({ gcCobroId: `${k}:l2`, concepto: '0023', texto: 'Vigilancia de notificaciones', base: 10, total: 12.1, cantidad: 1, precio: 10, retencionCent: 0 }),
    m({ gcCobroId: `${k}:l3`, concepto: '0013', texto: 'Recargo Aplicado por Cobro Devuelto', base: 3.31, total: 4, cantidad: 2, precio: 1.6529, retencionCent: 0 }),
  ]
  const propios = armarRevision({ mes: '2026-12', serie: '1', mandado, clientes: [{ codigo: 9589, nombre: 'Cliente de prueba', nif: '00000000T' }],
    conceptos, anteriores, retiene: true, comoQbo: { conceptos: TABLA_AUTONOMA.comoQbo!, nombres: TABLA_AUTONOMA.cegid }, nombresPropios: true })
  it('«Recargo por cobro devuelto · octubre 2026», con el mismo mes que «Asesoría Emprendimiento»', () => {
    const f = propios.facturas[0]
    const ls = f.filas.map((a) => a.fila).filter((x) => x.tipo === 'linea')
    const recargo = ls.find((x) => x.importeCent === 331)!
    expect(recargo).toMatchObject({ nombre: 'Recargo por cobro devuelto', mes: 'octubre 2026', cantidad: 2, precioCent: 165.29 })
    const asesoria = ls.find((x) => x.importeCent === 5000)!
    expect(asesoria.mes).toBe(recargo.mes)
    expect(f.avisos.map((a) => a.tipo)).not.toContain('sin_servicio')
  })
  it('las cifras, las mismas: 63,31 + 13,29 − 7,50 = 69,10, y lo que se emite igual', () => {
    const f = propios.facturas[0]
    expect([f.baseCent, f.ivaCent, f.retencion?.cent, f.totalCent]).toEqual([6331, 1329, 750, 6910])
    const e = loteAEmitir(propios.facturas).facturas[0]
    expect(e.total_cent).toBe(6910)
    expect(e.lineas.find((l) => l.base_cent === 331)).toMatchObject({ cantidad: 2, precio: 1.6529 })
  })
  it('sin nombres propios (QBO), como estaba: el recargo sin mes', () => {
    const r = revisar(mandado)
    const recargo = r.facturas[0].filas.map((a) => a.fila).find((x) => x.tipo === 'linea' && x.importeCent === 331)!
    expect(recargo).toMatchObject({ mes: null })
    expect((recargo as { nombre: string }).nombre).not.toBe('Recargo por cobro devuelto')
  })
})

