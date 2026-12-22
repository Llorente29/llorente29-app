// tests/conta/erp10/traerSola.test.ts — ESP6 · Una pasada de «lo que se mete en ERP10 entra solo en Sumied» (_shared/erp10TraerSola.ts), con un ERP10 y
// una base simulados. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { CADA_CUANTO_MS, CON_APARTADOS_MS, mesesPorLeer, mesesQueSeMiran, NoSePudo, traerSola, type LectorErp10, type ReservaSola, type Rpc } from '../../../supabase/functions/_shared/erp10TraerSola'

const AHORA = Date.parse('2026-12-22T18:00:00Z')
const asiento = (Serie: string, Documento: number, Fecha: number, Detalles: [string, number, number][]) =>
  ({ Serie, Documento, Fecha, TipoAsiento: 1, Descripcion: 'INVENTADO', Detalles: Detalles.map(([Cuenta, Debe, Haber]) => ({ Cuenta, Debe, Haber, Descripcion: 'x' })) })
const EMITIDA = asiento('1', 3400, 20261210, [['43000901', 121, 0], ['70500000', 0, 100], ['47700000', 0, 21]])
const COBRO = asiento('3', 5000, 20261211, [['57200000', 121, 0], ['43000901', 0, 121]])
const DE_SUMIED = asiento('1', 3399, 20261210, [['43000901', 10, 0], ['70500000', 0, 10]])
const FACTURA = { Serie: '1', Documento: 3400, Fecha: 20261210, FechaFactura: 20261210, CuentaCliente: '43000901', NumeroFactura: '2026/2/99', NombreCliente: 'CLIENTE INVENTADO', CifCliente: 'B00000000',
  ClaveTipoFactura: 'F1', TipoFactura: 1, BaseImponible1: 100, PorcentajeIVA1: 21, CuotaIVA1: 21, TotalFactura: 121 }

function montar(x: { asientos?: Record<string, unknown>[]; facturas?: Record<string, unknown>[]; lineas?: number; sinOrden?: boolean; listos?: (claves: string[]) => string[]; meter?: (clave: string) => string; meses?: ReservaSola['meses']; inicio?: string; lineasDe?: Record<number, number>; falla?: string } = {}) {
  const rutas: string[] = [], llamadas: { fn: string; args: Record<string, unknown> }[] = []
  const asientos = x.asientos ?? [EMITIDA, COBRO, DE_SUMIED]
  const erp: LectorErp10 = {
    async get<T>(ruta: string) {
      rutas.push(decodeURIComponent(ruta))
      if (ruta.startsWith('/api/apuntes/resumen')) return { status: 200, json: Object.entries(x.lineasDe ?? { 12: x.lineas ?? 7 }).map(([Mes, Numero]) => ({ Ejercicio: 2026, Mes: Number(Mes), TipoIntroduccion: 1, Numero })) as T }
      const c = /Codigo eq '(\d+)'/.exec(decodeURIComponent(ruta))?.[1]
      return { status: 200, json: { Datos: [{ Codigo: c, Descripcion: `CUENTA ${c}`, NIF: c === '43000901' ? 'B00000000' : '' }] } as T }
    },
    async todas<T>(ruta: string) {
      const r = decodeURIComponent(ruta); rutas.push(r)
      if (x.falla && r.includes(x.falla)) throw new Error('ERP10 tarda')
      if (x.sinOrden && r.includes('/api/apuntes') && r.includes('$orderby')) throw Object.assign(new Error('400'), { status: 400 })
      return (r.startsWith('/api/facturas') ? x.facturas ?? [FACTURA] : asientos) as T[]
    },
  }
  const rpc: Rpc = async <T>(fn: string, args: Record<string, unknown>) => {
    llamadas.push({ fn, args })
    if (fn === '_conta_traer_lo_nuevo_conocidos') return { inicio: '2026-11-01', de_sumied: ['2026|1|3399'], traidos: ['2026|9|1'] } as T
    if (fn === 'conta_erp10_traida_sola_vistos') { const c = (args.p_docs as { clave: string; motivo?: string }[]).filter((d) => !d.motivo).map((d) => d.clave); return (x.listos ?? ((y) => y))(c) as T }
    if (fn === 'conta_erp10_traida_sola_meter') return { estado: x.meter?.(String(args.p_clave)) ?? 'entrado' } as T
    return null as T
  }
  const reserva: ReservaSola = { company_id: 'e', account_id: 'c', inicio: x.inicio ?? '2026-12-01', meses: x.meses ?? [] }
  const pasar = (hayTiempo: (p: 'mes' | 'documento') => boolean = () => true) => traerSola({ erp, rpc, reserva, hoy: '2026-12-22', hayTiempo, ahora: () => AHORA })
  return { rutas, llamadas, pasar, de: (fn: string) => llamadas.filter((l) => l.fn === fn).map((l) => l.args) }
}

