// tests/conta/erp10/masDeMil.test.ts — 22/12 · Más de 1.000 envíos a ERP10. La base da como mucho 1.000 filas por petición y no
// avisa: al pasar QBO de 1.000, la salida no reconocía como suyos los asientos que ella misma había metido, y cada cobro del mismo
// día y del mismo importe quedaba en duda («Ya está en ERP10»). Con la base de mentira que corta igual que la de verdad. Inventado (T11).

import { describe, expect, it, vi } from 'vitest'
import { numerosUsados } from '../../../supabase/functions/_shared/erp10Puerto'
import { sacarAsiento, type AsientoParaApi, type Envio, type PuertoEscribir } from '../../../supabase/functions/_shared/erp10Escribir'

type F = Record<string, unknown>
const TOPE = 1000
/** Una tabla que contesta como la API de la base: filtra, ordena, da el tramo pedido y nunca más de 1.000 filas. */
function base(filas: F[], error: { message: string } | null = null) {
  const pedidas: [number, number][] = []
  const from = () => {
    let xs = [...filas], a = 0, b = TOPE - 1
    const orden: string[] = []
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => { xs = xs.filter((x) => x[c] === v); return q },
      neq: (c: string, v: unknown) => { xs = xs.filter((x) => x[c] !== v); return q },
      order: (c: string) => { orden.push(c); return q },
      limit: (n: number) => { b = a + n - 1; return q },
      range: (x: number, y: number) => { a = x; b = y; pedidas.push([x, y]); return q },
      then: (ok: (r: { data: F[] | null; error: unknown }) => unknown) => {
        if (error) return Promise.resolve(ok({ data: null, error }))
        xs.sort((m, n) => { for (const c of orden) { const d = String(m[c]).localeCompare(String(n[c])); if (d) return d } return 0 })
        return Promise.resolve(ok({ data: xs.slice(a, Math.min(b + 1, a + TOPE)), error: null }))
      },
    }
    return q
  }
  return { from, pedidas }
}

const O = { accountId: 'cuenta', companyId: 'empresa' }
const envio = (n: number, o: F = {}): F => ({
  id: String(n).padStart(6, '0'), entry_id: `e${n}`, account_id: 'cuenta', company_id: 'empresa', estado: 'en_erp10', clase: 'asiento', dia: null,
  creado_en: `2026-12-${String(1 + Math.floor(n / 1000)).padStart(2, '0')}T10:00:00.${String(n % 1000).padStart(3, '0')}Z`,
  erp10_ejercicio: '2026', erp10_serie: '3', erp10_documento: n, cobro_serie: null, cobro_documento: null, 'journal_entry.status': 'validado', ...o,
})
const envios = (n: number) => Array.from({ length: n }, (_, i) => envio(i + 1))

const h = vi.hoisted(() => ({ from: null as unknown as () => unknown }))
vi.mock('@/modules/conta/services/bd', () => ({ hayBase: () => undefined, rpc: vi.fn(), tabla: () => h.from() }))
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/modules/integrations/services/connectorCredentialsService', () => ({ getConnectorCredentialsStatus: vi.fn(), saveConnectorCredentials: vi.fn() }))

describe('los números de ERP10 que ya son de Sumied', () => {
  it('con 2.345 envíos los da todos, también el último y el del cobro del día', async () => {
    const db = base([...envios(2344), envio(2345, { cobro_serie: '4', cobro_documento: 77 }), envio(9001, { estado: 'duda' }), envio(9002, { company_id: 'otra' })])
    const r = await numerosUsados(db, O, 'e1')
    expect(r.size).toBe(2345) // los 2.344 de los demás y el del cobro
    expect(r.has('2026|3/2345') && r.has('2026|4/77')).toBe(true)
    expect(r.has('2026|3/1') || r.has('2026|3/9001') || r.has('2026|3/9002')).toBe(false)
    expect(db.pedidas).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
  })
  it('si la base falla, lanza: no se hace como si no hubiera ninguno', async () => {
    await expect(numerosUsados(base([], { message: 'caída' }), O, 'e1')).rejects.toThrow('caída')
  })
})

