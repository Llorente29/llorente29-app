// TER2 · En un despacho, cada empresa con sus proveedores al registrar una compra; y el que ya existe en otra empresa se
// reconoce por su NIF, no se da de alta otra vez. Todo inventado.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const base = vi.hoisted(() => ({ suyas: null as string[] | null, filas: [] as Record<string, unknown>[], pedido: [] as string[], funciones: [] as unknown[][] }))
vi.mock('@/modules/conta/services/bd', () => {
  const tabla = () => {
    let filas = base.filas
    const q: Record<string, unknown> = {}
    for (const m of ['eq', 'is', 'neq', 'order']) q[m] = () => q
    q.select = (c: string) => { base.pedido.push(c); return q }
    q.range = (a: number, b: number) => { filas = filas.slice(a, b + 1); return q }
    q.then = (ok: (r: unknown) => unknown, mal: (e: unknown) => unknown) => Promise.resolve({ data: filas, error: null }).then(ok, mal)
    return q
  }
  return { tabla, rpcFilas: (...a: unknown[]) => { base.funciones.push(a); return Promise.resolve({ data: base.suyas, error: null }) }, rpc: vi.fn(), mensaje: (p: string) => p, hayBase: () => {} }
})

import { proveedoresDeLaCuenta } from '@/modules/conta/services/documentosService'
import { contactosQueFacturan } from '@/modules/conta/services/comprasService'
import { paraElegir, proveedoresQueEncajan } from '@/modules/conta/nucleo/recibida/buscarProveedor'
import { emisorDesconocido } from '@/modules/conta/nucleo/recibida/estado'
import { comoExistentes, revisarAlta } from '@/modules/conta/lib/altaProveedor'

beforeEach(() => {
  base.pedido.length = 0; base.funciones.length = 0
  base.suyas = ['f1']
  base.filas = [
    { id: 's1', name: 'Frutas Inventadas', tax_id: 'A00000000', party_role: { party_id: 'f1' } },
    { id: 's2', name: 'Pescados Inventados', tax_id: 'B00000000', party_role: { party_id: 'f2' } },
    { id: 's3', name: 'Taller sin NIF', tax_id: null, party_role: [{ party_id: 'f3' }] },
    { id: 's4', name: 'Sin ficha', tax_id: null, party_role: null },
  ]
})
const sin = new Map<string, string>()
const ids = (xs: readonly { id: string }[]) => xs.map((x) => x.id)

describe('TER2 · cada empresa con sus proveedores', () => {
  it('se ofrecen los de la empresa abierta (y el que no tiene ficha, que no se pierde)', async () => {
    const ps = await proveedoresDeLaCuenta('cuenta', 'empresa')
    expect(base.funciones).toEqual([['conta_venta_clientes_de_empresa', { p_company: 'empresa' }]])
    expect(ids(ps)).toEqual(['s1', 's2', 's3', 's4'])
    expect(ids(proveedoresQueEncajan('', ps, sin))).toEqual(['s1', 's4'])
    expect(ids(proveedoresQueEncajan('invent', ps, sin))).toEqual(['s1'])
  })
  it('al de otra empresa se llega con su NIF entero, o con su nombre entero si no tiene NIF', async () => {
    const ps = await proveedoresDeLaCuenta('cuenta', 'empresa')
    expect(ids(proveedoresQueEncajan('b-00000000', ps, sin))).toEqual(['s2'])
    expect(ids(proveedoresQueEncajan('ES B00000000', ps, sin))).toEqual(['s2'])
    expect(ids(proveedoresQueEncajan('B0000', ps, sin))).toEqual([])
    expect(ids(proveedoresQueEncajan('Pescados Inventados', ps, sin))).toEqual([])
    expect(ids(proveedoresQueEncajan('taller  SIN nif', ps, sin))).toEqual(['s3'])
  })
  it('una factura de un proveedor que está en otra empresa: se reconoce por su NIF', async () => {
    const ps = await proveedoresDeLaCuenta('cuenta', 'empresa')
    expect(emisorDesconocido({ aMano: false, proveedorId: '', leido: { nombre: 'PESCADOS', nif: 'B-00000000' }, proveedores: ps }))
      .toMatchObject({ que: 'es_uno_tuyo', proveedorId: 's2' })
  })
  it('darlo de alta otra vez se para, y dice que está en otra empresa', async () => {
    const r = revisarAlta({ nombre: 'Pescados', nif: 'B00000000' }, comoExistentes(await proveedoresDeLaCuenta('cuenta', 'empresa')))
    expect(r.repetido).toMatchObject({ id: 's2', deOtra: true })
    expect(r.errores.nif).toBe('Pescados Inventados ya está dado de alta en otra empresa con este NIF.')
  })
  it('en un desplegable, los suyos y el que ya está elegido aunque sea de otra', async () => {
    const ps = await proveedoresDeLaCuenta('cuenta', 'empresa')
    expect(ids(paraElegir(ps, ''))).toEqual(['s1', 's4'])
    expect(ids(paraElegir(ps, 's2'))).toEqual(['s1', 's2', 's4'])
  })
  it('quien puede facturar lo de otro, también solo los suyos', async () => {
    expect(ids(paraElegir(await contactosQueFacturan('cuenta', 's9', 'empresa')))).toEqual(['s1', 's4'])
  })
  it('una cuenta que no es de un despacho, o sin empresa: todos, como siempre, y sin leer las fichas', async () => {
    base.suyas = null
    expect(ids(proveedoresQueEncajan('', await proveedoresDeLaCuenta('cuenta', 'empresa'), sin))).toEqual(['s1', 's2', 's3', 's4'])
    expect(ids(proveedoresQueEncajan('', await proveedoresDeLaCuenta('cuenta'), sin))).toHaveLength(4)
    expect(base.pedido).toEqual(['id, name, tax_id', 'id, name, tax_id'])
  })
})
