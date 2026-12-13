// tests/unit/modules/conta/crm/personas.test.ts
//
// CRM15 · Montar el equipo: lo que decide la pantalla sin base (src/modules/conta/crm/equipo/modelo.ts).
import { describe, expect, it } from 'vitest'
import {
  parecidaEnBitrix, porDepartamento, quienRecibe, sePuedeCambiar, sinUnirDeBitrix, sinUnirDeSumied, textoBaja, textoDeshacer,
  textoLoSuyo, textoUnion, totalDe, type PersonaEquipo,
} from '@/modules/conta/crm/equipo/modelo'

const p = (x: Partial<PersonaEquipo>): PersonaEquipo => ({
  clave: 'u:1', user_id: '1', bitrix_id: null, nombre: 'Persona', correo: null, cargo: null, departamento_id: null, departamento: null,
  telefono: null, movil: null, foto_ruta: null, con_acceso: true, es_jefe: false, grupo: 'equipo', ultima_conexion: null, foto: null, ...x,
})

const equipo = [
  p({ clave: 'u:1', user_id: '1', nombre: 'Ana Inventada' }),
  p({ clave: 'u:2', user_id: '2', nombre: 'Bea Inventada', bitrix_id: '20', union_bitrix: 'correo' }),
  p({ clave: 'p:3', user_id: null, nombre: 'Carla Sin Entrada', con_acceso: false }),
  p({ clave: 'b:40', user_id: null, bitrix_id: '40', nombre: 'Dario Ejemplo Prueba', correo: 'dario@ejemplo.invalid', con_acceso: false }),
  p({ clave: 'b:41', user_id: null, bitrix_id: '41', nombre: 'Conector', con_acceso: false, grupo: 'sistema' }),
  p({ clave: 'u:5', user_id: '5', nombre: 'Eva De Baja', grupo: 'baja' }),
]

describe('lo suyo y la baja', () => {
  it('cuenta lo que tiene y lo dice en una frase (colas y colas que encarga juntas)', () => {
    const s = { tareas: 3, fichas: 1, conversaciones: 0, colas: 1, encarga: 1 }
    expect(totalDe(s)).toBe(6)
    expect(textoLoSuyo(s)).toBe('3 tareas abiertas, 1 ficha y 2 colas')
    expect(textoLoSuyo({ tareas: 0, fichas: 0, conversaciones: 0, colas: 0, encarga: 0 })).toBeNull()
  })
  it('la frase de después dice a quién pasó y si ya no entra', () => {
    const r = { id: 'x', nombre: 'Eva', a: '1', a_nombre: 'Ana', tareas: 2, fichas: 0, conversaciones: 1, colas: 0, encarga: 0 }
    expect(textoBaja(r, true)).toBe('Eva está de baja. Pasan a Ana: 2 tareas abiertas y 1 conversación abierta. Ya no entra en Sumied.')
    expect(textoBaja({ ...r, tareas: 0, conversaciones: 0 }, false)).toBe('Eva está de baja. No tenía nada a su nombre.')
  })
  it('deshacer dice lo que vuelve y lo que se queda', () => {
    expect(textoDeshacer('Eva', 3, 1)).toBe('Eva vuelve al equipo. Le vuelven 3 cosas. 1 se queda donde está: alguien las movió después.')
    expect(textoDeshacer('Eva', 0, 0)).toBe('Eva vuelve al equipo.')
  })
  it('lo suyo solo pasa a alguien del equipo con entrada, que no sea ella', () => {
    expect(quienRecibe(equipo, { clave: 'u:1' }).map((x) => x.clave)).toEqual(['u:2'])
  })
  it('las bajas tienen su bloque, que no se esconde', () => {
    expect(porDepartamento(equipo).map((b) => b.id)).toEqual(['sin', 'baja', 'sistema'])
  })
})

describe('Bitrix24', () => {
  it('lo de Bitrix24 no se cambia aquí, ni nada de una cuenta de sistema', () => {
    expect(sePuedeCambiar(p({ de_bitrix: ['nombre', 'cargo'] }), 'nombre')).toBe(false)
    expect(sePuedeCambiar(p({ de_bitrix: ['nombre', 'cargo'] }), 'movil')).toBe(true)
    expect(sePuedeCambiar(p({ grupo: 'sistema' }), 'movil')).toBe(false)
  })
  it('sin unir: las personas de Bitrix24 (no las de sistema) y la gente de Sumied sin Bitrix24', () => {
    expect(sinUnirDeBitrix(equipo).map((x) => x.clave)).toEqual(['b:40'])
    expect(sinUnirDeSumied(equipo).map((x) => x.clave)).toEqual(['u:1', 'p:3'])
  })
  it('en el alta propone la de Bitrix24 que se parece, por correo o por nombre y apellido', () => {
    expect(parecidaEnBitrix(equipo, '', 'DARIO@ejemplo.invalid')?.clave).toBe('b:40')
    expect(parecidaEnBitrix(equipo, 'Darío Ejemplo', '')?.clave).toBe('b:40')
    expect(parecidaEnBitrix(equipo, 'Darío', '')).toBeNull()
    expect(parecidaEnBitrix(equipo, 'Otra Persona', '')).toBeNull()
  })
  it('dice cómo está unida', () => {
    expect(textoUnion({ bitrix_id: '20', union_bitrix: 'manual' })).toBe('Unida a mano')
    expect(textoUnion({ bitrix_id: null, union_bitrix: null })).toBeNull()
  })
})
