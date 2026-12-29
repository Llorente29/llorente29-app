// tests/conta/erp10/altaSociedad.test.ts — SOC2 · Una pasada del alta de una sociedad (_shared/erp10AltaSociedad.ts), con un ERP10 y una base
// simulados. La base de verdad se prueba en supabase/staging/sql/20261224_tfiyy6_soc2_*. Datos inventados (T11).

import { describe, expect, it, vi } from 'vitest'
import { falloDe, LIMITE_MS, pasadaAlta, type Contexto, type TurnoSociedad } from '../../../supabase/functions/_shared/erp10AltaSociedad'
import { FalloAlTraer } from '../../../supabase/functions/_shared/erp10Traer'
import { ErrorErp10, FrenoErp10 } from '../../../supabase/functions/_shared/erp10Cliente'

type Fila = Record<string, unknown>
const compra = (Documento: number, Fecha: number) => ({ Serie: '2', Documento, Fecha, TipoAsiento: 1, Descripcion: 'INVENTADO',
  Detalles: [{ Cuenta: '62900000', Debe: 100, Haber: 0 }, { Cuenta: '47200000', Debe: 21, Haber: 0 }, { Cuenta: '40000001', Debe: 0, Haber: 121 }] })
const factura = (Documento: number, Fecha: number) => ({ Serie: '2', Documento, Fecha, CuentaCliente: '40000001', NumeroFactura: `X-${Documento}`, BaseImponible1: 100, PorcentajeIVA1: 21, CuotaIVA1: 21, TotalFactura: 121 })
const FECHAS: [number, number][] = [[1, 20250310], [1, 20260115], [2, 20261020], [3, 20261120]]

