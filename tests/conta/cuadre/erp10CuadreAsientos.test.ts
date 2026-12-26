// tests/conta/cuadre/erp10CuadreAsientos.test.ts
// CN5b · El cuadre de una sociedad con ERP10: recibidas, cobros y pagos, asientos y saldos. Datos inventados.
import { describe, expect, it } from 'vitest'
import { cuadrarEmitidas, cuadrarFacturas, repartirFacturas, type EmitidaSociedad, type EmitidaSumied } from '../../../supabase/functions/_shared/erp10CuadreSociedad.ts'
import {
  cuadrarAsientos, deApunteT, emparejarAsientos, fraseDelCuadre, type AsientoErp10, type AsientoSumied, type CobroSinAsiento, type LineaNeta, type TrozoConAsientos,
} from '../../../supabase/functions/_shared/erp10CuadreAsientos.ts'
import { apunteT, facturaT } from '../../../supabase/functions/_shared/erp10Traer.ts'

const LEIDO = '2026-12-22T02:10:00Z'
const COBRO: LineaNeta[] = [['43000001', -12100], ['57200000', 12100]]
const r = (doc: number, l: LineaNeta[] = COBRO, p: Partial<AsientoErp10> = {}): AsientoErp10 => ({ k: `2026|3|${doc}`, f: '2026-12-01', c: 'Cobro de prueba', l, ...p })
const s = (doc: number, l: LineaNeta[] = COBRO, p: Partial<AsientoSumied> = {}): AsientoSumied => ({
  id: `e${doc}`, numero: `1/${doc}`, claves: [`2026|3|${doc}`], fecha: '2026-12-01', concepto: 'Cobro de prueba', origen: 'sumied', deshace: null, facturaId: null,
  emitidaEn: '2026-12-01T09:00:00Z', entroEn: '2026-12-01T09:05:00Z', lineas: l, ...p,
})
const trozo = (asientos: AsientoErp10[], p: Partial<TrozoConAsientos> = {}): TrozoConAsientos[] => [{ desde: '2026-01-01', hasta: '2026-12-31', leidoEn: LEIDO, emitidas: [], recibidas: [], sinSaber: [], asientos, ...p }]
const cuadrar = (ss: AsientoSumied[], t: TrozoConAsientos[], frenados?: Map<string, string>, cobros?: CobroSinAsiento[]) => cuadrarAsientos(emparejarAsientos(ss, t), [], frenados, cobros)
/** Regla 9: las cifras suman a la vista. */
const suma = (x: Record<string, number>) => {
  for (const l of ['cobro', 'asiento']) {
    const n = (k: string) => x[`${l}.${k}`] ?? 0
    expect(n('iguales') + n('iguales_factura') + n('distintas') + n('solo_sumied') + n('en_camino') + n('esperan') + n('dichos_sumied')).toBe(n('sumied'))
    expect(n('iguales') + n('iguales_factura') + n('distintas') + n('solo_erp10') + n('dichos_erp10')).toBe(n('erp10'))
    expect(n('distintas') + n('solo_sumied') + n('solo_erp10') + n('sin_asiento')).toBe(n('diferencias'))
  }
  expect(x['cobro.diferencias'] + x['asiento.diferencias']).toBe(x.diferencias)
}

