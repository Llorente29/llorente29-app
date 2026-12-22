// tests/conta/cuadre/erp10CuadreSaltos.test.ts
// CN5c · Las emitidas que faltan en Sumied y en ERP10 a la vez. Datos inventados.
import { describe, expect, it } from 'vitest'
import { ponerCopiaAlDia } from '../../../supabase/functions/_shared/cegidCopia.ts'
import { fraseDelCuadre } from '../../../supabase/functions/_shared/erp10CuadreAsientos.ts'
import { faltanEnLosDos, leidoHasta, numeroDeSerie, type FacturaDeCegid } from '../../../supabase/functions/_shared/erp10CuadreSaltos.ts'
import type { EmitidaSociedad, EmitidaSumied, TrozoErp10 } from '../../../supabase/functions/_shared/erp10CuadreSociedad.ts'

const f = (factura: string, p: Partial<EmitidaSociedad> = {}): EmitidaSociedad => ({
  factura, ejercicio: 2026, serie: '1', documento: 1, fecha: '2026-12-01', fechaFactura: '2026-12-01', nif: 'B00000000', tramos: [], retencion: 0, total: 100, ...p,
})
const s = (factura: string, p: Partial<EmitidaSumied> = {}): EmitidaSumied => ({ ...f(factura), facturaId: null, origen: 'sumied', emitidaEn: null, entroEn: null, ...p })
const trozo = (emitidas: EmitidaSociedad[], sinSaber: EmitidaSociedad[] = []): TrozoErp10[] => [{ desde: '2026-12-01', hasta: '2026-12-31', leidoEn: '2026-12-22T02:10:00Z', emitidas, sinSaber }]
const c = (n: number, p: { serie?: string; total?: number | null; fecha?: string | null; ejercicio?: number } = {}): FacturaDeCegid =>
  [p.ejercicio ?? 2026, p.serie ?? '1', n, p.total === undefined ? 12100 : p.total, p.fecha === undefined ? '2026-11-17' : p.fecha]
const dice = (x: ReturnType<typeof faltanEnLosDos>) => x.diferencias.map((d) => [d.campo, d.factura])

describe('CN5c · el número de una factura', () => {
  it('con su año, sin él (el de su fecha) y con otra forma', () => {
    expect(numeroDeSerie('2026/1/3150', null)).toEqual({ ejercicio: 2026, serie: '1', n: 3150 })
    expect(numeroDeSerie(' 4/12 ', '2025-11-27')).toEqual({ ejercicio: 2025, serie: '4', n: 12 })
    expect(numeroDeSerie('2026/s/4', null)).toEqual({ ejercicio: 2026, serie: 'S', n: 4 })
    for (const x of ['', 'FACT-12', 'A/B/3', '4/12']) expect(numeroDeSerie(x, null)).toBeNull()
  })
})

describe('CN5c · las que faltan en los dos lados', () => {
  it('nada falta: ninguna diferencia, aunque cada una esté en un solo lado', () => {
    const x = faltanEnLosDos([2026], [s('2026/1/1'), s('2026/1/3')], trozo([f('2026/1/2')]), [c(1), c(2), c(3)])
    expect(x.diferencias).toEqual([])
    expect(x.recuentos).toEqual({ 'emitida.solo_cegid': 0, 'emitida.saltos': 0, 'emitida.cegid_a_cero': 0, 'emitida.sin_serie': 0 })
  })
  it('la que está en la facturación de Cegid: por medio de la serie y también la última (el caso de la 4/12)', () => {
    const x = faltanEnLosDos([2026], [s('2026/1/1'), s('2026/1/3'), s('4/11')], trozo([]), [c(1), c(2), c(3), c(11, { serie: '4' }), c(12, { serie: '4', total: 24438 })])
    expect(dice(x)).toEqual([['solo_cegid', '2026/1/2'], ['solo_cegid', '2026/4/12']])
    expect(x.diferencias[1]).toMatchObject({ libro: 'emitida', ejercicio: 2026, trimestre: 4, detalle: '244,38 €, del 17/11/2026', clave: 'emitida|sociedad|2026|2026/4/12|solo_cegid', diferencia: null })
  })
  it('un número que falta y Cegid tampoco tiene: un salto', () => {
    const x = faltanEnLosDos([2026], [s('2026/1/1'), s('2026/1/4')], trozo([]), [])
    expect(dice(x)).toEqual([['salto', '2026/1/2'], ['salto', '2026/1/3']])
    expect(x.diferencias[0].detalle).toBe('La siguiente que hay es la 2026/1/4')
  })
  it('una de Cegid a cero no se apunta: no es una diferencia ni un salto', () => {
    const x = faltanEnLosDos([2026], [s('2026/1/1'), s('2026/1/3')], trozo([]), [c(2, { total: 0 })])
    expect(x.diferencias).toEqual([])
    expect(x.recuentos['emitida.cegid_a_cero']).toBe(1)
    expect(dice(faltanEnLosDos([2026], [s('2026/1/1')], trozo([]), [c(2, { total: null, fecha: null })]))).toEqual([['solo_cegid', '2026/1/2']])
  })
  it('un número mal escrito no abre miles: una sola diferencia', () => {
    const x = faltanEnLosDos([2026], [s('2026/1/1')], trozo([f('2026/1/31500')]), [])
    expect(dice(x)).toEqual([['salto', '2026/1/2 a 31499']])
    expect(x.diferencias[0].detalle).toContain('31498 números seguidos')
  })
  it('solo mira los años que se cuadran, y empieza en el primer número que conoce', () => {
    expect(faltanEnLosDos([2026], [s('2025/1/3190'), s('2025/1/3195'), s('2026/1/500')], trozo([]), [c(7, { ejercicio: 2025 })]).diferencias).toEqual([])
  })
  it('una de ERP10 sin saber si es emitida: su número no falta, y no abre una serie', () => {
    expect(faltanEnLosDos([2026], [s('2026/1/1'), s('2026/1/3')], trozo([], [f('2026/1/2'), f('77/1'), f('77/9')]), []).diferencias).toEqual([])
  })
  it('un asiento fuera del libro no es una factura de Sumied', () => {
    expect(dice(faltanEnLosDos([2026], [s('2026/1/1'), s('2026/1/2', { fueraDelLibro: true }), s('2026/1/3')], trozo([]), []))).toEqual([['salto', '2026/1/2']])
  })
  it('la frase cuenta estas con las demás emitidas, y dice si Cegid no ha contestado', () => {
    const r = { 'cobro.iguales': 1, 'emitida.diferencias': 7, diferencias: 7 }
    expect(fraseDelCuadre(r, [2026])).toBe('No cuadra: 7 diferencias de 2026 (7 facturas emitidas).')
    expect(fraseDelCuadre({ ...r, 'emitida.cegid_sin_leer': 1 }, [2026])).toContain('en su última copia.')
  })
})

