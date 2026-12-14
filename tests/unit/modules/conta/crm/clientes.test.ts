// CRM22 · La lista de clientes: lo que no necesita base ni navegador. Datos inventados (regla T11), con la forma real
// de conta_crm_cliente_estado, conta_crm_fuente y conta_crm_duplicado.
import { describe, expect, it } from 'vitest'
import {
  armarClientes, buscarClientes, contactosPorCliente, contarPorFiltro, cumple, duplicadosPorCliente, euros, ordenarClientes, resumenClientes,
  type FilaEstado,
} from '@/modules/conta/crm/clientes/modelo'

const fila = (id: string, nombre: string | null, extra: Partial<FilaEstado> = {}): FilaEstado => ({
  party_id: id, estado: 'inactivo', estimado: true, revisar: false, porque: 'Sin cobro activo', cobro_al_mes: null, solo_renta: false, fuentes: 1,
  party: { name: nombre, tax_id: '00000000T', archived_at: null }, ...extra,
})

const estados = [
  fila('a', 'Ñandú Pérez S.L.', { estado: 'activo', cobro_al_mes: '48.40', porque: 'Cobro activo en GoCardless' }),
  fila('b', 'Bar Cero', { estado: 'activo', cobro_al_mes: 121, revisar: true }),
  fila('c', 'Renta Uno', { solo_renta: true }),
  fila('d', 'Zeta', { revisar: true }),
  fila('e', null),
]
const contactos = contactosPorCliente([
  { party_id: 'a', correo: null, telefono: '600 000 000', url: null },
  { party_id: 'a', correo: 'a@ejemplo.test', telefono: '611 111 111', url: 'https://crm.ejemplo.test/a' },
  { party_id: null, correo: 'x@ejemplo.test', telefono: null, url: null },
])
const duplicados = duplicadosPorCliente([
  { clase: 'revisar', a_party: 'b', b_party: 'd' },
  { clase: 'confirmar', a_party: 'b', b_party: null },
  { clase: 'relacion', a_party: 'c', b_party: 'a' },
])
const clientes = armarClientes(estados, contactos, duplicados)

describe('CRM22 · armar la lista', () => {
  it('una fila por cliente, sin esconder ninguna (también la sin nombre)', () => {
    expect(clientes).toHaveLength(5)
    expect(clientes.find((c) => c.id === 'e')!.nombre).toBe('Sin nombre')
  })
  it('el cobro llega como número aunque venga como texto, y el contacto junta lo primero que haya en sus empresas', () => {
    const a = clientes.find((c) => c.id === 'a')!
    expect(a.cobroAlMes).toBe(48.4)
    expect(a).toMatchObject({ telefono: '600 000 000', correo: 'a@ejemplo.test', urlExterna: 'https://crm.ejemplo.test/a' })
  })
  it('del duplicado vale el más urgente, y una relación no es duplicado', () => {
    expect(clientes.find((c) => c.id === 'b')!.duplicado).toBe('confirmar')
    expect(clientes.find((c) => c.id === 'd')!.duplicado).toBe('revisar')
    expect(clientes.find((c) => c.id === 'c')!.duplicado).toBeNull()
    expect(clientes.find((c) => c.id === 'a')!.duplicado).toBeNull()
  })
})

describe('CRM22 · filtros y cuentas', () => {
  it('cada filtro cuenta lo que luego enseña', () => {
    const n = contarPorFiltro(clientes)
    expect(n).toEqual({ todos: 5, activos: 2, inactivos: 3, revisar: 2, solo_renta: 1, duplicados: 2, suspendidos: 0 })
    for (const f of Object.keys(n) as (keyof typeof n)[]) expect(clientes.filter((c) => cumple(c, f)).length, f).toBe(n[f])
  })
})

describe('CRM22 · buscar', () => {
  it('sin mayúsculas ni acentos, por nombre o por cualquier palabra', () => {
    expect(buscarClientes(clientes, 'nandu').map((c) => c.id)).toEqual(['a'])
    expect(buscarClientes(clientes, 'bar cero').map((c) => c.id)).toEqual(['b'])
  })
  it('por teléfono o correo, con o sin espacios', () => {
    expect(buscarClientes(clientes, '600000000').map((c) => c.id)).toEqual(['a'])
    expect(buscarClientes(clientes, 'a@ejemplo').map((c) => c.id)).toEqual(['a'])
  })
  it('por NIF, y vacío = todos', () => {
    expect(buscarClientes(clientes, '00000000t')).toHaveLength(5)
    expect(buscarClientes(clientes, '  ')).toHaveLength(5)
    expect(buscarClientes(clientes, 'zzzz')).toHaveLength(0)
  })
})

describe('CRM22 · orden', () => {
  it('por nombre, A→Z con la Ñ y los acentos como en español', () => {
    expect(ordenarClientes(clientes, 'nombre').map((c) => c.id)).toEqual(['b', 'a', 'c', 'e', 'd'])
  })
  it('por cobro, de más a menos y los que no pagan al final por nombre', () => {
    expect(ordenarClientes(clientes, 'cobro').map((c) => c.id)).toEqual(['b', 'a', 'c', 'e', 'd'])
  })
  it('lo dudoso primero, sin quitar a nadie', () => {
    const o = ordenarClientes(clientes, 'revisar').map((c) => c.id)
    expect(o.slice(0, 2).sort()).toEqual(['b', 'd'])
    expect(o).toHaveLength(5)
  })
})

describe('CRM22 · textos', () => {
  it('euros sin decimales cuando son redondos', () => {
    expect(euros(121)).toMatch(/^121\s€$/)
    expect(euros(48.4)).toMatch(/^48,40\s€$/)
  })
  it('la frase del título habla de estimación y concuerda en singular', () => {
    expect(resumenClientes(contarPorFiltro([]), 0)).toBe('Aún no hay clientes en esta cuenta.')
    expect(resumenClientes(contarPorFiltro(clientes), 169.4)).toContain('2 activos')
    expect(resumenClientes(contarPorFiltro(clientes), 169.4)).toContain('estimación')
    expect(resumenClientes(contarPorFiltro(clientes.slice(0, 1)), 48.4)).toContain('1 cliente:')
  })
})
