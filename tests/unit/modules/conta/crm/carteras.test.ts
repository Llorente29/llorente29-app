// CAR2 · Las cuentas y las frases de la pestaña «Carteras» (con gente inventada).
import { describe, expect, it } from 'vitest'
import {
  areasDeCartera, avisoSinUsuario, buscarClientes, cuadre, fraseTitular, porArea, porSugerida, previaDeTitular, totalesDeArea,
  type Cartera, type Carteras,
} from '../../../../../src/modules/conta/crm/equipo/carteras'
import { pestanaDeLaDireccion } from '../../../../../src/modules/conta/crm/equipo/organigrama'

const c = (nombre: string, extra: Partial<Cartera> = {}): Cartera => ({
  id: nombre, nombre, area: 'contable', orden: 1, lleva_general: true, titular: null, suplente: null,
  clientes: 0, no_activos: 0, sociedades: 0, cobro_mes: 0, a_la_espera: 0, excepciones: 0, ...extra,
})

describe('CAR2 · carteras', () => {
  it('cuadra a la vista: activos = cada cartera + los sin cartera', () => {
    expect(cuadre(10, [c('Roble', { clientes: 6 }), c('Olivo', { clientes: 3 })], 1)).toBe('10 clientes activos = 6 Roble + 3 Olivo + 1 sin cartera')
    expect(cuadre(1, [c('Roble', { clientes: 1 })], 0)).toBe('1 cliente activo = 1 Roble')
  })

  it('agrupa por área y suma el total sin decimales sueltos', () => {
    const d = { activos: 3, carteras: [c('Roble'), c('Laboral', { area: 'laboral' })], sin_cartera: [{ area: 'contable', clientes: 3 }] } as unknown as Carteras
    expect(porArea(d).map((x) => [x.area, x.sinCartera])).toEqual([['contable', 3], ['laboral', 0]])
    expect(totalesDeArea([c('a', { cobro_mes: 0.1, clientes: 1 }), c('b', { cobro_mes: 0.2, clientes: 2 })])).toEqual({ clientes: 3, sociedades: 0, cobro: 0.3 })
  })

  it('el general solo lo toca la cartera del área del general que lo lleva', () => {
    expect(areasDeCartera(c('a'), 'contable')).toEqual(['contable', 'general'])
    expect(areasDeCartera(c('a', { lleva_general: false }), 'contable')).toEqual(['contable'])
    expect(areasDeCartera(c('a', { area: 'renta' }), 'contable')).toEqual(['renta'])
  })

  it('las excepciones son respecto a la persona nueva, como en la base', () => {
    const aMano = [
      { party_id: 'p1', area: 'contable', persona_id: 'otra', user_id: 'u9' },
      { party_id: 'p1', area: 'general', persona_id: 'otra', user_id: 'u9' },
      { party_id: 'p2', area: 'general', persona_id: null, user_id: 'u9' },
      { party_id: 'p3', area: 'contable', persona_id: 'nueva', user_id: null },
      { party_id: 'p3', area: 'renta', persona_id: 'otra', user_id: null },
    ]
    const areas = ['contable', 'general']
    expect(previaDeTitular(['p1', 'p2', 'p3'], areas, aMano, { personaId: 'nueva', userId: null }, false)).toEqual({ clientes: 3, excepciones: 1, enParte: 1 })
    expect(previaDeTitular(['p1', 'p2', 'p3'], areas, aMano, { personaId: 'x', userId: 'u9' }, false)).toEqual({ clientes: 3, excepciones: 0, enParte: 1 })
    expect(previaDeTitular(['p1', 'p2', 'p3'], areas, aMano, { personaId: 'nueva', userId: null }, true)).toEqual({ clientes: 3, excepciones: 0, enParte: 0 })
  })

  it('la frase de antes de confirmar', () => {
    expect(fraseTitular('Olivo', 'Ana Prueba', { nombre: 'Luis Ejemplo', conUsuario: true }, { clientes: 82, excepciones: 3, enParte: 0 }))
      .toBe('79 clientes de Olivo pasan de Ana Prueba a Luis Ejemplo. 3 tienen otra persona puesta a mano y no cambian.')
    expect(fraseTitular('Olivo', null, { nombre: 'Luis Ejemplo', conUsuario: false }, { clientes: 1, excepciones: 0, enParte: 0 }))
      .toBe('1 cliente de Olivo pasa a Luis Ejemplo. Quedan a la espera: Luis Ejemplo no tiene usuario en Sumied.')
    expect(fraseTitular('Olivo', 'Ana Prueba', null, { clientes: 2, excepciones: 0, enParte: 0 }))
      .toBe('Olivo se queda sin titular. 2 clientes siguen con quien estaban.')
  })

  it('avisa de las carteras cuyo titular no tiene usuario', () => {
    const t = { persona_id: 'p', nombre: 'Ana Prueba', user_id: null, con_usuario: false }
    expect(avisoSinUsuario([c('Roble')])).toBeNull()
    expect(avisoSinUsuario([c('Olivo', { titular: t })])).toBe('Olivo está preparada: empezará a mandar cuando su titular tenga usuario en Sumied.')
    expect(avisoSinUsuario([c('Roble', { titular: t }), c('Olivo', { titular: t }), c('Tilo', { titular: t })]))
      .toBe('Roble, Olivo y Tilo están preparadas: empezarán a mandar cuando sus titulares tengan usuario en Sumied.')
  })

  it('buscar sin tildes y «Poner los N» por cartera sugerida', () => {
    const x = (party_id: string, sugerida: string | null, nombre = 'Panadería Ficticia') => ({ party_id, sugerida, nombre, nif: null, estado: 'activo', cobro_mes: null, sociedad: false })
    expect(buscarClientes([x('1', null)], 'panaderia')).toHaveLength(1)
    expect(porSugerida([x('1', 'a'), x('2', 'b'), x('3', 'a'), x('4', null)])).toEqual([{ cartera: 'a', parties: ['1', '3'] }, { cartera: 'b', parties: ['2'] }])
  })

  it('la dirección abre la pestaña', () => {
    expect(pestanaDeLaDireccion('?pestana=carteras&cartera=x').pestana).toBe('carteras')
  })
})
