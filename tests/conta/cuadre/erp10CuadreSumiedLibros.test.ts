// CN2b · El lado Sumied del cuadre: recibidas, otros gastos y otros ingresos, contra el libro. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { docsOtrosSumied, docsRecibidasSumied, tipoFacturaRecibida, type EntradaOtros, type EntradaRecibidas } from '../../../supabase/functions/_shared/erp10CuadreSumiedLibros'
import { comparar, deFilaErp10 } from '../../../supabase/functions/_shared/erp10Cuadre'
import type { ActividadLibro, GrupoPuesto } from '../../../supabase/functions/_shared/estimacion/libro'

const act: ActividadLibro = { id: 'a2', numero: 2, descripcion: 'Actividad inventada', grupoIngresos: '01', grupoGastos: '15' }
const rec = (o: Record<string, unknown> = {}) => ({
  id: 'r1', status: 'aprobada', doc_kind: 'invoice', invoice_number: 'F-0001', invoice_date: '2026-11-03', created_at: '2026-11-04T10:00:00Z',
  issuer_tax_id: 'B00000000', supplier_id: null, tax_base_total: 100, tax_total: 21, surcharge_total: null, grand_total: 121,
  withholding_amount: null, withholding_base: null, withholding_rate_id: null, discarded_at: null, ...o,
})
const puesto = (o: Partial<GrupoPuesto> = {}): GrupoPuesto => ({ grupo: '15', actividadId: 'a2', quien: null, ...o })
const entrada = (o: Partial<EntradaRecibidas> = {}): EntradaRecibidas => ({
  ejercicio: 2026, facturas: [rec()], tramos: new Map([['r1', [{ vat_pct: 21, base: 100, vat_amount: 21 }]]]),
  puestos: new Map([['r1', puesto()]]), claves: new Map([['r1', { ejercicio: 2026, actividad: 2, numero: 40, origen: 'erp10' as const }]]),
  nifProveedor: new Map(), pctRetencion: new Map(), autoliquidadas: [], actividades: [act], actividadPorDefecto: 1, ...o,
})
const filaRec = (o: Record<string, unknown> = {}) => ({
  Ejercicio: 2026, Actividad: 2, Numero: 40, Fecha: 20261103, CifProveedor: 'B00000000', NumeroFactura: 'F-0001',
  Base1: 100, Iva1: 21, Cuota1: 21, Total: 121, GrupoGastos: '15', ImporteGasto1: 100, TipoFactura: 1, Clave340: 1, ...o,
})
const campos = (s: ReturnType<typeof docsRecibidasSumied>, filas: Record<string, unknown>[], libro: 'recibida' | 'otro_gasto' | 'otro_ingreso' = 'recibida') =>
  comparar(s, filas.map((f) => deFilaErp10(libro, f)!)).map((d) => d.campo)

