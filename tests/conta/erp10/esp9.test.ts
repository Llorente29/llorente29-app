// tests/conta/erp10/esp9.test.ts — ESP9 (30/12) · Las que Sumied paraba («métela a mano en ERP10») y pasan solas por la conexión: la venta exenta, la
// venta con suplidos y la compra con todo su IVA al gasto (la intracomunitaria, en a30.test.ts). La forma, la leída en el ERP10 de QBO en las metidas a
// mano (scripts/conta/erp10/prueba-esp9-99999.ts) y probada en la C0009 (scripts/conta/diez/prueba-c0009-paradas.ts). Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { filaExpedida, leerEmitida, leerRecibida, emitidaParaApi, prepararExpedidas, prepararRecibidas, recibidaParaApi, salePorLaConexion, type EmitidaLeida, type EmitidaParaErp10, type LineaRecibida, type RecibidaLeida, type RecibidaParaErp10 } from '../../../supabase/functions/_shared/erp10Ficheros'
import { asientoDistinto, asientoEsperado, asientoEsperadoEmitida, facturaEmitidaErp10, facturaRecibidaErp10, sacarEmitida, subclaseDe, type Envio, type PuertoEscribir } from '../../../supabase/functions/_shared/erp10Escribir'

type LineaE = EmitidaParaErp10['lineas'][number]
const E = (cuenta: string, debe: number, haber: number, o: Partial<LineaE> = {}): LineaE => ({ cuenta, debe, haber, tipoIva: null, baseIva: null, conLibro: false, ...o } as LineaE)
const venta = (lineas: LineaE[], o: Partial<EmitidaParaErp10> = {}): EmitidaParaErp10 => ({
  entryId: 'v1', fecha: '2026-12-29', factura: { numero: '2026/1/9001', fecha: '2026-12-29' }, cliente: { nombre: 'CLIENTE INVENTADO, S.L.', nif: 'B00000000' },
  rectificativa: false, tipoFactura: 'F1', operacion: 'interior', recargo: 0, retencion: 0, serie: '1', tienePdf: false, lineas, ...o,
} as EmitidaParaErp10)
const EXENTA = venta([E('43000001', 244.38, 0), E('70500002', 0, 244.38, { tipoIva: 0, baseIva: 244.38 })], { operacion: 'exenta', serie: '4', factura: { numero: '2026/4/9012', fecha: '2026-12-29' } })
const SUPLIDOS = venta([E('43000001', 1401.40, 0), E('70500000', 0, 570), E('52100080', 0, 486.40), E('52100080', 0, 166.19), E('52100080', 0, 59.11), E('47700021', 0, 119.70, { tipoIva: 21, baseIva: 570 })])
const leida = (r: EmitidaParaErp10): EmitidaLeida => { const x = leerEmitida(r); if ('porque' in x) throw new Error(x.porque); return x }
const no = (r: EmitidaParaErp10) => { const x = leerEmitida(r); return 'porque' in x ? x.porque : '' }
const api = (r: EmitidaParaErp10) => emitidaParaApi(leida(r), r, new Map())
const fd = (r: EmitidaParaErp10) => { const x = facturaEmitidaErp10(api(r), { hoy: '2026-12-30' }); if ('porque' in x) throw new Error(x.porque); return x.factura }

describe('ESP9 · una venta exenta', () => {
  it('sale con su base al 0 %, TipoFactura 1 y el total igual a la base, en su serie', () => {
    expect(fd(EXENTA)).toMatchObject({ Serie: '4', TipoAsiento: 1, TipoFactura: 1, NumeroFactura: '2026/4/9012', BaseImponible1: 244.38, PorcentajeIVA1: 0, CuotaIVA1: 0, TotalFactura: 244.38, TotalGastosIngresos: 244.38 })
    expect((fd(EXENTA).Apuntes as { Cuenta: string; Importe: number }[]).map((a) => [a.Cuenta, a.Importe])).toEqual([['70500002', 244.38]])
  })
  it('con IVA en otra línea, con retención, con suplidos o si es una rectificativa: no, y dice por qué', () => {
    expect(no(venta([E('43000001', 221, 0), E('70500002', 0, 200, { tipoIva: 0, baseIva: 100 }), E('47700021', 0, 21, { tipoIva: 21, baseIva: 100 })], { operacion: 'exenta' }))).toContain('ventas exentas y ventas con IVA')
    expect(no(venta([E('43000001', 85, 0), E('47300000', 15, 0), E('70500002', 0, 100)], { operacion: 'exenta', retencion: 15, retencionBase: 100, retencionPct: 15 } as Partial<EmitidaParaErp10>))).toContain('etención')
    expect(no(venta([E('43000001', 150, 0), E('70500002', 0, 100), E('55500001', 0, 50)], { operacion: 'exenta' }))).toContain('lleva suplidos')
    expect(no(venta([E('43000001', 0, 100), E('70500002', 100, 0)], { operacion: 'exenta', rectificativa: true, rectifica: { numero: '2026/4/9001', fecha: '2026-12-01' } } as Partial<EmitidaParaErp10>))).toContain('una rectificativa')
  })
  it('sin IVA y sin ser exenta, o una entrega a la UE: como siempre, no', () => {
    expect(no(venta([E('43000001', 100, 0), E('70500000', 0, 100)]))).toContain('No lleva IVA')
    expect(no(venta(EXENTA.lineas, { operacion: 'intra' }))).toContain('otro país de la UE')
  })
})

