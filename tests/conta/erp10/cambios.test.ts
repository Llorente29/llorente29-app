// tests/conta/erp10/cambios.test.ts — ESP7 · Lo que se corrige o se borra en ERP10 (_shared/erp10Cambios.ts), con un ERP10 y una base simulados.
// Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { atenderCambios, buscarUno, esDeNoche, mesesDeAntes, pasadaEntera, soloMirar } from '../../../supabase/functions/_shared/erp10Cambios'
import { docsLeidos, NoSePudo, type LectorErp10, type ReservaSola, type Rpc } from '../../../supabase/functions/_shared/erp10TraerSola'
import { apunteT } from '../../../supabase/functions/_shared/erp10Traer'

const DE_DIA = Date.parse('2026-12-22T12:00:00Z'), DE_NOCHE = Date.parse('2026-12-22T20:30:00Z')
const asiento = (Serie: string, Documento: number, Fecha: number, Detalles: [string, number, number][]) =>
  ({ Serie, Documento, Fecha, TipoAsiento: 1, Descripcion: 'INVENTADO  UNO', Detalles: Detalles.map(([Cuenta, Debe, Haber]) => ({ Cuenta, Debe, Haber, Descripcion: '' })) })
const EMITIDA = asiento('1', 3400, 20261210, [['43000901', 121, 0], ['70500000', 0, 100], ['47700000', 0, 21]])
const COBRO = asiento('3', 5000, 20261211, [['57200000', 121, 0], ['43000901', 0, 121]])
const FACTURA = { Serie: '1', Documento: 3400, Fecha: 20261210, FechaFactura: 20261210, CuentaCliente: '43000901', NumeroFactura: '2026/2/99', NombreCliente: 'CLIENTE INVENTADO', CifCliente: 'B00000000',
  ClaveTipoFactura: 'F1', TipoFactura: 1, BaseImponible1: 100, PorcentajeIVA1: 21, CuotaIVA1: 21, TotalFactura: 121 }

function montar(x: { asientos?: Record<string, unknown>[]; facturas?: Record<string, unknown>[]; toca?: Partial<Record<'igualar' | 'buscar' | 'facturas', unknown[]>>; meses?: ReservaSola['meses']; ahora?: number; igualar?: string; falla?: string; inicio?: string } = {}) {
  const rutas: string[] = [], llamadas: { fn: string; args: Record<string, unknown> }[] = []
  const asientos = x.asientos ?? [EMITIDA, COBRO]
  const erp: LectorErp10 = {
    async get<T>(ruta: string) {
      const r = decodeURIComponent(ruta); rutas.push(r)
      if (r.startsWith('/api/apuntes/resumen')) return { status: 200, json: [{ Ejercicio: 2026, Mes: 10, TipoIntroduccion: 1, Numero: 5 }, { Ejercicio: 2026, Mes: 12, TipoIntroduccion: 1, Numero: 5 }] as T }
      const c = /Codigo eq '(\d+)'/.exec(r)?.[1]
      return { status: 200, json: { Datos: [{ Codigo: c, Descripcion: `CUENTA ${c}`, NIF: c === '43000901' ? 'B00000000' : '' }] } as T }
    },
    async todas<T>(ruta: string, _tam?: number, estricto?: boolean) {
      const r = decodeURIComponent(ruta); rutas.push(`${r}${estricto ? ' [estricto]' : ''}`)
      if (x.falla && r.includes(x.falla)) throw new Error('ERP10 tarda')
      if (r.startsWith('/api/facturas')) return (x.facturas ?? [FACTURA]) as T[]
      const doc = /Serie eq '(\w+)' and Documento eq (\d+)/.exec(r)
      return (doc ? asientos.filter((a) => a.Serie === doc[1] && String(a.Documento) === doc[2]) : asientos) as T[]
    },
  }
  const rpc: Rpc = async <T>(fn: string, args: Record<string, unknown>) => {
    llamadas.push({ fn, args })
    if (fn === '_conta_traer_lo_nuevo_conocidos') return { inicio: '2026-11-01', de_sumied: [], traidos: ['2026|1|3400', '2026|3|5000'] } as T
    if (fn === 'conta_erp10_cambios_pendientes') return { igualar: [], buscar: [], facturas: [], ...x.toca } as T
    if (fn === 'conta_erp10_cambio_igualar') return { estado: x.igualar ?? 'igualado' } as T
    if (fn === 'conta_erp10_cambios_comparar') return { distintos: 1 } as T
    return null as T
  }
  const reserva: ReservaSola = { company_id: 'e', account_id: 'c', inicio: x.inicio ?? '2026-11-01', meses: x.meses ?? [] }
  const ahora = () => x.ahora ?? DE_DIA
  const comun = { erp, rpc, reserva, hoy: '2026-12-22', hayTiempo: () => true, ahora }
  return { rutas, llamadas, comun, atender: () => atenderCambios({ ...comun, igualar: true }), de: (fn: string) => llamadas.filter((l) => l.fn === fn).map((l) => l.args) }
}