describe('recibidas: lo que se compara', () => {
  it('una recibida igual en los dos lados no da diferencias', () => {
    expect(campos(docsRecibidasSumied(entrada()), [filaRec()])).toEqual([])
  })
  it('solo entran las guardadas en el libro, vivas y del ejercicio de su clave', () => {
    const e = entrada({
      facturas: [rec(), rec({ id: 'r2' }), rec({ id: 'r3', discarded_at: '2026-11-05' }), rec({ id: 'r4', invoice_date: '2025-12-30' })],
      puestos: new Map([['r1', puesto()], ['r3', puesto()], ['r4', puesto()]]),
      claves: new Map([['r1', { ejercicio: 2026, actividad: 2, numero: 40, origen: 'erp10' as const }], ['r4', { ejercicio: 2026, actividad: 2, numero: 41, origen: 'sumied' as const }]]),
    })
    expect(docsRecibidasSumied(e).map((d) => d.docId)).toEqual(['r1', 'r4'])
  })
  it('un abono resta con los dos signos que pueda traer, y cuadra con el de ERP10 en negativo', () => {
    const e = entrada({ facturas: [rec({ doc_kind: 'credit_note' })] })
    const [d] = docsRecibidasSumied(e)
    expect(d.total).toBe(-12100)
    expect(d.tramos).toEqual([{ base: -10000, pct: 2100, cuota: -2100, recargo: 0 }])
    expect(campos([d], [filaRec({ Base1: -100, Cuota1: -21, Total: -121, ImporteGasto1: -100 })])).toEqual([])
  })
  it('ABO2 · un abono con tramos de los dos signos cuadra con ERP10: se les da la vuelta a todos', () => {
    const e = entrada({
      facturas: [rec({ doc_kind: 'credit_note', tax_base_total: 10, tax_total: 2.1, grand_total: 12.1 })],
      tramos: new Map([['r1', [{ vat_pct: 21, base: -70, vat_amount: -14.7 }, { vat_pct: 21, base: 80, vat_amount: 16.8 }]]]),
    })
    const [d] = docsRecibidasSumied(e)
    expect(d.tramos.map((t) => [t.base, t.cuota]).sort((a, b) => a[0] - b[0])).toEqual([[-8000, -1680], [7000, 1470]])
    expect(campos([d], [filaRec({ Base1: 70, Cuota1: 14.7, Base2: -80, Iva2: 21, Cuota2: -16.8, Total: -12.1, ImporteGasto1: -10 })])).toEqual([])
    // El leído de su PDF, ya en negativo, se queda como está.
    const pdf = entrada({ facturas: [rec({ doc_kind: 'credit_note', tax_base_total: -100, tax_total: -21, grand_total: -121 })], tramos: new Map([['r1', [{ vat_pct: 21, base: -100, vat_amount: -21 }]]]) })
    expect(docsRecibidasSumied(pdf)[0].tramos).toEqual([{ base: -10000, pct: 2100, cuota: -2100, recargo: 0 }])
  })
  it('el recargo se compara por factura, caiga en el tramo que caiga', () => {
    const e = entrada({ facturas: [rec({ surcharge_total: 5.2, grand_total: 126.2 })] })
    expect(campos(docsRecibidasSumied(e), [filaRec({ CuotaRecargo1: 5.2, Total: 126.2 })])).toEqual([])
    expect(campos(docsRecibidasSumied(e), [filaRec({ CuotaRecargo1: 5.1, Total: 126.2 })])).toEqual(['recargo'])
  })
  it('si el libro no suma lo mismo que sus tramos, su base y su cuota también se comparan', () => {
    const e = entrada({ facturas: [rec({ tax_base_total: 110, tax_total: 21, grand_total: 131 })] })
    const [d] = docsRecibidasSumied(e)
    expect(d.totalesLibro).toEqual({ base: 11000, cuota: 2100 })
    expect(campos([d], [filaRec({ Total: 131 })])).toEqual(['base_total'])
    // Con el libro igual a sus tramos, no se repite la diferencia del tramo.
    expect(docsRecibidasSumied(entrada())[0].totalesLibro).toBeUndefined()
  })
  it('REV2 · un ticket nacido en Sumied lleva su I.V.A. al gasto, igual que el grupo 19 de ERP10', () => {
    const ticket = { vat_non_deductible: true, vat_non_deductible_reason: 'ticket_sin_nif' }
    const [d] = docsRecibidasSumied(entrada({ facturas: [rec(ticket)] }))
    expect([d.gasto, d.ivaGasto]).toEqual([12100, 2100])
    const conEl19 = filaRec({ GrupoGastos2: '19', ImporteGasto2: 21 })
    expect(campos([d], [conEl19])).toEqual([])
    // Si allí se dedujera, el cuadre lo dice.
    expect(campos([d], [filaRec()])).not.toEqual([])
    // «Sin ROI» se autoliquida: no va al gasto. Y de la leída de ERP10 manda su marca.
    expect(docsRecibidasSumied(entrada({ facturas: [rec({ ...ticket, vat_non_deductible_reason: 'sin_roi' })] }))[0].ivaGasto).toBeUndefined()
    expect(docsRecibidasSumied(entrada({ facturas: [rec(ticket)], marcas: new Map([['r1', { recargoEq: false, gasto: null, ivaGasto: null }]]) }))[0].ivaGasto).toBeUndefined()
    // VEN1 · El de ERP10, con su signo: una con descuentos puede restar. En un abono, en negativo.
    const marcas = (ivaGasto: number) => new Map([['r1', { recargoEq: false, gasto: 82.13, ivaGasto }]])
    expect(docsRecibidasSumied(entrada({ facturas: [rec({})], marcas: marcas(-2.72) }))[0].ivaGasto).toBe(-272)
    expect(docsRecibidasSumied(entrada({ facturas: [rec({ doc_kind: 'credit_note' })], marcas: marcas(-2.72) }))[0].ivaGasto).toBe(-272)
    // El abono, en negativo.
    expect(docsRecibidasSumied(entrada({ facturas: [rec({ ...ticket, doc_kind: 'credit_note' })] }))[0].ivaGasto).toBe(-2100)
  })
  it('n.º de factura: los 20 caracteres que van a ERP10 (los últimos)', () => {
    const e = entrada({ facturas: [rec({ invoice_number: 'ES2026-B000000000012345678' })] })
    expect(docsRecibidasSumied(e)[0].factura).toBe('B000000000012345678')
  })
  it('N.I.F.: el de la factura o, sin él, el del proveedor', () => {
    const e = entrada({ facturas: [rec({ issuer_tax_id: null, supplier_id: 'p1' })], nifProveedor: new Map([['p1', 'b 0000000 0']]) })
    expect(docsRecibidasSumied(e)[0].nif).toBe('B00000000')
  })
  it('A1 · N.I.F.: la que ERP10 guarda sin N.I.F. se lee sin él (y cuadra con la fila de ERP10 sin CifProveedor)', () => {
    const e = entrada({ facturas: [rec({ supplier_id: 'p1' })], nifProveedor: new Map([['p1', 'B00000000']]), sinNifErp10: new Set(['r1']) })
    expect(docsRecibidasSumied(e)[0].nif).toBe('')
    expect(campos(docsRecibidasSumied(e), [filaRec({ CifProveedor: '' })])).toEqual([])
    expect(campos(docsRecibidasSumied(entrada()), [filaRec({ CifProveedor: '' })])).toEqual(['nif'])
  })
  it('retención: el % del tipo guardado; sin base guardada, la base no se compara; sin tipo ni base, tampoco el %', () => {
    const conTipo = entrada({ facturas: [rec({ withholding_amount: 15, withholding_rate_id: 'w15', grand_total: 106 })], pctRetencion: new Map([['w15', 15]]) })
    const [a] = docsRecibidasSumied(conTipo)
    expect(a.retencion).toEqual({ base: 0, pct: 1500, cuota: 1500 })
    expect(a.sinBaseRetencion).toBe(true)
    expect(campos([a], [filaRec({ BaseRetencion: 100, PorcentajeRetencion: 15, CuotaRetencion: 15, Total: 106 })])).toEqual([])
    const conBase = entrada({ facturas: [rec({ withholding_amount: 7, withholding_base: 100, grand_total: 114 })] })
    expect(docsRecibidasSumied(conBase)[0].retencion).toEqual({ base: 10000, pct: 700, cuota: 700 })
    const sinNada = entrada({ facturas: [rec({ withholding_amount: 7, grand_total: 114 })] })
    const [c] = docsRecibidasSumied(sinNada)
    expect(c.sinPctRetencion).toBe(true)
    expect(campos([c], [filaRec({ PorcentajeRetencion: 7, CuotaRetencion: 7, Total: 114 })])).toEqual([])
  })
  it('repartida en varios grupos (GRP1): los grupos con su base, como el libro', () => {
    const lineas = [{ grupo: '15', concepto: null, base: 6000, iva: 1260, recargo: 0, retencion: 0 }, { grupo: '20', concepto: null, base: 4000, iva: 840, recargo: 0, retencion: 0 }]
    const e = entrada({ puestos: new Map([['r1', puesto({ lineas })]]) })
    const [d] = docsRecibidasSumied(e)
    expect(d.grupo).toBe('15')
    expect(d.grupos).toEqual([{ grupo: '15', importe: 6000 }, { grupo: '20', importe: 4000 }])
    expect(campos([d], [filaRec({ ImporteGasto1: 60, GrupoGastos2: '20', ImporteGasto2: 40 })])).toEqual([])
    expect(campos([d], [filaRec()])).toEqual(['grupos'])
  })
  it('sin clave de ERP10: «sin_numero», con la actividad de su ficha', () => {
    const [d] = docsRecibidasSumied(entrada({ claves: new Map() }))
    expect(d.numero).toBeNull()
    expect(d.actividad).toBe(2)
    expect(d.origen).toBe('sumied')
    expect(campos([d], [])).toEqual(['sin_numero'])
  })
})