describe('ESP9 · una venta con suplidos', () => {
  it('el suplido va en Apuntes con el ingreso, sin base de IVA; el total lo suma y TotalGastosIngresos es el total menos la cuota', () => {
    const f = fd(SUPLIDOS)
    expect(f).toMatchObject({ TipoFactura: 1, BaseImponible1: 570, PorcentajeIVA1: 21, CuotaIVA1: 119.7, TotalFactura: 1401.4, TotalGastosIngresos: 1281.7 })
    expect((f.Apuntes as { Cuenta: string; Importe: number }[]).map((a) => [a.Cuenta, a.Importe])).toEqual([['52100080', 711.7], ['70500000', 570]])
  })
  it('su asiento en ERP10 tiene que ser el de Sumied, línea a línea', () => {
    const x = asientoEsperadoEmitida(api(SUPLIDOS))
    const bien = [{ Cuenta: '43000001', Debe: 1401.4 }, { Cuenta: '70500000', Haber: 570 }, { Cuenta: '52100080', Haber: 711.7 }, { Cuenta: '47700021', Haber: 119.7 }]
    expect([x.corrige, asientoDistinto(x.netos, bien)]).toEqual([null, []])
    expect(asientoDistinto(x.netos, bien.map((l) => (l.Cuenta === '52100080' ? { ...l, Cuenta: '70500000' } : l)))).toHaveLength(2)
    expect(asientoDistinto(asientoEsperadoEmitida(api(EXENTA)).netos, [{ Cuenta: '43000001', Debe: 244.38 }, { Cuenta: '70500002', Haber: 244.38 }])).toEqual([])
  })
  it('un suplido al debe, o una cuenta que no es ni ingreso ni suplido: no', () => {
    expect(no(venta([E('43000001', 111, 0), E('55500001', 10, 0), E('70500000', 0, 100), E('47700021', 0, 21, { tipoIva: 21, baseIva: 100 })]))).toContain('al debe')
    expect(no(venta([E('43000001', 131, 0), E('41000001', 0, 10), E('70500000', 0, 100), E('47700021', 0, 21, { tipoIva: 21, baseIva: 100 })]))).toContain('no es de ingreso, IVA, cliente ni retención')
  })
  it('ninguna de las dos va al Excel, y las normales no cambian: ni marca ni columnas de más en su fila', () => {
    const normal = venta([E('43000001', 121, 0), E('70500000', 0, 100), E('47700021', 0, 21, { tipoIva: 21, baseIva: 100 })], { entryId: 'v3' })
    const plan = new Map(['43000001', '70500000', '70500002', '52100080', '47700021'].map((k) => [k, k]))
    const sal = prepararExpedidas([EXENTA, { ...SUPLIDOS, entryId: 'v2' }, normal], { plan, largo: 8, carpetaPdf: '' })
    expect([sal.noSalen, sal.filas.map((f) => f.soloConexion)]).toEqual([[], [true, true, false]])
    const r = [EXENTA, { ...SUPLIDOS, entryId: 'v2' }, normal].map((x) => leida(x))
    expect(r.map((x) => [!!x.exenta, !!x.suplidos])).toEqual([[true, false], [false, true], [false, false]])
    expect(filaExpedida(r[1], new Map(), '').slice(-2)).toEqual(['52100080', 711.7])
  })
})