describe('CN5b · cobros, asientos y saldos', () => {
  it('iguales: ninguna diferencia y todos los saldos iguales', () => {
    const c = cuadrar([s(1), s(2)], trozo([r(2), r(1)]))
    expect([c.diferencias, c.saldos, c.esperan]).toEqual([[], [], []])
    expect(c.recuentos).toMatchObject({ 'cobro.iguales': 2, 'saldo.iguales': 2, 'saldo.distintos': 0 })
    suma(c.recuentos)
  })
  it('falta un cobro en ERP10: una diferencia, y los saldos dicen de qué asiento viene', () => {
    const c = cuadrar([s(1), s(2, COBRO, { claves: [], entroEn: null })], trozo([r(1)]))
    expect(c.diferencias).toHaveLength(1)
    expect(c.diferencias[0]).toMatchObject({ libro: 'cobro', campo: 'solo_sumied', factura: 'asiento 1/2', detalle: 'Cobro de prueba', valor_sumied: '12100', diferencia: 12100, trimestre: 4 })
    expect(c.saldos).toEqual([
      { ejercicio: 2026, cuenta: '43000001', sumied: -24200, erp10: -12100, por: 'asiento 1/2: -121,00 €' },
      { ejercicio: 2026, cuenta: '57200000', sumied: 24200, erp10: 12100, por: 'asiento 1/2: 121,00 €' },
    ])
    suma(c.recuentos)
  })
  it('un pago que solo está en ERP10, con su signo', () => {
    const c = cuadrar([], trozo([r(9, [['40000001', 5000], ['57200000', -5000]])]))
    expect(c.diferencias[0]).toMatchObject({ libro: 'cobro', campo: 'solo_erp10', factura: '3/9', numero: 9, valor_erp10: '-5000', diferencia: 5000 })
    suma(c.recuentos)
  })
  it('un asiento de ERP10 a cero que Sumied no tiene no es una diferencia', () => {
    const cero = deApunteT({ serie: '9', documento: 3, fecha: 20260331, tipo: 1, concepto: 'Liquidación', lineas: [{ cuenta: '47700000', concepto: '', debe: 0, haber: 0 }] })
    const c = cuadrar([s(1)], trozo([r(1), cero]))
    expect([c.diferencias, c.saldos]).toEqual([[], []])
    suma(c.recuentos)
  })
  it('un céntimo sale, y el mismo importe en otra cuenta también: es UNA diferencia', () => {
    const c = cuadrar([s(1), s(2)], trozo([r(1, [['43000001', -12101], ['57200000', 12101]]), r(2, [['43000099', -12100], ['57200000', 12100]])]))
    expect(c.diferencias.map((d) => [d.campo, d.diferencia, d.valor_sumied, d.valor_erp10])).toEqual([
      ['distinta', -1, '43000001: -121,00 € · 57200000: 121,00 €', '43000001: -121,01 € · 57200000: 121,01 €'],
      ['distinta', 0, '43000001: -121,00 € · 43000099: 0,00 €', '43000001: 0,00 € · 43000099: -121,00 €'],
    ])
    suma(c.recuentos)
  })
  it('otro día es una diferencia; las líneas partidas de otra manera, no', () => {
    const c = cuadrar([s(1), s(2, [['43000001', -10000], ['43000001', -2100], ['57200000', 12100], ['62600000', 0]])], trozo([r(1, COBRO, { f: '2026-12-02' }), r(2)]))
    expect(c.diferencias.map((d) => [d.factura, d.valor_sumied, d.valor_erp10])).toEqual([['3/1', 'fecha: 01/12/2026', 'fecha: 02/12/2026']])
    expect(c.saldos).toEqual([])
  })
  it('metido a mano en ERP10, o renumerado: casa por el día y las cuentas', () => {
    const c = cuadrar([s(1, COBRO, { claves: [] }), s(2, [['43000002', -1], ['57200000', 1]])], trozo([r(50), r(51, [['43000002', -1], ['57200000', 1]])]))
    expect(c.diferencias).toEqual([])
    expect(c.recuentos['asiento.renumerados']).toBe(1)
  })
  it('un asiento que salió en dos documentos se compara con los dos juntos', () => {
    const dia: LineaNeta[] = [['57000000', 1210], ['70000000', -1000], ['47700000', -210]]
    const c = cuadrar([s(1, dia, { claves: ['2026|1|7', '2026|3|8'] })],
      trozo([{ k: '2026|1|7', f: '2026-12-01', c: '', l: [['43000000', 1210], ['47700000', -210], ['70000000', -1000]] }, { k: '2026|3|8', f: '2026-12-01', c: '', l: [['43000000', -1210], ['57000000', 1210]] }]))
    expect(c.diferencias).toEqual([])
    suma(c.recuentos)
  })
  it('anulado en Sumied sin haber salido: con su contraasiento no deja nada, y no es una diferencia', () => {
    const c = cuadrar([s(1, COBRO, { claves: [] }), s(2, [['43000001', 12100], ['57200000', -12100]], { claves: [], deshace: 'e1' })], trozo([]))
    expect(c.diferencias).toEqual([])
    expect(c.recuentos['asiento.deshechos']).toBe(2)
    // Si el original sí está en ERP10, falta allí su anulación.
    expect(cuadrar([s(1), s(2, [['43000001', 12100], ['57200000', -12100]], { claves: [], deshace: 'e1' })], trozo([r(1)])).diferencias).toHaveLength(1)
  })
  it('lo que espera por una regla no es una diferencia ni mueve el saldo, y se cuenta con su porqué; sin la regla, falta', () => {
    const ss = [s(1), s(2, COBRO, { claves: [], entroEn: null })]
    const c = cuadrar(ss, trozo([r(1)]), new Map([['e2', 'Espera a que cuadre su mes']]))
    expect([c.diferencias, c.saldos]).toEqual([[], []])
    expect(c.esperan).toEqual([{ ejercicio: 2026, fecha: '2026-12-01', que: 'Cobro de prueba (asiento 1/2)', importe: 12100, motivo: 'Espera a que cuadre su mes' }])
    suma(c.recuentos)
    expect(cuadrar(ss, trozo([r(1)])).diferencias).toHaveLength(1)
  })
  it('un cobro sin asiento: si espera, aparte; si ya tendría que tenerlo, es una diferencia', () => {
    const cobro = (clave: string, falta: boolean): CobroSinAsiento => ({ clave, que: 'Cobro por banco', fecha: '2026-12-03', importe: 6050, motivo: falta ? 'Tiene cliente' : 'Sin cliente conocido', falta })
    const c = cuadrar([], trozo([]), undefined, [cobro('mov:1', true), cobro('mov:2', false)])
    expect(c.diferencias).toHaveLength(1)
    expect(c.diferencias[0]).toMatchObject({ libro: 'cobro', campo: 'sin_asiento', factura: 'Cobro por banco del 03/12/2026', diferencia: 6050 })
    expect(c.esperan).toHaveLength(1)
    expect(c.recuentos['cobro.esperan_sin_asiento']).toBe(1)
    suma(c.recuentos)
  })
  it('recién validado: en camino', () => {
    const c = cuadrar([s(1, COBRO, { claves: [], entroEn: null, emitidaEn: '2026-12-22T01:30:00Z' })], trozo([]))
    expect(c.recuentos['cobro.en_camino']).toBe(1)
    expect([c.diferencias, c.saldos]).toEqual([[], []])
  })
  it('de lo que ya se dice en su factura no se dice otra vez en su asiento, pero su saldo sí', () => {
    const fr: EmitidaSociedad = { factura: 'F-1', ejercicio: 2026, serie: '2', documento: 5, fecha: '2026-12-01', fechaFactura: '2026-12-01', nif: 'B00000000', tramos: [], retencion: 0, total: 100 }
    const as = r(5, [['40000001', -100], ['62900000', 100]], { k: '2026|2|5' })
    const t = trozo([as], { recibidas: [fr] })
    const f = cuadrarFacturas('recibida', [], t)
    const c = cuadrarAsientos(emparejarAsientos([], t), [f.dichas])
    expect(f.diferencias).toHaveLength(1)
    expect(c.diferencias).toEqual([])
    expect(c.recuentos['asiento.dichos_erp10']).toBe(1)
    expect(c.saldos).toHaveLength(2)
    suma(c.recuentos)
  })
  it('del apunte de ERP10: su clave, su día y sus cuentas en céntimos', () => {
    const a = apunteT({ Serie: '3', Documento: 4072, Fecha: 20261101, TipoAsiento: 0, Descripcion: '', Detalles: [{ Cuenta: '57200000', Descripcion: 'Pago', Debe: 0, Haber: 12.1 }, { Cuenta: '40000001', Debe: 12.1, Haber: 0 }] })
    expect(deApunteT(a)).toEqual({ k: '2026|3|4072', f: '2026-11-01', c: 'Pago', l: [['40000001', 1210], ['57200000', -1210]] })
  })
})