describe('lo leído, como lo compara la base', () => {
  it('cada línea, en céntimos y con el concepto que le pone la traída', () => {
    expect(docsLeidos([apunteT(COBRO)])).toEqual([{ clave: '2026|3|5000', fecha: '2026-12-11', numero: '3/5000',
      lineas: [{ c: '57200000', d: 12100, h: 0, t: 'INVENTADO UNO' }, { c: '43000901', d: 0, h: 12100, t: 'INVENTADO UNO' }] }])
  })
})

describe('buscar uno suelto', () => {
  it('por su año, su serie y su documento, y solo vale si ERP10 dice cuántos hay', async () => {
    const m = montar()
    expect((await buscarUno(m.comun.erp, '2026|3|5000'))?.documento).toBe(5000)
    expect(m.rutas[0]).toContain("Fecha ge 20260101 and Fecha le 20261231 and Serie eq '3' and Documento eq 5000 [estricto]")
    expect(await buscarUno(m.comun.erp, '2026|3|5001')).toBeNull()
  })
  it('si ERP10 contesta otra cosa, o dos, no se da por bueno', async () => {
    const otro: LectorErp10 = { ...montar().comun.erp, todas: async <T>() => [COBRO] as T[] }
    await expect(buscarUno(otro, '2026|3|5001')).rejects.toBeInstanceOf(NoSePudo)
    await expect(buscarUno(montar({ asientos: [COBRO, COBRO] }).comun.erp, '2026|3|5000')).rejects.toThrow('dos veces')
    await expect(buscarUno(montar().comun.erp, '2026|3|5000x')).rejects.toBeInstanceOf(NoSePudo)
  })
})

describe('lo que toca', () => {
  it('lo que faltaba en su mes: si ERP10 tampoco lo da suelto, se le dice a la base que no está', async () => {
    const m = montar({ toca: { buscar: ['2026|3|5000', '2026|3|5001'] } })
    expect(await m.atender()).toMatchObject({ buscados: 2, igualados: 0 })
    expect(m.de('conta_erp10_cambios_comparar')).toMatchObject([{ p_claves: ['2026|3|5000'], p_docs: [{ clave: '2026|3|5000' }] }, { p_claves: ['2026|3|5001'], p_docs: [] }])
  })
  it('un cambio se vuelve a leer justo antes, con su factura', async () => {
    const m = montar({ toca: { igualar: [{ clave: '2026|1|3400', tipo: 'cambiado' }] } })
    expect(await m.atender()).toMatchObject({ igualados: 1, consultados: 0 })
    expect(m.de('conta_erp10_cambios_comparar')[0].p_docs).toMatchObject([{ factura: { numero: '2026/2/99', nif: 'B00000000', fecha: '2026-12-10', base: 10000, cuota: 2100, total: 12100 } }])
    expect(m.de('conta_erp10_cambio_igualar')).toMatchObject([{ p_clave: '2026|1|3400', p_no: null, p_datos: { asientos: [{ documento: '3400' }], facturas: [{ total: 12100 }] } }])
  })
  it('lo borrado, sin nada; lo que ERP10 da a medias, con su motivo: nunca parece borrado', async () => {
    const borrado = montar({ toca: { igualar: [{ clave: '2026|3|5001', tipo: 'borrado' }] } })
    await borrado.atender()
    expect(borrado.de('conta_erp10_cambio_igualar')).toEqual([{ p_company: 'e', p_clave: '2026|3|5001', p_datos: null, p_no: null }])
    const cojo = montar({ toca: { igualar: [{ clave: '2026|1|3400', tipo: 'cambiado' }] }, facturas: [], igualar: 'consultar' })
    expect(await cojo.atender()).toMatchObject({ igualados: 0, consultados: 1 })
    expect(cojo.de('conta_erp10_cambio_igualar')).toMatchObject([{ p_datos: null, p_no: 'Lleva IVA y ERP10 no da su factura.' }])
    const noCuadra = montar({ asientos: [asiento('3', 8, 20261212, [['57200000', 10, 0], ['43000901', 0, 11]])], toca: { igualar: [{ clave: '2026|3|8', tipo: 'cambiado' }] } })
    await noCuadra.atender()
    expect(noCuadra.de('conta_erp10_cambio_igualar')).toMatchObject([{ p_datos: null, p_no: expect.stringContaining('no cuadra en ERP10') }])
  })
  it('las facturas de hoy: la que ERP10 no da también cuenta como mirada', async () => {
    const m = montar({ toca: { facturas: ['2026|1|3400'] }, facturas: [] })
    expect(await m.atender()).toMatchObject({ facturas: 1 })
    expect(m.de('conta_erp10_cambios_comparar')[0].p_docs).toMatchObject([{ clave: '2026|1|3400', factura: null }])
  })
  it('uno que falla no para a los demás, y la pasada lo dice', async () => {
    const m = montar({ toca: { buscar: ['2026|3|5000', '2026|1|3400'] }, falla: 'Documento eq 5000' })
    await expect(m.atender()).rejects.toThrow('ERP10 tarda')
    expect(m.de('conta_erp10_cambios_comparar')).toHaveLength(1)
    // Y no se repite en cada pasada.
    expect(m.de('conta_erp10_cambio_no_ha_podido')).toEqual([{ p_company: 'e', p_clave: '2026|3|5000' }])
  })
})

