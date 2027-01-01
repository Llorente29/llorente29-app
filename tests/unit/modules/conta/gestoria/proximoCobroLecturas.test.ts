// PCO1 · Lo que «Próximo cobro» pide a la base (Julio, 31/12: «son muy lentas»): ni las cifras del banco ni las del cobro, y los mandatos solo
// de los cargos a la vista. Datos inventados (T11).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const visto = vi.hoisted(() => ({ rpc: [] as string[], tablas: [] as { t: string; pasos: [string, unknown[]][] }[], filas: {} as Record<string, Record<string, unknown>[]> }))
vi.mock('@/modules/conta/services/bd', () => ({
  mensaje: (x: string) => x,
  rpc: (n: string) => { visto.rpc.push(n); return Promise.resolve(null) },
  tabla: (t: string) => {
    const pasos: [string, unknown[]][] = []; visto.tablas.push({ t, pasos })
    const q: Record<string, unknown> = { then: (ok: (x: unknown) => unknown) => Promise.resolve({ data: visto.filas[t] ?? [], error: null }).then(ok) }
    for (const m of ['select', 'eq', 'in', 'is', 'neq', 'gte', 'lte', 'order', 'range', 'limit']) q[m] = (...a: unknown[]) => { pasos.push([m, a]); return q }
    return q
  },
}))
import { leerLoQueAcompana, leerMes, leerTarifasYClientes } from '@/modules/conta/gestoria/proximo/datos'

beforeEach(() => { visto.rpc = []; visto.tablas = []; visto.filas = {} })

describe('lo que pide «Próximo cobro»', () => {
  it('la tarifa, sin las cifras del banco ni las del cobro', async () => {
    await leerTarifasYClientes('cuenta', 'empresa')
    expect(visto.rpc.sort()).toEqual(['conta_fiscal_del_cobro', 'conta_pantalla_clientes'])
  })
  it('del mes, solo los mandatos de sus cargos, y nada de la aprobación', async () => {
    visto.filas = { conta_gc_cobro: ['MD1', 'MD2', 'MD1'].map((m, i) => ({ gc_id: `PM${i}`, mandato_gc_id: m, fecha: '2027-01-04', importe: 10, estado: 'pending_submission' })), conta_gc_mandato: [{ gc_id: 'MD1', gc_cliente_id: 'CU1' }] }
    const d = await leerMes('cuenta', 'empresa', '2027-01')
    expect(d.cargos.map((c) => c.gcClienteId)).toEqual(['CU1', null, 'CU1'])
    expect(visto.tablas.filter((x) => x.t === 'conta_gc_mandato').map((x) => x.pasos.find(([m]) => m === 'in')![1])).toEqual([['gc_id', ['MD1', 'MD2']]])
    expect(visto.rpc).toEqual(['conta_pantalla_cobro'])
  })
  it('todo va por cuenta y empresa (regla 9)', async () => {
    await leerMes('cuenta', 'empresa', '2027-01'); await leerLoQueAcompana('cuenta', 'empresa', '2027-01'); await leerTarifasYClientes('cuenta', 'empresa')
    for (const x of visto.tablas) expect([x.t, x.pasos.filter(([m]) => m === 'eq').map(([, a]) => a[1])]).toEqual([x.t, expect.arrayContaining(['cuenta', 'empresa'])])
  })
})