/** ERP10 y Sumied de mentira. `o.rpc` contesta en lugar de la base; null, lo de siempre. */
function montar(o: { llevo?: () => number; rpc?: (que: string, args: Fila, n: number) => unknown; erp?: () => never; it?: Partial<TurnoSociedad>; yaEstan?: Fila[]; okEn?: string } = {}) {
  const llamadas: { que: string; args: Fila }[] = [], rutas: string[] = []
  const paginas: { que: string; mes: string | null; pagina: number; filas: unknown[] }[] = []
  const cargas = new Map<string, string>()
  let pedido = false, reloj = 0
  const asientos = FECHAS.map(([d, f]) => compra(d, f)), facturas = FECHAS.map(([d, f]) => factura(d, f))
  const base: Record<string, (a: Fila) => unknown> = {
    empezar: () => null, comprobar: () => ({ ok: true }), empresa: () => ({ company_id: 'empresa' }),
    pagina_guardar: (a) => { paginas.push(a.p_pagina as typeof paginas[number]); return null },
    'traer:cargar': (a) => { const y = String((a.p_args as Fila).ejercicio); cargas.set(`carga-${y}`, 'cargando'); return { carga: `carga-${y}`, acabado: false } },
    'traer:seguir': (a) => { cargas.set(String((a.p_args as Fila).carga), 'en_prueba'); pedido = false; return { acabado: true } },
    'traer:avance': () => ({ estado: pedido ? 'hecho' : 'nada' }),
    'traer:comparar': () => ({ comparado: true, diferencias: [] }),
    'traer:dar_por_bueno': () => { pedido = true; return { estado: 'en_cola' } },
    'traer:lo_nuevo': (a) => ({ asientos: ((a.p_args as { datos: { asientos: unknown[] } }).datos).asientos.length }),
    activar: () => ({ hecho: true, texto: '' }), apuntar: () => ({ estado: 'pendiente' }),
  }
  const srv = {
    async rpc(fn: string, args: Fila) {
      const que = fn.replace('conta_alta_sociedad_', '') + (args.p_que ? `:${args.p_que}` : '')
      llamadas.push({ que, args })
      const x = o.rpc?.(que, args, llamadas.filter((l) => l.que === que).length)
      if (x instanceof Promise) return x
      if (x && typeof x === 'object' && 'error' in x) return x as never
      return { data: x ?? base[que](args), error: null }
    },
    from(tabla: string) {
      let que = '', id = '', desde = 0
      const datos = () => tabla === 'conta_alta_sociedad_pagina' ? paginas.filter((p) => p.que === que).slice(desde, desde + 20)
        : tabla === 'journal_entry' ? o.yaEstan ?? [] : [{ counts: {}, mirar: [] }]
      const q: Fila = {
        select: () => q, gte: () => q, not: () => q, order: () => q, range: (a: number) => { desde = a; return q },
        eq: (k: string, v: string) => { if (k === 'que') que = v; if (k === 'id') id = v; return q },
        maybeSingle: async () => ({ data: cargas.has(id) ? { id, status: cargas.get(id) } : null, error: null }),
        single: async () => ({ data: { ok_en: o.okEn ?? '2026-12-24T00:00:00Z' }, error: null }),
        then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: datos(), error: null }).then(ok),
      }
      return q
    },
  }
  const erp = { async get<T>(ruta: string) {
    const r = decodeURIComponent(ruta); rutas.push(r)
    if (r.startsWith('/api/parametros')) return { status: 200, json: [{ CIF: 'B00000000', NombreFiscal: 'INVENTADA', DigitosPlanContable: 8 }] as T }
    if (r.startsWith('/api/apuntes/resumen')) {
      const a = new URL(ruta, 'http://x').searchParams.get('fechaInicio')!.slice(0, 4)
      return { status: 200, json: FECHAS.filter(([, f]) => String(f).startsWith(a)).map(([, f]) => ({ Ejercicio: Number(a), Mes: Math.floor(f / 100) % 100, TipoIntroduccion: 1, Numero: 3 })) as T }
    }
    const f = /Fecha ge (\d+) and Fecha le (\d+)/.exec(r)
    const todas: Fila[] = r.startsWith('/api/subcuentas') ? ['40000001', '47200000', '62900000'].map((Codigo) => ({ Codigo, Descripcion: 'INVENTADA' })) : r.startsWith('/api/facturas') ? facturas : asientos
    const d = todas.filter((x) => !f || (Number(x.Fecha) >= Number(f[1]) && Number(x.Fecha) <= Number(f[2])))
    return { status: 200, json: { Datos: d, ResultadosTotales: d.length } as T }
  } }
  const turno = (x: Partial<TurnoSociedad> = {}): TurnoSociedad => ({ item_id: 'i', turno: 't', codigo: '99301', paso: 'leer', inicio: '2026-10-01', ejercicios: ['2025', '2026'], cursor: null, resumen: null, company_id: null, cargas: {}, intentos: 0, ...o.it, ...x })
  const ctx: Contexto = { srv, erp: async () => (o.erp ? o.erp() : erp), llevo: o.llevo ?? (() => reloj), espera: async (ms) => { reloj += ms } }
  const que = () => llamadas.map((l) => l.que)
  return { ctx, turno, llamadas, que, rutas, cargas, fallo: () => llamadas.find((l) => l.que === 'apuntar')?.args.p_fallo, poner: (y: string, estado: string) => cargas.set(`carga-${y}`, estado), pasa: (x?: Partial<TurnoSociedad>) => pasadaAlta(ctx, turno(x)) }
}
const error = (code: string, hint = '', message = 'no') => ({ data: null, error: { code, hint, message } })

