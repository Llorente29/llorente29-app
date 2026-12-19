// tests/unit/modules/conta/crm/repetidos.test.ts
//
// CRMORG5 · PR B · El núcleo del paso «Repetidos» (src/modules/conta/crm/equipo/repetidos.ts): quién se queda, el
// usuario de Bitrix24 que es un usuario de Sumied, y la ficha suelta que dejaba «Es este usuario». Datos inventados.
import { describe, expect, it } from 'vitest'
import { nombreNorma, quienQueda, recuentoDe, repetidos } from '@/modules/conta/crm/equipo/repetidos'
import type { PersonaMontar } from '@/modules/conta/crm/equipo/montar'
import type { PersonasReparto, UsuarioSumied } from '@/modules/conta/crm/reparto/modelo'

const usu = (user_id: string, nombre: string, extra: Partial<UsuarioSumied> = {}): UsuarioSumied => ({
  user_id, nombre, correo: `${user_id}@prueba.folvy.test`, rol_app: 'worker', rol_crm: 'empleado', bitrix_id: null,
  tareas: 0, fichas: 0, clientes: 0, ...extra,
})
const per = (clave: string, nombre: string, extra: Partial<PersonaMontar> = {}): PersonaMontar => ({
  clave, persona_id: null, user_id: null, bitrix_id: null, nombre, cargo: null, foto_ruta: null, con_acceso: false,
  ultima_conexion: null, bitrix_departamentos: [], areas: [], jefe_de: [], llevaba: {}, ...extra,
})
const reparto = (extra: Partial<PersonasReparto> = {}): PersonasReparto => ({ puede: true, bitrix_sin_usuario: [], usuarios: [], duplicados: [], unidos: [], ...extra })

describe('quién se queda', () => {
  const a = usu('a', 'Pepe Inventado', { tareas: 9 })
  const b = usu('b', 'Pepe Inventado', { rol_app: 'admin' })
  const c = usu('c', 'Pepe Inventado')
  it('quien mira, si es uno de ellos', () => expect(quienQueda([a, b, c], 'c')).toBe(c))
  it('si no, un administrador', () => expect(quienQueda([a, b, c], 'otro')).toBe(b))
  it('si no, quien más lleva', () => expect(quienQueda([a, c], null)).toBe(a))
})

describe('los repetidos', () => {
  it('tres usuarios de la misma persona: se queda quien mira y se unen los otros dos', () => {
    const r = reparto({ usuarios: [usu('a', 'Pepe Inventado'), usu('b', 'Pepe Inventado'), usu('c', 'Pepe Inventado')], duplicados: [['a', 'b', 'c']] })
    const [x] = repetidos(r, [], 'b')
    expect(x.tipo).toBe('usuarios')
    if (x.tipo !== 'usuarios') return
    expect(x.queda.user_id).toBe('b')
    expect(x.seUnen.map((u) => u.user_id)).toEqual(['a', 'c'])
    expect(x.por).toBe('nombre')
  })
  it('un usuario de Bitrix24 que es un usuario de Sumied: por correo, o por un nombre que no se repite', () => {
    const r = reparto({
      usuarios: [usu('a', 'Ana Ejemplo'), usu('b', 'Luis Ejemplo'), usu('c', 'Luis Ejemplo'), usu('d', 'Rosa Ejemplo', { bitrix_id: 'b9' })],
      bitrix_sin_usuario: [
        { bitrix_id: 'b1', nombre: 'Ána  ejemplo', correo: null, cargo: null, fichas: 4, persona: null, correo_ya_es: null },
        { bitrix_id: 'b2', nombre: 'Luis Ejemplo', correo: null, cargo: null, fichas: 0, persona: null, correo_ya_es: null },
        { bitrix_id: 'b3', nombre: 'Otro Nombre', correo: 'b@x', cargo: null, fichas: 1, persona: null, correo_ya_es: 'b' },
        { bitrix_id: 'b4', nombre: 'Rosa Ejemplo', correo: null, cargo: null, fichas: 0, persona: null, correo_ya_es: null },
      ],
    })
    const xs = repetidos(r, [], null)
    expect(xs.map((x) => x.clave)).toEqual(['bitrix:b1', 'bitrix:b3'])
  })
  it('la ficha suelta con el nombre de alguien con usuario', () => {
    const conUsuario = per('u:1', 'Anabel Inventada', { user_id: '1', persona_id: 'p1' })
    const suelta = per('p:p2', 'Anabel Inventada', { persona_id: 'p2' })
    const xs = repetidos(reparto(), [conUsuario, suelta, per('p:p3', 'Nadie Igual', { persona_id: 'p3' })], null)
    expect(xs).toEqual([{ tipo: 'ficha', clave: 'ficha:p2', persona_id: 'p2', nombre: 'Anabel Inventada', a: conUsuario }])
  })
  it('sin nada repetido, ningún paso', () => expect(repetidos(reparto({ usuarios: [usu('a', 'Uno')] }), [], 'a')).toEqual([]))
})

describe('lo que se lee', () => {
  it('el nombre, como lo normaliza la base', () => expect(nombreNorma('  Ána-Belén  Ñandú ')).toBe('ana belen nandu'))
  it('el recuento', () => expect(recuentoDe({ tareas: 1, fichas: 12, clientes: 0 })).toBe('1 tarea abierta, 12 fichas y 0 clientes'))
})