describe('un cobro igual a otro del mismo día (mismo importe a la misma cuenta)', () => {
  const x: AsientoParaApi = {
    entryId: 'nuevo', numero: '4/500', fecha: '2026-12-04',
    apuntes: [
      { cuenta: '55500001', nombre: 'Cobros inventados', concepto: 'Cobro inventado', debe: 12_100, haber: 0 },
      { cuenta: '43000002', nombre: 'Cliente inventado', concepto: 'Cobro inventado', debe: 0, haber: 12_100 },
    ],
  }
  /** En ERP10 ya hay ese día un cobro gemelo, con el documento que se diga. */
  function puerto(db: ReturnType<typeof base>, documento: number) {
    const altas: F[] = [], puesto: Partial<Envio>[] = []
    const p = {
      hoy: '2026-12-22',
      tomar: async () => ({ tomado: true, envio: { id: 'v', entry_id: 'nuevo', estado: 'enviando', alta_pedida_en: null, decision: null } as unknown as Envio }),
      poner: async (_: string, c: Partial<Envio>) => { puesto.push(c) },
      usados: (e: string) => numerosUsados(db, O, e),
      erp10: {
        tieneSubcuenta: async () => true, crearSubcuenta: async () => undefined, apuntesDelMes: async () => [],
        apuntesDelDia: async () => [{ Ejercicio: '2026', Serie: '3', Documento: documento, TipoAsiento: 0, Fecha: 20261204, Detalles: [{ Cuenta: '55500001', Debe: 121, Haber: 0 }, { Cuenta: '43000001', Debe: 0, Haber: 121 }] }],
        altaApunte: async (ap: F) => { altas.push(ap); return { Ejercicio: '2026', Serie: '3', Documento: 5000 } },
      },
    } as unknown as PuertoEscribir
    return { p, altas, puesto }
  }
  it('si el gemelo es el envío 1.001 de Sumied, sale (antes quedaba en duda)', async () => {
    const { p, altas } = puerto(base(envios(1001)), 1001)
    expect(await sacarAsiento(x, [], p)).toMatchObject({ estado: 'en_erp10', documento: 5000, enlazada: false })
    expect(altas).toHaveLength(1)
  })
  it('si el gemelo no lo metió Sumied, sigue en duda y no se manda nada', async () => {
    const { p, altas } = puerto(base(envios(1001)), 1002)
    expect(await sacarAsiento(x, [], p)).toMatchObject({ estado: 'duda', duda: { documento: 1002, cuantos: 1 } })
    expect(altas).toHaveLength(0)
  })
  it('el mismo número de otro ejercicio no es el nuestro: queda en duda, no se manda otra vez', async () => {
    const { p, altas } = puerto(base(envios(20).map((x) => ({ ...x, erp10_ejercicio: '2025' }))), 20)
    expect(await sacarAsiento(x, [], p)).toMatchObject({ estado: 'duda', duda: { documento: 20 } })
    expect(altas).toHaveLength(0)
  })
  it('si el gemelo es de un asiento nuestro ya anulado, puede ser este mismo rehecho: queda en duda', async () => {
    const { p, altas } = puerto(base([...envios(19), envio(20, { 'journal_entry.status': 'anulado' })]), 20)
    expect(await sacarAsiento(x, [], p)).toMatchObject({ estado: 'duda', duda: { documento: 20 } })
    expect(altas).toHaveLength(0)
  })
  it('si no se puede leer lo de Sumied, no se manda ni se enlaza: se apunta por qué', async () => {
    const { p, altas, puesto } = puerto(base([], { message: 'caída' }), 1001)
    expect(await sacarAsiento(x, [], p)).toMatchObject({ estado: 'no_pudo' })
    expect(altas).toHaveLength(0)
    expect(puesto.some((c) => c.alta_pedida_en)).toBe(false)
  })
})

describe('la pantalla «Salida a ERP10» con más de 1.000 envíos', () => {
  it('el paso 3 los casa todos, y la primera de cada clase se ve aunque sea la 1.200', async () => {
    const { leerEnviosErp10, leerEstadoEscribir } = await import('@/modules/conta/services/erp10ApiService')
    h.from = base([...envios(1199), envio(1200, { clase: 'recibida' })]).from
    expect(await leerEnviosErp10('cuenta', 'empresa')).toHaveLength(1200)
    const e = await leerEstadoEscribir('cuenta', 'empresa')
    expect(e.recibida.primera).toBe(envio(1200).creado_en)
    expect(e.asiento.primera).toBe(envio(1).creado_en)
  })
})