describe('CN5b · recibidas', () => {
  const f = (doc: number, p: Partial<EmitidaSociedad> = {}): EmitidaSociedad => ({
    factura: 'F-1', ejercicio: 2026, serie: '2', documento: doc, fecha: '2026-12-01', fechaFactura: '2026-11-30', nif: 'B00000000', tramos: [{ base: 10000, tipo: 21, cuota: 2100 }], retencion: 0, total: 12100, ...p,
  })
  const x = (doc: number, p: Partial<EmitidaSumied> = {}): EmitidaSumied => ({ ...f(doc), facturaId: `f${doc}`, asientoId: `e${doc}`, origen: 'erp10', emitidaEn: null, entroEn: null, ...p })
  const t = (recibidas: EmitidaSociedad[]) => trozo([], { recibidas })
  it('el mismo número de dos proveedores son dos facturas', () => {
    const c = cuadrarFacturas('recibida', [x(1, { documento: null, ejercicio: null, serie: null }), x(2, { nif: 'B11111111', documento: null, ejercicio: null, serie: null })], t([f(8, { nif: 'B11111111' }), f(9)]))
    expect(c.diferencias).toEqual([])
    expect(c.recuentos).toMatchObject({ 'recibida.iguales': 2, 'recibida.sumied': 2, 'recibida.erp10': 2 })
  })
  it('otro NIF en la misma factura es una diferencia, no dos que faltan', () => {
    const c = cuadrarFacturas('recibida', [x(1, { nif: 'B22222222' })], t([f(1)]))
    expect(c.diferencias.map((d) => [d.libro, d.campo, d.valor_erp10])).toEqual([['recibida', 'distinta', 'NIF: B00000000']])
  })
  it('la que falta, la que sobra, la que está fuera del libro y la que espera', () => {
    const c = cuadrarFacturas('recibida', [x(1), x(2, { factura: 'F-2', origen: 'sumied', documento: null }), x(3, { factura: '', fueraDelLibro: true })], t([f(3, { factura: 'F-3' }), f(4, { factura: 'F-4' })]), new Set(['e2']))
    expect(c.diferencias.map((d) => [d.factura, d.campo])).toEqual([['F-1', 'solo_sumied'], ['F-3', 'sin_libro'], ['F-4', 'solo_erp10']])
    expect(c.recuentos).toMatchObject({ 'recibida.esperan': 1, 'recibida.diferencias': 3 })
    // De la que está fuera del libro, su asiento sí se compara.
    expect([...c.dichas.claves]).toEqual(['2026|2|1', '2026|2|4'])
  })
  it('las recibidas no se mezclan con las emitidas', () => {
    const fila = (c: string) => facturaT({ Serie: '1', Documento: 7, Fecha: 20261201, FechaFactura: 0, CuentaCliente: c, NumeroFactura: '7', CifCliente: 'B00000000', TotalFactura: 121 })
    const p = repartirFacturas([fila('43000001'), fila('40000001'), fila('41000001'), fila('55500000')])
    expect([p.emitidas.length, p.recibidas.length, p.sinSaber.length]).toEqual([1, 2, 1])
    expect(cuadrarEmitidas([], t([f(1)])).recuentos['emitida.erp10']).toBe(0)
  })
})