describe('ESP9 · al entrar una venta exenta o con suplidos, se lee el asiento que ha hecho ERP10', () => {
  const puerto = (detalles: { Cuenta: string; Debe: number; Haber: number }[] | null) => {
    const envio: Record<string, unknown> = { id: 'e', entry_id: 'v1', estado: 'enviando', enlazada: false, pdf: null, motivo: null, intentos: 1, lote_id: null }
    const altas: Record<string, unknown>[] = [], corregidos: unknown[] = []
    const p: PuertoEscribir = {
      hoy: '2026-12-30', tomar: async () => ({ tomado: true, envio: envio as unknown as Envio }), poner: async (_i, c) => { Object.assign(envio, c) }, pdf: async () => new Uint8Array(),
      erp10: {
        tieneSubcuenta: async () => true, crearSubcuenta: async () => {}, facturasDelMes: async () => [], subirDocumento: async () => ({ status: 200, motivo: null }),
        altaFactura: async (f: Record<string, unknown>) => { altas.push(f); return { ...f, Documento: 7 } },
        asientoSuelto: async () => (detalles ? { Fecha: 20261229, Descripcion: 'x', Detalles: detalles } : null), corregirAsiento: async (a: unknown) => { corregidos.push(a) },
      },
    } as unknown as PuertoEscribir
    return { p, envio, altas, corregidos }
  }
  const BIEN = [{ Cuenta: '43000001', Debe: 1401.4, Haber: 0 }, { Cuenta: '70500000', Debe: 0, Haber: 570 }, { Cuenta: '52100080', Debe: 0, Haber: 711.7 }, { Cuenta: '47700021', Debe: 0, Haber: 119.7 }]
  it('igual: queda visto', async () => {
    const m = puerto(BIEN)
    expect(await sacarEmitida(api(SUPLIDOS), [], null, m.p)).toMatchObject({ estado: 'en_erp10', documento: 7 })
    expect([m.altas.length, typeof m.envio.asiento_visto_en, m.envio.por_mirar]).toEqual([1, 'string', undefined])
  })
  it('distinto: queda dicho y no se corrige solo', async () => {
    const m = puerto([{ Cuenta: '43000001', Debe: 689.7, Haber: 0 }, BIEN[1], BIEN[3]])
    expect((await sacarEmitida(api(SUPLIDOS), [], null, m.p)).porque).toContain('ERP10 no ha hecho bien el asiento')
    expect([String(m.envio.por_mirar).includes('la 52100080 lleva nada'), m.corregidos.length]).toEqual([true, 0])
  })
})

describe('ESP9 · una compra con todo su IVA al gasto (no se deduce)', () => {
  const R = (cuenta: string, debe: number, haber: number, o: Partial<LineaRecibida> = {}): LineaRecibida => ({ cuenta, debe, haber, tipoIva: null, baseIva: null, deducible: null, recargo: null, modeloRetencion: null, ...o })
  const compra = (lineas: LineaRecibida[]): RecibidaParaErp10 => ({ entryId: 'c1', fecha: '2026-12-17', factura: { numero: 'INV-0008', fecha: '2026-12-17' }, proveedor: { nombre: 'PROVEEDOR INVENTADO', nif: 'B00000000' }, lineas, operacion: 'interior', tienePdf: false })
  const x = (lineas: LineaRecibida[]) => leerRecibida(compra(lineas))
  const SIN = [R('62900002', 126.27, 0), R('62900002', 26.52, 0, { tipoIva: 21, baseIva: 126.27, deducible: 'no' }), R('41000001', 0, 152.79)]
  it('una sola base al 0 % por el total, y el mismo asiento que en Sumied; solo por la conexión', () => {
    const l = x(SIN) as RecibidaLeida, a = recibidaParaApi(l, new Map())
    expect([l.ivaAlGasto, salePorLaConexion(a), subclaseDe({ clase: 'recibida', api: a })]).toEqual([true, true, null])
    const f = facturaRecibidaErp10(a)
    expect('factura' in f && f.factura).toMatchObject({ TipoFactura: 1, BaseImponible1: 152.79, PorcentajeIVA1: 0, CuotaIVA1: 0, TotalFactura: 152.79, TotalGastosIngresos: 152.79 })
    expect([...asientoEsperado(a).netos].filter(([, n]) => n)).toEqual([['62900002', 15279], ['41000001', -15279]])
  })
  it('si una parte sí se deduce, o es de prorrata: no', () => {
    expect(x([...SIN.slice(0, 2), R('47200021', 21, 0, { tipoIva: 21, baseIva: 100, deducible: 'yes' }), R('62900002', 100, 0), R('41000001', 0, 273.79)])).toMatchObject({ porque: expect.stringContaining('IVA no deducible') })
    expect(x([SIN[0], { ...SIN[1], deducible: 'prorrata' }, SIN[2]])).toMatchObject({ porque: expect.stringContaining('IVA no deducible') })
  })
})