describe('recibidas: el TipoFactura del 303 de Sumied', () => {
  const auto = (o: Record<string, unknown> = {}) => rec({ id: 'x', tax_base_total: 100, tax_total: 21, grand_total: 100, ...o })
  it('A1 · un TipoFactura de ERP10 que el 303 no distingue (6) se lleva tal cual, con cuota o sin ella', () => {
    expect(tipoFacturaRecibida(rec(), [], new Map([[String(rec().id), 6]]))).toBe(6)
    expect(tipoFacturaRecibida(rec(), [], new Map([[String(rec().id), 1]]))).toBe(1)
  })
  it('no autoliquidada → 1', () => {
    expect(tipoFacturaRecibida(rec(), [])).toBe(1)
  })
  it('autoliquidada: su propio TipoFactura de ERP10', () => {
    expect(tipoFacturaRecibida(auto(), [{ documentoId: 'x', nif: 'FR000', fecha: '2026-01-01', tipo: 7 }])).toBe(7)
  })
  it('autoliquidada sin el suyo: el de la última del mismo N.I.F.', () => {
    const otras = [
      { documentoId: 'y', nif: 'IE000', fecha: '2026-02-01', tipo: 5 as const },
      { documentoId: 'z', nif: 'IE000', fecha: '2026-05-01', tipo: 7 as const },
      { documentoId: 'w', nif: 'OTRO', fecha: '2026-09-01', tipo: 5 as const },
    ]
    expect(tipoFacturaRecibida(auto({ issuer_tax_id: 'IE000' }), otras)).toBe(7)
  })
  it('autoliquidada sin ninguna de ERP10: por el país (UE → 5; si no, 7)', () => {
    expect(tipoFacturaRecibida(auto({ issuer_tax_id: 'DE000' }), [])).toBe(5)
    expect(tipoFacturaRecibida(auto({ issuer_tax_id: 'US000' }), [])).toBe(7)
    expect(tipoFacturaRecibida(auto({ issuer_tax_id: 'B0000000' }), [])).toBe(7)
  })
  it('una autoliquidada con TipoFactura 1 en ERP10 sale como diferencia', () => {
    const e = entrada({ facturas: [auto({ id: 'r1', issuer_tax_id: 'DE000' })] })
    expect(campos(docsRecibidasSumied(e), [filaRec({ CifProveedor: 'DE000', Total: 100 })])).toEqual(['tipo_factura'])
  })
})

