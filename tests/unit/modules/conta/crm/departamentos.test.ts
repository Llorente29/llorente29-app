// tests/unit/modules/conta/crm/departamentos.test.ts
//
// CRM16 · Los departamentos propios: lo que decide la pantalla sin base (src/modules/conta/crm/equipo/departamentos.ts).
import { describe, expect, it } from 'vitest'
import {
  arbol, arbolBitrix, conDepartamentosPropios, conLosSuyos, correspondencias, gentePorDepartamento, nombreConCamino, ordenDeBloques,
  PLANTILLA_ASESORIA, type Departamento,
} from '@/modules/conta/crm/equipo/departamentos'
import { buscar, porDepartamento, type PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'

const d = (x: Partial<Departamento> & { id: string }): Departamento => ({ nombre: x.id, padre_id: null, orden: 0, responsable_clave: null, bitrix_ids: [], ...x })
const p = (x: Partial<PersonaEquipo>): PersonaEquipo => ({
  clave: 'u:1', user_id: '1', bitrix_id: null, nombre: 'Persona', correo: null, cargo: null, departamento_id: null, departamento: null,
  telefono: null, movil: null, foto_ruta: null, con_acceso: true, es_jefe: false, grupo: 'equipo', ultima_conexion: null, foto: null, ...x,
})

const deps = [
  d({ id: 'fis', nombre: 'Fiscal', orden: 20 }),
  d({ id: 'con', nombre: 'Contabilidad', orden: 10, responsable_clave: 'u:2', bitrix_ids: ['4'] }),
  d({ id: 'man', nombre: 'Mañana', padre_id: 'con', orden: 10 }),
  d({ id: 'tar', nombre: 'Tarde', padre_id: 'con', orden: 20 }),
  d({ id: 'sub', nombre: 'Dentro de tarde', padre_id: 'tar' }),
]

describe('el árbol', () => {
  it('cada uno seguido de los suyos, por orden, con nivel y camino', () => {
    const a = arbol(deps)
    expect(a.map((n) => `${n.nivel}:${n.nombre}`)).toEqual(['0:Contabilidad', '1:Mañana', '1:Tarde', '2:Dentro de tarde', '0:Fiscal'])
    expect(nombreConCamino(a[3])).toBe('Contabilidad › Tarde › Dentro de tarde')
    expect(a[0].hijos).toBe(2)
  })
  it('un departamento cuyo padre no está, o un ciclo, sale arriba: nunca se esconde', () => {
    const a = arbol([d({ id: 'x', padre_id: 'no-esta' }), d({ id: 'y', padre_id: 'z' }), d({ id: 'z', padre_id: 'y' })])
    expect(a.map((n) => n.id).sort()).toEqual(['x', 'y', 'z'])
    expect(a.find((n) => n.id === 'x')?.nivel).toBe(0)
  })
  it('a él y a los suyos no se puede mover', () => {
    expect([...conLosSuyos(deps, 'con')].sort()).toEqual(['con', 'man', 'sub', 'tar'])
    expect([...conLosSuyos(deps, 'fis')]).toEqual(['fis'])
  })
  it('el de Bitrix24 también, por su número', () => {
    const a = arbolBitrix([{ bitrix_id: '1', nombre: 'Empresa', padre: null, orden: 500 }, { bitrix_id: '4', nombre: 'Contable', padre: '1', orden: 300 }])
    expect(a.map((n) => `${n.nivel}:${n.nombre}`)).toEqual(['0:Empresa', '1:Contable'])
  })
  it('la plantilla de una asesoría tiene los 8 de la base', () => {
    expect(PLANTILLA_ASESORIA).toHaveLength(8)
  })
})

describe('el equipo con los departamentos propios', () => {
  const filas = [
    p({ clave: 'u:1', nombre: 'Ana Inventada', departamento_id: '4', departamento: 'CONTABLE' }),
    p({ clave: 'u:2', nombre: 'Bea Inventada', departamento_id: '4', departamento: 'CONTABLE', es_jefe: false }),
    p({ clave: 'b:9', nombre: 'Jefe Bitrix', departamento_id: '3', departamento: 'FISCAL', es_jefe: true }),
  ]
  const asignados = [
    { clave: 'u:1', departamento_id: 'tar', por_bitrix: false },
    { clave: 'u:2', departamento_id: 'con', por_bitrix: true },
  ]

  it('sin propios, todo como viene de Bitrix24', () => {
    const r = conDepartamentosPropios(filas, [], asignados)
    expect(r[0]).toMatchObject({ departamento_id: '4', departamento: 'CONTABLE', departamento_bitrix: 'CONTABLE', departamentos_propios: false })
    expect(r[2].es_jefe).toBe(true)
  })
  it('con propios, cada uno en el suyo (con su camino) y dirige quien es responsable', () => {
    const r = conDepartamentosPropios(filas, deps, asignados)
    expect(r[0]).toMatchObject({ departamento_id: 'tar', departamento: 'Contabilidad › Tarde', departamento_bitrix: 'CONTABLE', departamento_bitrix_id: '4', departamento_por_bitrix: false })
    expect(r[1]).toMatchObject({ departamento_id: 'con', es_jefe: true, departamento_por_bitrix: true })
    // El jefe de Bitrix24 ya no dirige: manda el árbol propio. Y sin departamento propio, sin departamento.
    expect(r[2]).toMatchObject({ departamento_id: null, departamento: null, es_jefe: false })
  })
  it('los bloques de «Personas» siguen el orden del árbol', () => {
    const r = conDepartamentosPropios(filas, deps, asignados).map((f) => ({ ...f, foto: null }))
    const b = porDepartamento(r, ordenDeBloques(deps))
    expect(b.map((x) => x.titulo)).toEqual(['Contabilidad', 'Contabilidad › Tarde', 'Sin departamento'])
  })
  it('se encuentra a alguien también por su departamento de Bitrix24', () => {
    const r = conDepartamentosPropios(filas, deps, asignados).map((f) => ({ ...f, foto: null }))
    expect(buscar(r, 'contable').map((x) => x.clave)).toEqual(['u:1', 'u:2'])
  })
  it('cuenta la gente de cada departamento y sabe a cuál corresponde cada uno de Bitrix24', () => {
    expect(gentePorDepartamento(asignados).get('tar')).toBe(1)
    expect(correspondencias(deps).get('4')).toBe('con')
  })
})