describe('EMC14 · una compra con suplidos (la factura del despacho con el Registro Mercantil)', () => {
  const R = (cuenta: string, debe: number, haber: number, o: Partial<LineaRecibida> = {}): LineaRecibida => ({ cuenta, debe, haber, tipoIva: null, baseIva: null, deducible: null, recargo: null, modeloRetencion: null, ...o })
  const compra = (lineas: LineaRecibida[], o: Partial<RecibidaParaErp10> = {}): RecibidaParaErp10 => ({ entryId: 'c2', fecha: '2026-12-17', factura: { numero: '2026/1/9002', fecha: '2026-12-17' }, proveedor: { nombre: 'GESTORÍA INVENTADA', nif: 'B00000000' }, lineas, operacion: 'interior', tienePdf: false, ...o } as RecibidaParaErp10)
  const LINEAS = [R('62900002', 100, 0), R('47200021', 21, 0, { tipoIva: 21, baseIva: 100, deducible: 'yes' }), R('55500001', 34.26, 0), R('40000036', 0, 155.26)]
  const porque = (r: RecibidaParaErp10) => { const x = leerRecibida(r); return 'porque' in x ? x.porque : '' }
  const a = () => recibidaParaApi(leerRecibida(compra(LINEAS)) as RecibidaLeida, new Map())
  it('el suplido va en Apuntes con el gasto, sin base de IVA; el total lo suma y TotalGastosIngresos es el total menos la cuota', () => {
    const f = facturaRecibidaErp10(a())
    expect('factura' in f && f.factura).toMatchObject({ TipoAsiento: 2, TipoFactura: 1, BaseImponible1: 100, PorcentajeIVA1: 21, CuotaIVA1: 21, TotalFactura: 155.26, TotalGastosIngresos: 134.26 })
    expect('factura' in f && (f.factura.Apuntes as { Cuenta: string; Importe: number }[]).map((l) => [l.Cuenta, l.Importe])).toEqual([['55500001', 34.26], ['62900002', 100]])
  })
  it('su asiento en ERP10 tiene que ser el de Sumied, línea a línea', () => {
    const bien = [{ Cuenta: '62900002', Debe: 100 }, { Cuenta: '47200021', Debe: 21 }, { Cuenta: '55500001', Debe: 34.26 }, { Cuenta: '40000036', Haber: 155.26 }]
    const x = asientoEsperado(a())
    expect([x.corrige, asientoDistinto(x.netos, bien), asientoDistinto(x.netos, bien.filter((l) => l.Cuenta !== '55500001')).length]).toEqual([null, [], 1])
  })
  it('solo por la conexión, con el suplido en su huella; una normal no cambia', () => {
    const plan = new Map(['62900002', '47200021', '55500001', '40000036'].map((k) => [k, k]))
    const normal = compra([LINEAS[0], LINEAS[1], R('40000036', 0, 121)], { entryId: 'c3' })
    const sal = prepararRecibidas([compra(LINEAS), normal], { plan, largo: 8, carpetaPdf: '' })
    expect([sal.noSalen, sal.filas.map((f) => f.soloConexion), sal.filas[0].fila.slice(-2), sal.filas[0].usa.includes('55500001'), sal.filas[1].api.suplidos]).toEqual([[], [true, false], ['55500001', 34.26], true, undefined])
    expect(sal.filas[0].fila.length - sal.filas[1].fila.length).toBe(2)
  })
  it('al haber, con retención, en un abono, sin deducir su IVA o de fuera: no, y dice por qué; y si no suma, tampoco', () => {
    expect(porque(compra([LINEAS[0], LINEAS[1], R('55500001', 0, 10), R('40000036', 0, 111)]))).toContain('al haber')
    expect(porque(compra([...LINEAS.slice(0, 3), R('47510015', 0, 15, { modeloRetencion: '111' }), R('40000036', 0, 140.26)]))).toContain('lleva retención')
    expect(porque(compra([R('62900002', 0, 100), R('47200021', 0, 21, { tipoIva: 21, baseIva: 100, deducible: 'yes' }), R('55500001', 34.26, 0), R('40000036', 86.74, 0)]))).toContain('un abono')
    expect(porque(compra([LINEAS[0], R('62900002', 21, 0, { tipoIva: 21, baseIva: 100, deducible: 'no' }), LINEAS[2], LINEAS[3]]))).toContain('su IVA va al gasto')
    expect(porque(compra([R('62900002', 100, 0), R('47200021', 21, 0, { tipoIva: 21, baseIva: 100, deducible: 'yes' }), R('47700021', 0, 21), R('55500001', 10, 0), R('40000036', 0, 110)], { operacion: 'isp' }))).toContain('no es de España')
    expect(prepararRecibidas([compra([...LINEAS.slice(0, 3), R('40000036', 0, 150)])], { plan: new Map(), largo: 8, carpetaPdf: '' }).noSalen[0].porque).toContain('más los suplidos')
  })
})
