// tests/conta/erp10/ret4.test.ts — RET4 (30/12) · Una recibida que retiene solo sobre parte de su base (la asesoría retiene; sus extras, no) sale por la conexión, no por el
// Excel. BaseRetencion es esa parte, como en autónomos (RET3), y probada en la C0009 (scripts/conta/diez/prueba-c0009-paradas.ts). Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { leerRecibida, prepararRecibidas, recibidaParaApi, salePorLaConexion, type LineaRecibida, type RecibidaLeida, type RecibidaParaErp10 } from '../../../supabase/functions/_shared/erp10Ficheros'
import { asientoDistinto, asientoEsperado, facturaRecibidaErp10, subclaseDe } from '../../../supabase/functions/_shared/erp10Escribir'
import { aRecibidas } from '../../../supabase/functions/_shared/erp10Lectura'

const R = (cuenta: string, debe: number, haber: number, o: Partial<LineaRecibida> = {}): LineaRecibida => ({ cuenta, debe, haber, tipoIva: null, baseIva: null, deducible: null, recargo: null, modeloRetencion: null, ...o })
const compra = (lineas: LineaRecibida[], o: Partial<RecibidaParaErp10> = {}): RecibidaParaErp10 => ({ entryId: 'r4', fecha: '2026-11-30', factura: { numero: '2026/1/9004', fecha: '2026-11-30' }, proveedor: { nombre: 'ASESORÍA INVENTADA', nif: 'B00000000' }, lineas, operacion: 'interior', tienePdf: false, ...o })
/** Gasto, su IVA del 21 %, lo retenido y su base. */
const con = (gasto: number, cuota: number, retenido: number, baseRetencion: number | null | undefined, cuenta = '47510015') => compra([
  R('62300000', gasto, 0), R('47200021', cuota, 0, { tipoIva: 21, baseIva: gasto, deducible: 'yes' }), R(cuenta, 0, retenido, { modeloRetencion: '111', baseRetencion }),
  R('40000004', 0, Math.round((gasto + cuota - retenido) * 100) / 100)])
const leida = (r: RecibidaParaErp10) => leerRecibida(r) as RecibidaLeida
const porque = (r: RecibidaParaErp10) => { const x = leerRecibida(r); return 'porque' in x ? x.porque : '' }
const api = (r: RecibidaParaErp10) => recibidaParaApi(leida(r), new Map())
const plan = new Map(['62300000', '47200021', '47510015', '47510001', '40000004'].map((k) => [k, k]))
const preparar = (r: RecibidaParaErp10) => prepararRecibidas([r], { plan, largo: 8, carpetaPdf: '' })

