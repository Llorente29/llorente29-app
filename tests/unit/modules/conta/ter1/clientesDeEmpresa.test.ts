// TER1 · En un despacho, cada empresa con sus clientes: al facturar, en el buscador y en el tercero de un asiento. Todo inventado.
import { beforeEach, describe, expect, it, vi } from 'vitest'

type R = { data: unknown; error: { message: string; code?: string } | null }
const base = vi.hoisted(() => ({ rpc: {} as Record<string, unknown>, tablas: {} as Record<string, unknown[]>, pedidas: [] as string[] }))

vi.mock('@/modules/conta/services/bd', () => {
  // Una tabla de pega: encadena cualquier filtro, y solo mira el de los ids.
  const tabla = (nombre: string) => {
    let filas = (base.tablas[nombre] ?? []) as Record<string, unknown>[]
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'neq', 'or', 'order', 'limit', 'is', 'not', 'like', 'ilike']) q[m] = () => q
    q.in = (c: string, ids: unknown[]) => { filas = filas.filter((f) => !(c in f) || ids.includes(f[c])); return q }
    q.range = (a: number, b: number) => { filas = filas.slice(a, b + 1); return q }
    q.maybeSingle = () => Promise.resolve({ data: filas[0] ?? null, error: null })
    q.then = (ok: (r: R) => unknown, mal: (e: unknown) => unknown) => Promise.resolve({ data: filas, error: null }).then(ok, mal)
    return q
  }
  const rpcFilas = (n: string) => { base.pedidas.push(n); return Promise.resolve(base.rpc[n] ?? { data: null, error: { message: 'no está', code: 'PGRST202' } }) }
  return { tabla, rpcFilas, rpc: vi.fn(), mensaje: (p: string, e: { message: string } | null) => (e ? `${p}: ${e.message}` : p), hayBase: () => {} }
})

import { buscarFichas, fichasDeEmpresa, soloLasSuyas } from '@/modules/conta/services/clientesDeEmpresaService'
import { catalogosFactura } from '@/modules/conta/services/ventasService'
import { tercerosDeLaCuenta } from '@/modules/conta/services/asientoGeneralService'
import { buscarTerceros } from '@/modules/conta/services/buscadorService'
import { clientesQueEncajan, type ClienteEmitida } from '@/modules/conta/nucleo/emitida/servicio'
import { buscarClientes } from '@/modules/conta/nucleo/emitida/modificar'

const consulta = (texto: string) => ({ texto, entero: null, importe: null }) as Parameters<typeof buscarTerceros>[2]
beforeEach(() => {
  base.pedidas.length = 0
  base.rpc = { conta_venta_clientes_de_empresa: { data: ['p1'], error: null } }
  base.tablas = {
    party: [{ id: 'p1', name: 'Cliente del bar', tax_id: 'X0000000T' }, { id: 'p2', name: 'Cliente de la asesoría', tax_id: null }],
    party_role: [{ party_id: 'p1', role: 'customer' }, { party_id: 'p2', role: 'customer' }], customer_fiscal: [],
  }
})

describe('TER1 · cada empresa con sus clientes', () => {
  it('la factura ofrece solo los de esta empresa, y el que viene puesto de su ficha', async () => {
    expect((await catalogosFactura('c', 'e')).clientes.map((x) => x.id)).toEqual(['p1'])
    expect((await catalogosFactura('c', 'e', 'p2')).clientes.map((x) => x.id)).toEqual(['p1', 'p2'])
  })
  it('el tercero de un asiento, también', async () => {
    expect((await tercerosDeLaCuenta('c', 'e')).map((x) => x.id)).toEqual(['p1'])
  })
  it('una cuenta que no es de un despacho, o una base sin la función, como siempre', async () => {
    base.rpc = { conta_venta_clientes_de_empresa: { data: null, error: null } }
    expect(await fichasDeEmpresa('e')).toBeNull()
    expect((await catalogosFactura('c', 'e')).clientes).toHaveLength(2)
    base.rpc = {}
    expect(await fichasDeEmpresa('e')).toBeNull()
    expect(await buscarFichas('e', 'bar', 5)).toBeNull()
    expect(await buscarClientes('c', 'e', 'cliente')).toHaveLength(2)
  })
  it('otro fallo se dice: no se enseñan los de todos', async () => {
    base.rpc = { conta_venta_clientes_de_empresa: { data: null, error: { message: 'tarda', code: '57014' } } }
    await expect(catalogosFactura('c', 'e')).rejects.toThrow('No se han podido leer los clientes de esta empresa')
  })
  it('una empresa sin clientes: ninguno, no todos', async () => {
    base.rpc = { conta_venta_clientes_de_empresa: { data: [], error: null }, conta_venta_cliente_buscar: { data: [], error: null } }
    expect((await catalogosFactura('c', 'e')).clientes).toEqual([])
    expect(await buscarClientes('c', 'e', 'cliente')).toEqual([])
    expect(soloLasSuyas([{ id: 'p1' }], new Set())).toEqual([])
  })
  it('buscar al facturar: en el orden de la base, y el de otra empresa se marca', async () => {
    const f = (id: string, de_otra: boolean) => ({ id, nombre: id, nif: null, archivado: false, de_otra, papeles: ['customer'], proveedor_id: null })
    base.rpc.conta_venta_cliente_buscar = { data: [f('p2', true), f('p1', false)], error: null }
    expect((await buscarClientes('c', 'e', 'X0000000T')).map((x) => [x.id, x.deOtra ?? false])).toEqual([['p2', true], ['p1', false]])
  })
  it('el buscador de arriba: con empresa, los suyos; sin empresa, los de la cuenta', async () => {
    base.rpc.conta_venta_cliente_buscar = { data: [{ id: 'p1', nombre: 'Cliente del bar', nif: 'X0000000T', archivado: false, de_otra: true, papeles: ['customer'], proveedor_id: null }], error: null }
    const r = await buscarTerceros('c', 'e', consulta('bar'))
    expect(r.map((x) => [x.titulo, x.apoyo, x.cifra])).toEqual([['Cliente del bar', 'cliente · fuera de esta empresa', 'X0000000T']])
    base.pedidas.length = 0
    expect(await buscarTerceros('c', null, consulta('cliente'))).toHaveLength(2)
    expect(base.pedidas).toEqual([])
  })
  it('la emitida a mano: el de otra empresa sale solo con su NIF entero, o con su nombre entero si no tiene', () => {
    const c = (id: string, nombre: string, nif: string | null, deOtra: boolean) => ({ id, nombre, nif, deOtra, subcuenta: null }) as ClienteEmitida
    const todos = [c('a', 'Bar Uno', 'A00000000', false), c('b', 'Bar Dos', 'X0000000T', true), c('d', 'Bar Tres', null, true)]
    const ids = (t: string) => clientesQueEncajan(todos, t).map((x) => x.id).join()
    expect([ids(''), ids('bar'), ids('X00000'), ids('x-0000000-t'), ids('bar tres'), ids('a000')]).toEqual(['a', 'a', '', 'b', 'd', 'a'])
  })
})