describe('una sociedad, de punta a punta', () => {
  it('lee, comprueba, crea la empresa, mete los dos ejercicios y lo de después, y la activa', async () => {
    const m = montar()
    expect(await m.pasa()).toEqual({ estado: 'dentro', paso: 'hecho', causa: null })
    const uno = ['traer:cargar', 'traer:seguir', 'traer:avance', 'traer:comparar', 'traer:dar_por_bueno', 'traer:avance']
    expect(m.que().filter((q) => q !== 'pagina_guardar')).toEqual(['empezar', 'comprobar', 'empresa', ...uno, ...uno, 'traer:lo_nuevo', 'activar'])
    expect(m.llamadas.every((l) => l.args.p_item === 'i' && l.args.p_turno === 't')).toBe(true)
    const nuevo = m.llamadas.find((l) => l.que === 'traer:lo_nuevo')!.args.p_args as { desde: string; hasta: string; datos: { asientos: Fila[] } }
    expect([nuevo.desde, nuevo.hasta, nuevo.datos.asientos.map((a) => a.fecha)]).toEqual(['2026-10-01', '2026-12-31', ['2026-10-20', '2026-11-20']])
  })
  it('al volver, no repite lo que ya está: ni la carga dada por buena ni los asientos que entraron', async () => {
    const m = montar({ yaEstan: [{ external_year: '2026', external_series: '2', external_number: '2' }] })
    await m.pasa()
    const antes = m.llamadas.length
    m.poner('2025', 'dada_por_buena'); m.poner('2026', 'dada_por_buena')
    const resumen = [{ ejercicio: 2025, mes: 3, tipo: 1, nombre: '', lineas: 3 }, { ejercicio: 2026, mes: 1, tipo: 1, nombre: '', lineas: 3 }]
    await m.pasa({ paso: 'libros', resumen, company_id: 'empresa', cargas: { 2025: 'carga-2025', 2026: 'carga-2026' } })
    const segunda = m.llamadas.slice(antes)
    expect(segunda.map((l) => l.que)).toEqual(['traer:lo_nuevo', 'activar'])
    expect((segunda[0].args.p_args as { datos: { asientos: Fila[] } }).datos.asientos.map((a) => a.documento)).toEqual(['3'])
  })
})

describe('el tiempo', () => {
  // Las nueve páginas de mentira, a `ms` cada una: cuántas entran en una pasada.
  const entran = async (ms: number) => {
    let reloj = 0
    const m = montar({ llevo: () => reloj, rpc: (que) => { if (que === 'pagina_guardar') reloj += ms; return undefined } })
    const r = await m.pasa()
    return { paginas: m.que().filter((q) => q === 'pagina_guardar').length, reloj, estado: r.estado }
  }
  it('con ERP10 rápido sigue leyendo pasados los 55 s; con ERP10 lento se para como antes, y nunca se pasa del límite', async () => {
    expect(await entran(9_000)).toEqual({ paginas: 9, reloj: 81_000, estado: 'sigue' })
    expect(await entran(15_000)).toEqual({ paginas: 7, reloj: 105_000, estado: 'sigue' })
    expect(await entran(30_000)).toEqual({ paginas: 2, reloj: 60_000, estado: 'sigue' })
  })
  it('sin sitio para otra página, suelta el turno sin fallo', async () => {
    const m = montar({ llevo: () => 60_000 })
    expect(await m.pasa()).toEqual({ estado: 'sigue', paso: 'leer', causa: null })
    expect(m.que()).toEqual(['empezar', 'apuntar'])
    expect(m.fallo()).toBeNull()
  })
  it('lo que puede tardar un minuto no empieza si no va a acabar', async () => {
    const m = montar({ llevo: () => LIMITE_MS - 30_000, it: { paso: 'comprobar' } })
    expect(await m.pasa()).toMatchObject({ estado: 'sigue', paso: 'comprobar' })
    expect(m.que()).toEqual(['apuntar'])
  })
  it('si dar por buenos los libros tarda, se le espera un rato y se suelta sin fallo', async () => {
    const m = montar({ rpc: (que) => (que === 'traer:avance' ? { estado: 'en_marcha' } : null) })
    expect(await m.pasa()).toMatchObject({ estado: 'espera', paso: 'libros', causa: null })
    expect(m.que()).not.toContain('activar')
    expect(m.fallo()).toBeNull()
  })
  it('si algo se queda colgado, a los 135 s se corta y se vuelve a intentar', async () => {
    vi.useFakeTimers()
    try {
      const m = montar({ rpc: (que) => (que === 'comprobar' ? new Promise(() => {}) : null) })
      const p = m.pasa({ paso: 'comprobar' })
      await vi.advanceTimersByTimeAsync(LIMITE_MS)
      expect(await p).toMatchObject({ estado: 'fallo', causa: 'cortada' })
      expect(m.fallo()).toMatchObject({ causa: 'cortada', pasajero: true })
    } finally { vi.useRealTimers() }
  })
})

