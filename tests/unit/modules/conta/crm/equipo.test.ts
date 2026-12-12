// tests/unit/modules/conta/crm/equipo.test.ts
//
// CRM08 · El equipo con cara: iniciales, color, búsqueda, bloques por departamento (sin esconder a nadie, regla 7) y la
// frase de arriba. Personas inventadas (T11).
import { describe, expect, it } from 'vitest'
import {
  buscar, colorDe, companeros, iniciales, personaDeUsuario, porDepartamento, resumenEquipo, vistoHace, type PersonaEquipo,
} from '@/modules/conta/crm/equipo/modelo'

const p = (x: Partial<PersonaEquipo>): PersonaEquipo => ({
  clave: x.clave ?? `b:${x.bitrix_id ?? Math.random()}`, user_id: null, bitrix_id: null, nombre: null, correo: null, cargo: null,
  departamento_id: null, departamento: null, telefono: null, movil: null, foto_ruta: null, con_acceso: false, es_jefe: false,
  grupo: 'equipo', ultima_conexion: null, foto: null, ...x,
})

describe('iniciales', () => {
  it('nombre y primer apellido, en mayúscula y con tildes', () => {
    expect(iniciales('Ánxela Pérez Gómez')).toBe('ÁP')
    expect(iniciales('  persona ')).toBe('P')
  })
  it('de un correo, su parte de delante', () => {
    expect(iniciales('nombre.apellido@ejemplo.es')).toBe('NA')
  })
  it('sin nada, «?»', () => {
    expect(iniciales(null)).toBe('?')
    expect(iniciales('   ')).toBe('?')
  })
})

it('el color es siempre el mismo para la misma persona, y uno de los 8', () => {
  const c = colorDe('u:123')
  expect(colorDe('u:123')).toBe(c)
  expect(c).toBeGreaterThanOrEqual(1)
  expect(c).toBeLessThanOrEqual(8)
})

it('busca por nombre, cargo, departamento o teléfono, sin tildes ni mayúsculas', () => {
  const eq = [p({ nombre: 'Persona Uno', cargo: 'Asesora fiscal' }), p({ nombre: 'Persona Dos', departamento: 'Renta' }), p({ nombre: 'Tres', telefono: 'ext. 105' })]
  expect(buscar(eq, 'FISCAL').map((x) => x.nombre)).toEqual(['Persona Uno'])
  expect(buscar(eq, 'rentá').map((x) => x.nombre)).toEqual(['Persona Dos'])
  expect(buscar(eq, '105').map((x) => x.nombre)).toEqual(['Tres'])
  expect(buscar(eq, '  ')).toHaveLength(3)
})

it('encuentra a la persona por su usuario de Sumied', () => {
  const eq = [p({ user_id: 'u1', nombre: 'Una' }), p({ nombre: 'Sin usuario' })]
  expect(personaDeUsuario(eq, 'u1')?.nombre).toBe('Una')
  expect(personaDeUsuario(eq, 'u9')).toBeNull()
  expect(personaDeUsuario(eq, null)).toBeNull()
})

describe('por departamento', () => {
  const eq = [
    p({ nombre: 'Zeta', departamento_id: '1', departamento: 'Renta' }),
    p({ nombre: 'Jefa', departamento_id: '1', departamento: 'Renta', es_jefe: true }),
    p({ nombre: 'Alfa', departamento_id: '2', departamento: 'Asesoría' }),
    p({ nombre: 'Suelta' }),
    p({ nombre: 'Antigua', grupo: 'desactivado' }),
    p({ nombre: 'Conector', grupo: 'sistema' }),
  ]
  const b = porDepartamento(eq)
  it('departamentos por nombre, luego sin departamento, y al final desactivadas y sistema', () => {
    expect(b.map((x) => x.titulo)).toEqual(['Asesoría', 'Renta', 'Sin departamento', 'Desactivadas en Bitrix24', 'Cuentas de Bitrix24 que no son personas'])
  })
  it('el jefe delante', () => {
    expect(b[1].personas.map((x) => x.nombre)).toEqual(['Jefa', 'Zeta'])
  })
  it('no esconde a nadie (regla 7)', () => {
    expect(b.reduce((n, x) => n + x.personas.length, 0)).toBe(eq.length)
  })
})

it('la frase de arriba dice cuántos, con acceso y con foto', () => {
  expect(resumenEquipo([])).toBe('Aún no hay nadie en el equipo.')
  const eq = [p({ departamento_id: '1', con_acceso: true, foto_ruta: 'x' }), p({ departamento_id: '1' }), p({ grupo: 'sistema' })]
  expect(resumenEquipo(eq)).toBe('2 personas en 1 departamento; 1 con acceso a Sumied y 1 con foto.')
})

it('«conectado hace…»', () => {
  const ahora = new Date('2026-12-12T12:00:00Z')
  expect(vistoHace(null, ahora)).toBeNull()
  expect(vistoHace('2026-12-12T11:58:00Z', ahora)).toBe('Conectado ahora en Bitrix24')
  expect(vistoHace('2026-12-12T11:30:00Z', ahora)).toBe('Conectado en Bitrix24 hace 30 min')
  expect(vistoHace('2026-12-12T09:00:00Z', ahora)).toBe('Conectado en Bitrix24 hace 3 h')
  expect(vistoHace('2026-12-11T12:00:00Z', ahora)).toBe('Conectado en Bitrix24 hace 1 día')
})

describe('compañeros (CRM10, la ficha de una persona)', () => {
  const eq = [
    p({ clave: 'a', nombre: 'Zoe', departamento_id: '1', es_jefe: true }),
    p({ clave: 'b', nombre: 'Berta', departamento_id: '1' }),
    p({ clave: 'c', nombre: 'Álvaro', departamento_id: '1' }),
    p({ clave: 'd', nombre: 'Dani', departamento_id: '1', grupo: 'desactivado' }),
    p({ clave: 'e', nombre: 'Eva', departamento_id: '2' }),
  ]
  it('el jefe aparte, el resto por nombre, sin ella misma ni las desactivadas', () => {
    const r = companeros(eq, eq[1])
    expect(r.jefe?.clave).toBe('a')
    expect(r.otros.map((x) => x.nombre)).toEqual(['Álvaro'])
  })
  it('si es el jefe, no hay jefe aparte', () => {
    const r = companeros(eq, eq[0])
    expect(r.jefe).toBeNull()
    expect(r.otros.map((x) => x.nombre)).toEqual(['Álvaro', 'Berta'])
  })
  it('sin departamento, nadie', () => {
    expect(companeros(eq, p({ clave: 'x' }))).toEqual({ jefe: null, otros: [] })
  })
})
