// Otros correos de la ficha del equipo (Julio, 25/12): se cuelgan de su persona y el buscador los encuentra.
import { describe, expect, it } from 'vitest'
import { buscar, conOtrosCorreos, type PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'

const persona = (clave: string, correo: string | null) => ({ clave, nombre: 'Persona Ejemplo', correo } as PersonaEquipo)

describe('otros correos del equipo', () => {
  const equipo = [persona('u:1', 'principal@ejemplo.test'), persona('u:2', null)]
  const con = conOtrosCorreos(equipo, [
    { clave: 'u:1', correo: 'principal@ejemplo.test', unido: true },
    { clave: 'u:1', correo: 'segundo@ejemplo.test', unido: false },
  ])

  it('no repite el principal y no toca a quien no tiene', () => {
    expect(con[0].otros_correos).toEqual([{ correo: 'segundo@ejemplo.test', unido: false }])
    expect(con[1].otros_correos).toBeUndefined()
  })

  it('el buscador los encuentra', () => {
    expect(buscar(con, 'SEGUNDO@').map((p) => p.clave)).toEqual(['u:1'])
  })
})