describe('lo de antes del día de inicio', () => {
  const leido = (mes: string, dias: number, lineas = 0) => ({ mes, lineas, leido_en: new Date(DE_NOCHE - dias * 24 * 3600_000).toISOString() })
  it('qué meses, y a qué horas', () => {
    expect(mesesDeAntes('2026-11-01', '2026-12-22')).toHaveLength(22)
    expect([mesesDeAntes('2026-11-01', '2026-12-22')[0], mesesDeAntes('2026-11-01', '2026-12-22')[21]]).toEqual(['2026-10', '2025-01'])
    expect(mesesDeAntes('2026-01-01', '2027-02-01')).toEqual([])
    expect([DE_DIA, DE_NOCHE, Date.parse('2026-12-22T23:30:00Z')].map(esDeNoche)).toEqual([false, true, false])
  })
  it('de día, nada; de noche, uno por pasada: el que no se ha leído, y luego el que hace más de siete días', async () => {
    expect((await montar().atender()).historico).toBeNull()
    const m = montar({ ahora: DE_NOCHE, inicio: '2026-11-01' })
    expect((await m.atender()).historico).toBe('2026-10')
    expect(m.de('conta_erp10_cambios_comparar')).toMatchObject([{ p_desde: '2026-10-01', p_hasta: '2026-10-31' }])
    expect(m.de('conta_erp10_traida_sola_mes_cerrar')).toEqual([{ p_company: 'e', p_mes: '2026-10-01', p_lineas: 5, p_abiertas: [] }])
    const todos = mesesDeAntes('2026-11-01', '2026-12-22')
    const con = async (f: (mes: string) => ReturnType<typeof leido>) => (await montar({ ahora: DE_NOCHE, meses: todos.map(f) , asientos: [EMITIDA] }).atender()).historico
    expect(await con((mes) => leido(mes, 1, mes === '2026-10' ? 5 : 0))).toBeNull()
    expect(await con((mes) => leido(mes, mes === '2025-03' ? 9 : 1, mes === '2026-10' ? 5 : 0))).toBe('2025-03')
    // Le han metido o quitado líneas: ese, el primero.
    expect(await con((mes) => leido(mes, mes === '2025-03' ? 9 : 1, mes === '2026-10' ? 4 : 0))).toBe('2026-10')
  })
})

describe('la pasada entera y solo mirar', () => {
  it('compara cada mes que lee, y si traer lo nuevo falla, los cambios se atienden igual', async () => {
    const bien = montar({ inicio: '2026-12-01', toca: { buscar: ['2026|3|5000'] } })
    expect(await pasadaEntera(bien.comun)).toMatchObject({ meses: 1, entrados: 0, buscados: 1 })
    expect(bien.de('conta_erp10_cambios_comparar')[0]).toMatchObject({ p_desde: '2026-12-01', p_hasta: '2026-12-31', p_docs: [{ clave: '2026|1|3400' }, { clave: '2026|3|5000' }] })
    const mal = montar({ inicio: '2026-12-01', toca: { buscar: ['2026|3|5000'] }, falla: 'Fecha ge 20261201' })
    await expect(pasadaEntera(mal.comun)).rejects.toThrow('ERP10 tarda')
    expect(mal.de('conta_erp10_cambios_comparar')).toMatchObject([{ p_claves: ['2026|3|5000'] }])
  })
  it('a mano, solo compara: ni trae ni iguala nada', async () => {
    const m = montar({ toca: { buscar: ['2026|3|5001'], igualar: [{ clave: '2026|1|3400', tipo: 'cambiado' }] } })
    expect(await soloMirar({ ...m.comun, desde: '2026-11', hasta: '2026-12' })).toEqual({ meses: [{ mes: '2026-12', distintos: 1 }, { mes: '2026-11', distintos: 1 }], faltan: [], buscados: 1 })
    expect(new Set(m.llamadas.map((l) => l.fn))).toEqual(new Set(['conta_erp10_cambios_comparar', 'conta_erp10_cambios_pendientes']))
    expect(m.de('conta_erp10_cambios_pendientes')).toEqual([{ p_company: 'e', p_igualar: false }])
    await expect(soloMirar({ ...m.comun, desde: '2026-12', hasta: '2026-11' })).rejects.toBeInstanceOf(NoSePudo)
  })
})