describe('CN5b · la frase', () => {
  it('una cifra y su desglose, que la suma; los saldos, como consecuencia; lo que espera, aparte', () => {
    const f = fraseDelCuadre({ diferencias: 7, 'emitida.diferencias': 2, 'recibida.diferencias': 1, 'cobro.diferencias': 3, 'asiento.diferencias': 1, 'cobro.iguales': 9, 'saldo.distintos': 4, 'cobro.esperan_sin_asiento': 1305, 'recibida.en_camino': 1 }, [2026, 2025])
    expect(f).toBe('No cuadra: 7 diferencias de 2025 y 2026 (2 facturas emitidas, 1 recibida, 3 cobros y pagos y 1 asiento más). Por eso no son iguales los saldos de 4 cuentas. 1.305 esperan a pasar a ERP10, y se sabe por qué. 1 en camino, recién hecho.')
  })
  it('cuadra, y una pasada de antes conserva su frase', () => {
    expect(fraseDelCuadre({ diferencias: 0, 'emitida.iguales': 6748, 'recibida.iguales': 780, 'cobro.iguales': 8152, 'asiento.iguales': 1, 'saldo.iguales': 1345 }, [2026]))
      .toBe('Cuadra: 6.748 facturas emitidas, 780 recibidas, 8.152 cobros y pagos y 1 asiento más de 2026, iguales al céntimo en Sumied y en ERP10, y el saldo de 1.345 cuentas.')
    expect(fraseDelCuadre({ diferencias: 0, 'emitida.iguales': 2, 'emitida.diferencias': 0 })).toBe('Cuadra: 2 facturas emitidas iguales al céntimo en Sumied y en ERP10.')
  })

  it('CN6 · la frase dice cuántas facturas se han mirado solo por su asiento', () => {
    const c = cuadrar([s(1)], trozo([r(1)])).recuentos
    expect(fraseDelCuadre(c)).not.toContain('de antes del')
    expect(fraseDelCuadre({ ...c, 'factura.antes': 1934, 'factura.desde': 20261001 })).toContain(' 1.934 facturas de antes del 01/10/2026 se han comparado por su asiento: sus libros de IVA no están en Sumied.')
    expect(fraseDelCuadre({ ...c, 'factura.antes': 1, 'factura.desde': 20261001 })).toContain(' 1 factura de antes del 01/10/2026 se ha comparado por su asiento')
  })
})