describe('lo que falla', () => {
  it('sin el turno, no escribe nada más: ni el fallo', async () => {
    const m = montar({ rpc: (que) => (que === 'comprobar' ? error('55000', 'sin_turno') : null) })
    expect(await m.pasa()).toMatchObject({ estado: 'sin_turno' })
    expect(m.que()).not.toContain('apuntar')
  })
  it('lo que dice la comprobación se apunta con su causa; solo una lectura que ha cambiado se repite', async () => {
    for (const [causa, pasajero] of [['descuadrada', false], ['lectura_cambiada', true]] as const) {
      const m = montar({ rpc: (que) => (que === 'comprobar' ? { ok: false, causa, texto: 'x' } : null) })
      await m.pasa()
      expect(m.fallo()).toEqual({ causa, texto: 'x', pasajero })
      expect(m.que()).not.toContain('empresa')
    }
  })
  it('si lo cargado no cuadra, no se da por bueno', async () => {
    const m = montar({ rpc: (que) => (que === 'traer:comparar' ? { comparado: true, diferencias: [{}, {}] } : null) })
    expect(await m.pasa()).toMatchObject({ estado: 'fallo', causa: 'no_cuadra' })
    expect(m.que()).not.toContain('traer:dar_por_bueno')
  })
  it('si no se ha podido comparar, tampoco', async () => {
    const m = montar({ rpc: (que) => (que === 'traer:comparar' ? { comparado: false, diferencias: [] } : null) })
    expect(await m.pasa()).toMatchObject({ causa: 'no_cuadra' })
  })
  it('si al activar falta algo, se para con su causa y no entra', async () => {
    const m = montar({ rpc: (que) => (que === 'activar' ? { hecho: false, causa: 'faltan_facturas', texto: 'x' } : null) })
    expect(await m.pasa()).toEqual({ estado: 'fallo', paso: 'libros', causa: 'faltan_facturas' })
    expect(m.fallo()).toMatchObject({ pasajero: false })
  })
  it('la base que no llega a tiempo se vuelve a intentar; lo que rechaza, no, y su aviso es la causa', async () => {
    for (const [e, sale] of [[error('57014'), { causa: 'base_tarda', pasajero: true }], [error(''), { causa: 'base_tarda', pasajero: true }],
      [error('23514', 'cuenta', 'esa cuenta no'), { causa: 'cuenta', texto: 'esa cuenta no', pasajero: false }], [error('22P02'), { causa: 'base_22p02', pasajero: false }]] as const) {
      const m = montar({ rpc: (que) => (que === 'traer:cargar' ? e : null) })
      await m.pasa()
      expect(m.fallo()).toMatchObject(sale)
    }
  })
  it('ERP10 sin contestar, o que no deja entrar un momento, se vuelve a intentar', async () => {
    const m = montar({ erp: () => { throw new ErrorErp10('ERP10 no deja entrar (503)', 503) } })
    await m.pasa()
    expect(m.fallo()).toMatchObject({ causa: 'erp10_5xx', pasajero: true })
  })
})