describe('qué meses se leen', () => {
  it('del día de inicio al 31/12 de este año, también con lo de más adelante', () => {
    expect(mesesQueSeMiran('2026-11-01', '2026-12-22')).toEqual(['2026-11', '2026-12'])
    expect(mesesQueSeMiran('2026-11-01', '2027-01-02')).toHaveLength(14)
  })
  it('los que han cambiado, el último primero; luego, los que hace un día que no se leen; los demás, no', () => {
    const leidos = [{ mes: '2026-09', lineas: 5, leido_en: new Date(AHORA - CADA_CUANTO_MS - 1).toISOString() }, { mes: '2026-10', lineas: 5, leido_en: new Date(AHORA).toISOString() },
      { mes: '2026-11', lineas: null, leido_en: new Date(AHORA).toISOString() }]
    // Con algo apartado, a las tres horas.
    const con = (apartados: boolean) => mesesPorLeer(['2026-10'], new Map([['2026-10', 5]]), [{ mes: '2026-10', lineas: 5, leido_en: new Date(AHORA - CON_APARTADOS_MS - 1).toISOString(), apartados }], AHORA)
    expect([con(false), con(true)]).toEqual([[], ['2026-10']])
    // Este mes y el anterior, también: es donde se corrige.
    const m = (mes: string) => mesesPorLeer([mes], new Map([[mes, 5]]), [{ mes, lineas: 5, leido_en: new Date(AHORA - CON_APARTADOS_MS - 1).toISOString() }], AHORA)
    expect([m('2026-12'), m('2026-11'), m('2026-10')]).toEqual([['2026-12'], ['2026-11'], []])
    expect(mesesPorLeer(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'], new Map([['2026-09', 5], ['2026-10', 5], ['2026-11', 3], ['2026-12', 8]]), leidos, AHORA)).toEqual(['2026-12', '2026-11', '2026-09'])
  })
})

describe('una pasada', () => {
  it('si ERP10 no ha cambiado, solo pregunta su resumen', async () => {
    const m = montar({ meses: [{ mes: '2026-12', lineas: 7, leido_en: new Date(AHORA).toISOString() }] })
    expect(await m.pasar()).toEqual({ meses: 0, faltan: 0, entrados: 0, retenidos: 0, esperan: 0 })
    expect(m.rutas).toHaveLength(1)
    expect(m.llamadas).toHaveLength(0)
  })
  it('lo que no conoce lo apunta; lo que ya puede entrar, de uno en uno, con su factura y sus cuentas; y cierra el mes', async () => {
    const m = montar()
    expect(await m.pasar()).toMatchObject({ meses: 1, entrados: 2, retenidos: 0, esperan: 0 })
    expect((m.de('conta_erp10_traida_sola_vistos')[0].p_docs as { clave: string }[]).map((d) => d.clave)).toEqual(['2026|1|3400', '2026|3|5000'])
    const [emi, cob] = m.de('conta_erp10_traida_sola_meter')
    const datos = emi.p_datos as { asientos: unknown[]; facturas: { libro: string; numero: string; total: number }[]; terceros: { codigo: string; nif: string }[] }
    expect(datos.asientos).toHaveLength(1)
    expect(datos.facturas).toMatchObject([{ libro: 'expedidas', numero: '2026/2/99', total: 12100 }])
    expect(datos.terceros).toMatchObject([{ codigo: '43000901', nif: 'B00000000' }])
    expect(emi.p_fila).toMatchObject({ que: 'emitida', factura: '2026/2/99', importe: 12100 })
    expect(emi.p_vistos).toEqual(['2026|1|3400', '2026|3|5000', '2026|1|3399'])
    expect((cob.p_datos as { facturas: unknown[] }).facturas).toEqual([])
    expect(m.de('conta_erp10_traida_sola_mes_cerrar')).toEqual([{ p_company: 'e', p_mes: '2026-12-01', p_lineas: 7, p_abiertas: ['2026|1|3400', '2026|3|5000'] }])
    // Lo de Sumied, después de leer ERP10; y los asientos, en orden y por páginas.
    expect(m.rutas[1]).toContain('$orderby=Serie,Documento')
  })
  it('la primera vez que se ve algo, espera: no se le pide nada más a ERP10', async () => {
    const m = montar({ listos: () => [] })
    expect(await m.pasar()).toMatchObject({ entrados: 0, esperan: 2 })
    expect(m.de('conta_erp10_traida_sola_meter')).toEqual([])
    expect(m.rutas).toHaveLength(2)
  })
  it('una factura sin su factura en ERP10 se aparta: el asiento no entra cojo', async () => {
    const m = montar({ asientos: [EMITIDA], facturas: [] })
    expect(await m.pasar()).toMatchObject({ entrados: 0, retenidos: 1 })
    expect(m.de('conta_erp10_traida_sola_vistos')[1].p_docs).toMatchObject([{ clave: '2026|1|3400', motivo: 'Lleva IVA y ERP10 no da su factura.' }])
    // La liquidación del IVA lleva IVA y no es una factura.
    const liq = montar({ asientos: [asiento('9', 7, 20261231, [['47700000', 21, 0], ['47200000', 0, 1], ['47500000', 0, 20]])], facturas: [] })
    expect(await liq.pasar()).toMatchObject({ entrados: 1, retenidos: 0 })
  })
  it('una factura sin su cliente en ERP10 se aparta: no se sabe de quién es', async () => {
    const m = montar({ asientos: [EMITIDA], facturas: [{ ...FACTURA, CuentaCliente: '' }] })
    expect(await m.pasar()).toMatchObject({ entrados: 0, retenidos: 1 })
    expect(m.de('conta_erp10_traida_sola_vistos')[1].p_docs).toMatchObject([{ motivo: expect.stringContaining('no dice de quién es') }])
    expect(m.de('conta_erp10_traida_sola_meter')).toEqual([])
  })
  it('uno que no cuadra en ERP10 se apunta con su porqué y su importe', async () => {
    const m = montar({ asientos: [asiento('3', 8, 20261212, [['57200000', 10, 0], ['43000901', 0, 11]])] })
    expect(await m.pasar()).toMatchObject({ entrados: 0, retenidos: 1, esperan: 0 })
    expect(m.de('conta_erp10_traida_sola_vistos')[0].p_docs).toMatchObject([{ clave: '2026|3|8', importe: 1100, motivo: expect.stringContaining('no cuadra en ERP10') }])
  })
  it('si ERP10 no sabe ordenar los asientos, los lee sin orden; si da uno dos veces, no se fía', async () => {
    expect(await montar({ sinOrden: true }).pasar()).toMatchObject({ entrados: 2 })
    await expect(montar({ asientos: [COBRO, COBRO] }).pasar()).rejects.toBeInstanceOf(NoSePudo)
    await expect(montar({ asientos: [] }).pasar()).rejects.toThrow('0 asientos')
  })
  it('un mes que se ha quedado vacío en ERP10 se da por leído', async () => {
    const m = montar({ asientos: [], lineas: 0, meses: [{ mes: '2026-12', lineas: 7, leido_en: new Date(AHORA).toISOString() }] })
    expect(await m.pasar()).toMatchObject({ meses: 1 })
    expect(m.de('conta_erp10_traida_sola_mes_cerrar')).toMatchObject([{ p_lineas: 0, p_abiertas: [] }])
  })
  it('un mes que falla no deja sin leer a los demás, y la pasada lo dice', async () => {
    const m = montar({ inicio: '2026-11-01', lineasDe: { 11: 3, 12: 7 }, falla: 'Fecha ge 20261201' })
    await expect(m.pasar()).rejects.toThrow('ERP10 tarda')
    expect(m.de('conta_erp10_traida_sola_mes_cerrar')).toMatchObject([{ p_mes: '2026-11-01' }])
  })
  it('uno que falla no para a los demás: el mes se cierra y la pasada lo dice', async () => {
    const m = montar({ meter: (c) => { if (c === '2026|1|3400') throw new NoSePudo('la base se cayó'); return 'entrado' } })
    await expect(m.pasar()).rejects.toThrow('la base se cayó')
    expect(m.de('conta_erp10_traida_sola_meter')).toHaveLength(2)
    expect(m.de('conta_erp10_traida_sola_mes_cerrar')).toHaveLength(1)
  })
  it('sin tiempo, no empieza otro mes', async () => {
    const m = montar()
    expect(await m.pasar((p) => p !== 'mes')).toMatchObject({ meses: 0, faltan: 1 })
    expect(m.rutas).toHaveLength(1)
  })
})
