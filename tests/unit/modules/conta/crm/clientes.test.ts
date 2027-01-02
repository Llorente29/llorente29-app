// CRM22 · La lista de clientes: lo que no necesita base ni navegador. Datos inventados (regla T11), con la forma real
// de conta_crm_cliente_estado, conta_crm_fuente y conta_crm_duplicado.
import { describe, expect, it } from 'vitest'
import {
  armarClientes, buscarClientes, contactosPorCliente, duplicadosPorCliente, enCorto, euros, excelDeListaClientes, grupoDe, GRUPOS, situacionDe, tipoDe, TRAMOS,
  type Cliente, type ExtraCliente, type FilaCliente, type FilaEstado,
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

describe('CRM22 · textos', () => {
  it('euros sin decimales cuando son redondos', () => {
    expect(euros(121)).toMatch(/^121\s€$/)
    expect(euros(48.4)).toMatch(/^48,40\s€$/)
  })
})

describe('CLI27 · la tabla', () => {
  const x = (e: Partial<ExtraCliente> = {}): ExtraCliente => ({ cobra: [], contable: null, tareas: 0, situacion: null, ultimo_mes: null, ultimo_cent: null, ...e })
  const de = (id: string, e: Partial<ExtraCliente> = {}, f: Partial<FilaCliente> = {}): FilaCliente => {
    const c = clientes.find((k) => k.id === id) as Cliente
    return { ...c, x: x(e), grupo: grupoDe(c, x(e)), quien: null, cobra: null, debeCent: 0, ...f }
  }
  it('cada cliente está en un grupo y solo en uno: un activo por revisar sigue en Activos', () => {
    const baja = { ...clientes[4], id: 'f' }
    const todos = [...clientes.map((c) => grupoDe(c)), grupoDe(baja, x({ situacion: 'baja' }))]
    expect(todos).toEqual(['activos', 'activos', 'solo_renta', 'revisar', 'sin_clasificar', 'bajas'])
    expect(GRUPOS.map((g) => g.id).slice(0, 5).sort()).toEqual([...new Set(todos)].sort())
  })
  it('al que se le dice «Ya no» pasa a Bajas, aunque en Bitrix siga activo', () => {
    expect(grupoDe({ ...clientes[3], revisar: false, estimado: false }, x({ situacion: 'activo' }))).toBe('bajas')
  })
  it('la situación dice lo más urgente, y «Al día» solo si se sabe lo que debe', () => {
    expect(situacionDe(de('a')).texto).toBe('Al día')
    expect(situacionDe(de('a', {}, { debeCent: null })).texto).toBe('Activo')
    expect(situacionDe(de('a', { situacion: 'baja' })).texto).toBe('De baja en Bitrix')
    expect(situacionDe(de('a', { situacion: 'baja' }, { debeCent: 100 })).texto).toBe('Debe')
    expect(situacionDe(de('a', {}, { debeCent: 100, suspendido: true })).texto).toBe('Suspendido')
    expect(situacionDe(de('d')).texto).toBe('Por revisar')
  })
  it('los tramos: deben, antes de noviembre, sin responsable y de baja en Bitrix', () => {
    const filas = [de('a', { contable: 'u1' }, { debeCent: 500 }), de('b', { situacion: 'baja' }, { debeCent: null, antesCent: 100 })]
    expect(TRAMOS.map((t) => filas.filter(t.vale).map((f) => f.id).join())).toEqual(['a,b', 'a', 'b', '', 'b', 'b'])
  })
  it('sociedad o autónomo por la letra del NIF', () => {
    expect([tipoDe('B00000000'), tipoDe('00000000T'), tipoDe('X0000000T'), tipoDe(null)]).toEqual(['Sociedad', 'Autónomo', 'Autónomo', ''])
  })
  it('el nombre de quien cobra, en una palabra', () => {
    expect([enCorto('GESTORÍA INVENTADA S.L.'), enCorto('INVENTADA PRUEBA, CARLA MARÍA'), enCorto('Modelo, S.L.')]).toEqual(['GESTORÍA', 'Carla', 'Modelo'])
  })
  it('el Excel lleva lo que se ve, con los importes como números', () => {
    const e = excelDeListaClientes('Clientes activos', [de('a', { contable: 'u1', tareas: 2, ultimo_mes: '2026-12', ultimo_cent: 4840 }, { quien: 'Persona Inventada', cobra: 'Gestoría Inventada', debeCent: 9680, empresa: 'e1' })])
    expect(e.filas[0]).toHaveLength(e.columnas.length)
    const celda = (c: string) => e.filas[0][e.columnas.indexOf(c)]
    expect([celda('Lo lleva'), celda('Situación'), celda('Cuota al mes'), celda('Debe'), celda('Tareas'), celda('Contabilidad en Sumied')]).toEqual(['Persona Inventada', 'Debe', { cent: 4840 }, { cent: 9680 }, 2, 'Sí'])
  })
})