describe('otros gastos e ingresos', () => {
  const mov = (o: Record<string, unknown> = {}) => ({ id: 'm1', tipo: 'gasto', ejercicio: 2026, numero: 3, fecha: '2026-04-30', actividad_id: 'a2', tercero_nif: 'b0000000x', ...o })
  const ent = (o: Partial<EntradaOtros> = {}): EntradaOtros => ({
    ejercicio: 2026, tipo: 'gasto', movimientos: [mov()], lineas: new Map([['m1', [{ grupo: '18', importe: 250.5 }]]]),
    claves: new Map([['m1', { ejercicio: 2026, actividad: 2, numero: 7, origen: 'erp10' as const }]]), actividades: [act], actividadPorDefecto: 1, ...o,
  })
  const filaOtro = (o: Record<string, unknown> = {}) => ({ Ejercicio: 2026, Actividad: 2, Numero: 7, Fecha: 20260430, TipoGasto: '18', NifProveedor: 'B0000000X', Importe: 250.5, ...o })
  it('un otro gasto igual en los dos lados no da diferencias', () => {
    expect(campos(docsOtrosSumied(ent()), [filaOtro()], 'otro_gasto')).toEqual([])
  })
  it('compara fecha, N.I.F., importe y grupo', () => {
    expect(campos(docsOtrosSumied(ent()), [filaOtro({ Fecha: 20260501, NifProveedor: 'B1', Importe: 250.49, TipoGasto: '19' })], 'otro_gasto'))
      .toEqual(['fecha', 'grupo', 'nif', 'total'])
  })
  it('varias líneas en varios grupos: el importe es la suma y el reparto sale frente a una fila de ERP10', () => {
    const e = ent({ lineas: new Map([['m1', [{ grupo: '18', importe: 200 }, { grupo: '19', importe: 50.5 }]]]) })
    expect(campos(docsOtrosSumied(e), [filaOtro()], 'otro_gasto')).toEqual(['grupos'])
  })
  it('los ingresos no comparan el N.I.F. (ERP10 no lo lleva)', () => {
    const e = ent({ tipo: 'ingreso', movimientos: [mov({ tipo: 'ingreso' })] })
    const [d] = docsOtrosSumied(e)
    expect(d.libro).toBe('otro_ingreso')
    expect(d.nif).toBe('')
    expect(campos([d], [{ Ejercicio: 2026, Actividad: 2, Numero: 7, Fecha: 20260430, TipoIngreso: '18', Importe: 250.5 }], 'otro_ingreso')).toEqual([])
  })
  it('solo los de su tipo y su ejercicio (por la clave de ERP10)', () => {
    const e = ent({ movimientos: [mov(), mov({ id: 'm2', tipo: 'ingreso' }), mov({ id: 'm3', ejercicio: 2025 })] })
    expect(docsOtrosSumied(e).map((d) => d.docId)).toEqual(['m1'])
  })
})