describe('RET4 · retiene solo sobre parte de la base', () => {
  it('BaseRetencion es esa parte; las bases, el IVA y el total son los de toda la factura', () => {
    // Las formas de las que estaban paradas: 200 de 280, 300 de 510, 480 de 560, 120 de 140 y 150 de 334,96.
    for (const [gasto, cuota, retenido, base, total] of [[280, 58.8, 30, 200, 308.8], [510, 107.1, 45, 300, 572.1], [560, 117.6, 72, 480, 605.6], [140, 29.4, 18, 120, 151.4], [334.96, 70.34, 22.5, 150, 382.8]]) {
      const x = api(con(gasto, cuota, retenido, base)), f = facturaRecibidaErp10(x)
      expect([salePorLaConexion(x), subclaseDe({ clase: 'recibida', api: x })]).toEqual([true, 'recibida_retencion'])
      expect('factura' in f && f.factura).toMatchObject({ TipoFactura: 1, BaseImponible1: gasto, CuotaIVA1: cuota, TipoRetencion: 1, BaseRetencion: base, PorcentajeRetencion: 15, CuotaRetencion: retenido, TotalFactura: total, TotalGastosIngresos: gasto })
    }
  })
  it('sale solo por la conexión; la que retiene sobre todo sigue como estaba, con su base o sin saberla', () => {
    expect(preparar(con(280, 58.8, 30, 200)).filas.map((f) => f.soloConexion)).toEqual([true])
    for (const b of [100, null, undefined]) {
      const s = preparar(con(100, 21, 15, b))
      expect([s.noSalen, s.filas[0].soloConexion, s.filas[0].api.retencion, leida(con(100, 21, 15, b)).retencionParcial]).toEqual([[], false, { tipo: 'PRO', cuenta: '47510015', base: 10000, pct: 15, cuota: 1500 }, undefined])
    }
  })
  it('una base que difiere en un céntimo no es una parte: sigue saliendo por el Excel, como antes', () => {
    const alquiler = compra([R('62300000', 1000.01, 0), R('47200021', 210, 0, { tipoIva: 21, baseIva: 1000.01, deducible: 'yes' }), R('47510015', 0, 190, { modeloRetencion: '115', baseRetencion: 1000 }), R('40000004', 0, 1020.01)])
    const s = preparar(alquiler)
    expect([s.noSalen, s.filas[0].soloConexion, s.filas[0].api.retencion]).toEqual([[], false, { tipo: 'ALQ', cuenta: '47510015', base: 100001, pct: 19, cuota: 19000 }])
    // Pero el 15 % de 100 no es el 5 % de 300, aunque los dos cuadren: manda la base que dice la línea.
    expect(api(con(300, 63, 15, 100)).retencion).toMatchObject({ base: 10000, pct: 15 })
  })
  it('su asiento en ERP10 tiene que ser el de Sumied: si retuviese sobre toda la base, se ve', () => {
    const x = asientoEsperado(api(con(280, 58.8, 30, 200)))
    const bien = [{ Cuenta: '62300000', Debe: 280 }, { Cuenta: '47200021', Debe: 58.8 }, { Cuenta: '47510015', Haber: 30 }, { Cuenta: '40000004', Haber: 308.8 }]
    expect([x.corrige, asientoDistinto(x.netos, bien)]).toEqual([null, []])
    expect(asientoDistinto(x.netos, [bien[0], bien[1], { Cuenta: '47510015', Haber: 42 }, { Cuenta: '40000004', Haber: 296.8 }])).toHaveLength(2)
  })
  it('sin su base no se adivina, y si la base no da lo retenido, tampoco sale', () => {
    expect(porque(con(280, 58.8, 30, null))).toBe('La retención no es un tanto por ciento entero de la base.')
    expect(porque(con(280, 58.8, 30, 210))).toBe('La retención no es un tanto por ciento entero de la base.')
    // Más base que gasto: no es una parte. Vale la de siempre, la de toda la factura, que aquí no cuadra.
    expect(porque(con(280, 58.8, 30, 300))).toBe('La retención no es un tanto por ciento entero de la base.')
  })
  it('con una retención sin medir (el 7 %) sobre parte, ni por el Excel ni por la conexión', () => {
    expect(preparar(con(280, 58.8, 14, 200)).noSalen[0].porque).toContain('Retiene solo sobre parte de su base')
  })
  it('con el IVA al gasto, en un abono o autoliquidada, no: sigue parada', () => {
    const alGasto = compra([R('62300000', 280, 0), R('62300000', 58.8, 0, { tipoIva: 21, baseIva: 280, deducible: 'no' }), R('47510015', 0, 30, { modeloRetencion: '111', baseRetencion: 200 }), R('40000004', 0, 308.8)])
    expect(preparar(alGasto).filas).toEqual([])
    const abono = compra([R('62300000', 0, 280), R('47200021', 0, 58.8, { tipoIva: 21, baseIva: 280, deducible: 'yes' }), R('47510015', 30, 0, { modeloRetencion: '111', baseRetencion: 200 }), R('40000004', 308.8, 0)])
    expect(preparar(abono).filas).toEqual([])
    const isp = compra([R('62300000', 280, 0), R('47200021', 58.8, 0, { tipoIva: 21, baseIva: 280, deducible: 'yes' }), R('47700021', 0, 58.8), R('47510015', 0, 30, { modeloRetencion: '111', baseRetencion: 200 }), R('40000004', 0, 250)], { operacion: 'isp' })
    expect(preparar(isp).filas).toEqual([])
  })
  it('lo que se manda se vuelve a mirar: ni una base mayor que la factura ni una cuota que no sea su %', () => {
    const x = api(con(280, 58.8, 30, 200))
    const di = (o: object) => { const f = facturaRecibidaErp10({ ...x, retencion: { ...x.retencion!, ...o } }); return 'porque' in f ? f.porque : '' }
    expect(di({ base: 28001 })).toContain('es mayor que la suma de las bases')
    expect(di({ base: 28000 })).toContain('no es el 15 % de su base')
  })
  it('la base llega desde lo que lee la función de la base de datos (baseRetencion); sin ella, nulo', () => {
    const linea = (o: object) => aRecibidas({ recibidas: [{ entryId: 'x', fecha: '2026-11-30', factura: { numero: '1', fecha: '2026-11-30' }, proveedor: { nombre: 'X', nif: null }, operacion: 'interior',
      lineas: [{ cuenta: '47510015', plantilla: '4751', debe: 0, haber: 30, modeloRetencion: '111', ...o }], tienePdf: false, pdf: null }] }).recibidas[0].lineas[0].baseRetencion
    expect([linea({ baseRetencion: 200 }), linea({}), linea({ baseRetencion: null })]).toEqual([200, null, null])
  })
})