describe('dar por buenos los libros, si ya falló', () => {
  const resumen = [{ ejercicio: 2025, mes: 3, tipo: 1, nombre: '', lineas: 3 }]
  const x = { paso: 'libros' as const, resumen, company_id: 'empresa', cargas: { 2025: 'carga-2025' } }
  const con = (avance: Fila, okEn: string) => { const m = montar({ okEn, rpc: (que, _a, n) => (que === 'traer:avance' && n === 1 ? avance : null) }); m.poner('2025', 'en_prueba'); return m }
  it('se para y dice por qué', async () => {
    const m = con({ estado: 'fallo', texto: 'el asiento 3 no se puede validar', motivo: 'asiento', terminado_en: '2026-12-24T10:00:00Z' }, '2026-12-24T09:00:00Z')
    await m.pasa(x)
    expect(m.fallo()).toEqual({ causa: 'libros', texto: 'el asiento 3 no se puede validar', pasajero: false })
    expect(m.que()).not.toContain('traer:dar_por_bueno')
  })
  it('si después un administrador ha pulsado «Seguir», se vuelve a pedir', async () => {
    const m = con({ estado: 'fallo', motivo: 'asiento', terminado_en: '2026-12-24T10:00:00Z' }, '2026-12-24T11:00:00Z')
    await m.pasa(x)
    expect(m.que()).toContain('traer:dar_por_bueno')
    expect(m.fallo()?.valueOf() ?? null).not.toMatchObject({ causa: 'libros' })
  })
  it('si nadie lo coge en 45 minutos, se dice en vez de esperar siempre', async () => {
    const m = montar({ rpc: (que) => (que === 'traer:avance' ? { estado: 'en_cola', pedido_en: new Date(Date.now() - 46 * 60_000).toISOString() } : null) })
    m.poner('2025', 'en_prueba'); await m.pasa(x)
    expect(m.fallo()).toMatchObject({ causa: 'libros_sin_coger', pasajero: true })
  })
  it('si se cortó en el servidor, se pide otra vez y cuenta como un intento', async () => {
    const m = con({ estado: 'fallo', motivo: 'cortado', terminado_en: '2026-12-24T10:00:00Z' }, '2026-12-24T09:00:00Z')
    await m.pasa(x)
    expect(m.que()).toEqual(['traer:avance', 'traer:dar_por_bueno', 'apuntar'])
    expect(m.fallo()).toMatchObject({ causa: 'libros_cortado', pasajero: true })
  })
})

describe('de un error a su causa', () => {
  it('un fallo nuestro no se disfraza de ERP10', () => {
    const callado = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(falloDe(new TypeError("Cannot read properties of null (reading 'x')"))).toMatchObject({ causa: 'alta_00000', pasajero: false })
    expect(falloDe(new TypeError('fetch failed'))).toMatchObject({ causa: 'erp10_tarde', pasajero: true })
    callado.mockRestore()
  })
  it('las claves que ERP10 rechaza a ratos se vuelven a probar', () => {
    expect(falloDe(new FrenoErp10('ERP10 no reconoce las claves'))).toMatchObject({ causa: 'erp10_claves', pasajero: true })
  })
  it('un corte que se arregla solo no para la sociedad', () => {
    expect(falloDe(new FalloAlTraer('ERP10 ha contestado algo que no es una lista', 200))).toMatchObject({ causa: 'erp10_5xx', pasajero: true })
    expect(falloDe(Object.assign(new Error('peer closed connection without sending TLS close_notify'), { name: 'UnexpectedEof' }))).toMatchObject({ causa: 'red_cortada', pasajero: true })
    expect(falloDe(new Error('No se ha podido preguntar si la cuenta puede salir: upstream'))).toMatchObject({ causa: 'red_cortada', pasajero: true })
  })
  it('lo que no se sabe qué es queda en el registro sin su texto, que puede llevar nombres', () => {
    const r = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(falloDe(new Error('INVENTADO SL no vale'))).toMatchObject({ causa: 'alta_00000', pasajero: false })
    expect(r).toHaveBeenCalledOnce(); expect(String(r.mock.calls[0][0])).toMatch(/altaSociedad\.test/); expect(String(r.mock.calls[0][0])).not.toContain('INVENTADO')
    r.mockRestore()
  })
  it('ERP10 que no acaba de contestar', () => { expect(falloDe(new ErrorErp10('tarda', 0))).toMatchObject({ causa: 'erp10_tarde', pasajero: true }) })
})