describe('CN6 · las ventas del TPV y lo que no tiene ficha', () => {
  const TPV: LineaNeta[] = [['43000001', -5000], ['57000000', 5000]]
  const PARTIDO: LineaNeta[] = [['43000001', -3000], ['43000033', -2000], ['57000000', 5000]]
  it('el cobro del día, repartido por cliente en ERP10, es igual; con otro importe, o si no es del TPV, no', () => {
    const c = cuadrar([s(1, TPV, { delTpv: true })], trozo([r(1, PARTIDO)]))
    expect([c.diferencias.length, c.recuentos['cobro.iguales']]).toEqual([0, 1])
    // Las cuentas de cada cliente no quedan igual por sí solas: se ve en los saldos, y de qué asiento viene.
    expect(c.saldos.map((x) => [x.cuenta, x.por])).toEqual([['43000001', '3/1: -20,00 €'], ['43000033', '3/1: 20,00 €']])
    suma(c.recuentos)
    expect(cuadrar([s(1, TPV)], trozo([r(1, PARTIDO)])).diferencias).toHaveLength(1)
    expect(cuadrar([s(1, TPV, { delTpv: true })], trozo([r(1, [['43000001', -3000], ['43000033', -2001], ['57000000', 5001]])])).diferencias).toHaveLength(1)
    expect(cuadrar([s(1, TPV, { delTpv: true })], trozo([r(1, PARTIDO, { f: '2026-12-02' })])).diferencias).toHaveLength(1)
  })
  it('una factura sin ficha que no está en ERP10 es UNA diferencia: no se repite por su asiento', () => {
    const f: EmitidaSumied = {
      factura: 'X-1', ejercicio: null, serie: null, documento: null, fecha: '2026-12-01', fechaFactura: '2026-12-01', nif: 'B00000000', tramos: [{ base: 10000, tipo: 21, cuota: 2100 }],
      retencion: 0, total: 12100, facturaId: null, asientoId: 'e5', origen: 'sumied', emitidaEn: '2026-12-01T09:00:00Z', entroEn: null,
    }
    const lineas: LineaNeta[] = [['40000001', -12100], ['47200021', 2100], ['60000000', 10000]]
    const t = trozo([]), cr = cuadrarFacturas('recibida', [f], t)
    const ca = cuadrarAsientos(emparejarAsientos([s(5, lineas, { claves: [], entroEn: null })], t), [cr.dichas])
    expect([cr.diferencias.length, ca.diferencias.length, ca.recuentos['asiento.dichos_sumied']]).toEqual([1, 0, 1])
    suma(ca.recuentos)
  })
})
