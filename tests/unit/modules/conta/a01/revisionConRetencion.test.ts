// tests/unit/modules/conta/a01/revisionConRetencion.test.ts
//
// A01 · La revisión de las facturas de la autónoma (persona física): cada línea con su retención (la de su base y su
// total), la factura con «Retención IRPF 15 %» y total = lo cobrado al céntimo. Sin «retiene», como siempre.
// Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { armarRevision, filasExcel, type EntradaRevision, type LineaMandada } from '@/modules/conta/gestoria/r22/borradores'

let n = 0
const l = (cliente: number, base: number, total: number, o: Partial<LineaMandada> = {}): LineaMandada => ({
  gcCobroId: `AR${++n}`, cliente, serie: '1', estado: 'mandada', concepto: '00026', texto: 'GESTORIA MENSUAL', base, total, origen: null, ...o })
const entrada = (mandado: LineaMandada[], o: Partial<EntradaRevision> = {}): EntradaRevision => ({
  mes: '2026-11', serie: '1', mandado,
  clientes: [{ codigo: 101, nombre: 'Cliente de Prueba, S.L.', nif: 'B00000000' }, { codigo: 102, nombre: 'Otro de Prueba, S.L.', nif: 'B00000002' }],
  conceptos: [{ codigo: '00026', descripcion: 'Asesoría', porIva: 21, conRetencion: true }, { codigo: '0002', descripcion: 'GESTION LABORAL', porIva: 21, conRetencion: false }],
  anteriores: [], ...o,
})

describe('A01 · revisión con retención', () => {
  it('480 con retención + 80 sin: base 560, IVA 117,60, retención −72,00, total 605,60 = lo cobrado', () => {
    const r = armarRevision(entrada([l(101, 480, 508.8), l(101, 80, 96.8, { concepto: '0002', texto: 'GESTION LABORAL EMPRESA (4 EMPLEADOS)' })], { retiene: true }))
    expect(r.noCuadran).toEqual([])
    expect(r.facturas[0]).toMatchObject({ baseCent: 56000, ivaCent: 11760, retencion: { pct: 15, cent: 7200 }, totalCent: 60560 })
    expect(r.facturas[0].lineas.map((x) => x.retencionCent ?? 0)).toEqual([7200, 0])
  })
  it('el Excel: Base + IVA − Retención = Total en cada línea', () => {
    const r = armarRevision(entrada([l(102, 20, 21.2, { concepto: '0002' })], { retiene: true }))
    const [fila] = filasExcel(r.facturas)
    expect(fila.slice(5)).toEqual([20, 21, 4.2, -3, 0, 21.2])
  })
  it('sin «retiene» (QBO), una línea con retención no cuadra con ningún IVA: como antes, no se adivina', () => {
    const r = armarRevision(entrada([l(101, 20, 21.2)]))
    expect(r.facturas).toEqual([])
    expect(r.noCuadran).toHaveLength(1)
  })
  it('con «retiene», una línea sin retención sale igual que en QBO', () => {
    const a = armarRevision(entrada([l(101, 20, 24.2)], { retiene: true })), b = armarRevision(entrada([l(101, 20, 24.2)]))
    expect(a.facturas[0]).toMatchObject({ baseCent: 2000, ivaCent: 420, retencion: null, totalCent: 2420 })
    const cifras = (f: (typeof a.facturas)[number]) => [f.baseCent, f.ivaCent, f.retencion, f.totalCent, f.porTipo, f.ivaFilas, f.filas.map((x) => x.fila)]
    expect(cifras(a.facturas[0])).toEqual(cifras(b.facturas[0]))
  })
})

describe('A01 · sin el aviso de QBO «lleva retención en Cegid»', () => {
  it('con «retiene», no sale: la retención la decide lo cobrado', () => {
    const r = armarRevision(entrada([l(101, 20, 21.2)], { retiene: true }))
    expect(r.facturas[0].avisos.filter((a) => a.texto.includes('lleva retención'))).toEqual([])
  })
})