describe('CN5c · la copia de la facturación de Cegid', () => {
  it('se sigue desde el último número seguido', () => {
    expect(leidoHasta([c(1), c(2), c(4)], 2026, '1')).toBe(2)
    expect(leidoHasta([c(1), c(2)], 2025, '1')).toBe(0)
  })

  const secretos = { secrets: { client_id: 'inventado', client_secret: 'inventado', username: 'inventado', password: 'inventado' } }
  const base = (conexiones: unknown[]) => {
    const guardadas: Record<string, unknown>[] = []
    const filas = { eq: () => filas, in: async () => ({ data: conexiones, error: null }) }
    return {
      guardadas,
      srv: { from: () => ({ select: () => filas, upsert: async (xs: Record<string, unknown>[]) => { guardadas.push(...xs); return { error: null } } }), rpc: async () => ({ data: secretos, error: null }) },
    }
  }
  const conectada = [{ id: 'k', scope: 'account' }, { id: 'e', scope: 'company', company_id: 'emp', external_account_id: '1' }]
  const conCegid = async (contesta: (url: URL) => { status: number; cuerpo: unknown }, prueba: (pedidas: string[]) => Promise<void>) => {
    const antes = globalThis.fetch, pedidas: string[] = []
    globalThis.fetch = (async (u: string, init: { method: string }) => {
      const url = new URL(u)
      pedidas.push(`${init.method} ${url.pathname} ${url.searchParams.get('$filter') ?? ''}`.trim())
      const r = url.pathname === '/api/Auth/login' ? { status: 200, cuerpo: { auth_token: 't' } } : contesta(url)
      return { status: r.status, text: async () => JSON.stringify(r.cuerpo) }
    }) as unknown as typeof fetch
    try { await prueba(pedidas) } finally { globalThis.fetch = antes }
  }
  const pronto = () => Date.now() + 10_000

  it('pide solo lo nuevo de cada serie, lo guarda y no manda nada a Cegid', async () => {
    const { srv, guardadas } = base(conectada)
    await conCegid((url) => ({
      status: 200,
      cuerpo: { datos: url.pathname === '/api/Sets' ? [{ codigo: '1' }, { codigo: '4' }] : url.searchParams.get('$filter')!.includes("'4'") ? [{ ejercicio: 2026, serie: '4', codigo: 1, totalFactura: 10 }] : [] },
    }), async (pedidas) => {
      expect(await ponerCopiaAlDia(srv, 'c', 'emp', [2026], [c(1), c(2)], pronto())).toEqual({ estado: 'al_dia', nuevas: 1 })
      expect(pedidas).toEqual(['POST /api/Auth/login', 'GET /api/Sets', "GET /api/Invoices ejercicio eq 2026 and serie eq '1' and codigo gt 2", "GET /api/Invoices ejercicio eq 2026 and serie eq '4' and codigo gt 0"])
    })
    expect(guardadas).toHaveLength(1)
    expect(guardadas[0]).toMatchObject({ company_id: 'emp', account_id: 'c', ejercicio: 2026, serie: '4', codigo: 1, total: 10 })
  })
  it('si no hace caso del filtro o falla, no guarda y lo dice; el cuadre sigue', async () => {
    for (const [r, motivo] of [
      [{ status: 200, cuerpo: { datos: [{ ejercicio: 2026, serie: '1', codigo: 1 }] } }, 'ha contestado otra cosa de lo que se le pide'],
      [{ status: 500, cuerpo: {} }, 'contesta 500'],
    ] as const) {
      const { srv, guardadas } = base(conectada)
      await conCegid((url) => (url.pathname === '/api/Sets' ? { status: 200, cuerpo: { datos: [{ codigo: '1' }] } } : r), async () => {
        expect(await ponerCopiaAlDia(srv, 'c', 'emp', [2026], [c(1)], pronto())).toEqual({ estado: 'fallo', motivo, nuevas: 0 })
      })
      expect(guardadas).toEqual([])
    }
  })
  it('sin conexión: si nunca facturó con Cegid, nada que decir; si tiene copia, se ha perdido', async () => {
    expect(await ponerCopiaAlDia(base([]).srv, 'c', 'emp', [2026], [], pronto())).toEqual({ estado: 'sin_conexion', nuevas: 0 })
    expect(await ponerCopiaAlDia(base([]).srv, 'c', 'emp', [2026], [c(1)], pronto())).toMatchObject({ estado: 'fallo', motivo: 'no tiene conexión' })
  })
})
