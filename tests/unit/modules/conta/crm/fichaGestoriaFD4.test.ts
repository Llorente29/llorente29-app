// FD4 · El índice de la ficha, «Ver como», las teclas y `?s=` (definición §4.4 y §3). Datos inventados.
import { describe, it, expect, beforeEach } from 'vitest'
import { areaDeEquipo, esDeArea, numeroDePildora, seccionDeParametro, seccionDeTecla, teclaDe, visibles } from '@/modules/conta/crm/clientes/ficha/indice/modeloIndice'
import { guardarPreferenciaVerComo, leerPreferenciaVerComo } from '@/modules/conta/crm/clientes/ficha/indice/preferencia'
import { focoEnCampo } from '@/modules/conta/crm/clientes/ficha/indice/useAtajosFicha'
import type { RolFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

const todos: RolFicha[] = ['fiscal', 'laboral', 'cobros', 'renta', 'despacho', 'comercial']
const secciones = [
  { id: 'datos', roles: todos }, { id: 'contratado', roles: ['cobros', 'comercial'] as RolFicha[] }, { id: 'cobros', roles: ['cobros'] as RolFicha[] },
  { id: 'laboral', roles: ['laboral'] as RolFicha[] }, { id: 'tramites', roles: ['fiscal', 'laboral', 'renta'] as RolFicha[] },
  { id: 'personas', roles: todos }, { id: 'documentos', roles: ['fiscal', 'laboral', 'renta', 'despacho'] as RolFicha[] }, { id: 'actividad', roles: todos },
]

describe('FD4 · «Ver como»', () => {
  it('«Todo» trae todas; «Laboral» deja Laboral, Trámites, Personas, Documentos, Actividad y Datos (§4.4.7)', () => {
    expect(visibles(secciones, 'todo', new Set()).length).toBe(secciones.length)
    expect(visibles(secciones, 'laboral', new Set()).map((s) => s.id)).toEqual(['datos', 'laboral', 'tramites', 'personas', 'documentos', 'actividad'])
  })
  it('una sección de otra área pulsada se muestra, sin esconder el resto', () => {
    expect(visibles(secciones, 'laboral', new Set(['cobros'])).map((s) => s.id)).toContain('cobros')
    expect(esDeArea(['cobros'], 'laboral')).toBe(false)
  })
  it('el área de arranque sale del departamento o cargo, y sin pista es «Todo»', () => {
    expect(areaDeEquipo('Laboral')).toBe('laboral')
    expect(areaDeEquipo(null, 'Responsable de nóminas')).toBe('laboral')
    expect(areaDeEquipo('Fiscal y Contabilidad')).toBe('fiscal')
    expect(areaDeEquipo('Administración y cobros')).toBe('cobros')
    expect(areaDeEquipo('Renta')).toBe('renta')
    expect(areaDeEquipo(null, undefined, '')).toBe('todo')
    expect(areaDeEquipo('Dirección')).toBe('todo')
  })
})

describe('FD4 · teclas, píldoras y enlace profundo', () => {
  const ids = secciones.map((s) => s.id)
  it('1…9 saltan a la sección n.º; 0 a Actividad; fuera de rango, nada', () => {
    expect(seccionDeTecla('1', ids)).toBe('datos')
    expect(seccionDeTecla('4', ids)).toBe('laboral')
    expect(seccionDeTecla('0', ids)).toBe('actividad')
    expect(seccionDeTecla('0', ['datos', 'personas'])).toBe('personas')
    expect(seccionDeTecla('9', ids)).toBeNull()
    expect(seccionDeTecla('a', ids)).toBeNull()
    expect(seccionDeTecla('5', [])).toBeNull()
  })
  it('cada pestaña sabe su tecla', () => {
    expect(teclaDe('datos', ids)).toBe('1')
    expect(teclaDe('actividad', ids)).toBe('8')
    expect(teclaDe('actividad', [...ids, 'a', 'b', 'c'])).toBe('0')
  })
  it('la píldora no sale sin datos, pero la pestaña no se esconde (regla 7)', () => {
    expect(numeroDePildora(0)).toBeNull(); expect(numeroDePildora(null)).toBeNull()
    expect(numeroDePildora(14)).toBe('14'); expect(numeroDePildora(150)).toBe('99+')
  })
  it('?s= solo vale con una sección que existe', () => {
    expect(seccionDeParametro('actividad', ids)).toBe('actividad')
    expect(seccionDeParametro('inventada', ids)).toBeNull()
    expect(seccionDeParametro(null, ids)).toBeNull()
  })
})

describe('FD4 · preferencia por persona (adaptador)', () => {
  beforeEach(() => { const m = new Map<string, string>(); (globalThis as unknown as { window: unknown }).window = { localStorage: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } } })
  it('se recuerda por cuenta y por persona', () => {
    expect(leerPreferenciaVerComo('c1', 'u1')).toBeNull()
    guardarPreferenciaVerComo('c1', 'u1', 'laboral')
    expect(leerPreferenciaVerComo('c1', 'u1')).toBe('laboral')
    expect(leerPreferenciaVerComo('c1', 'u2')).toBeNull()
    expect(leerPreferenciaVerComo('c2', 'u1')).toBeNull()
  })
  it('un valor viejo o roto no se cuela', () => {
    ;(globalThis as unknown as { window: { localStorage: { setItem: (k: string, v: string) => void } } }).window.localStorage.setItem('crm.ficha.verComo.c1.u1', 'inventada')
    expect(leerPreferenciaVerComo('c1', 'u1')).toBeNull()
  })
})

describe('FD4 · foco en un campo', () => {
  it('con foco en un campo de texto no hay atajos', () => {
    expect(focoEnCampo({ tagName: 'INPUT' } as Element)).toBe(true)
    expect(focoEnCampo({ tagName: 'TEXTAREA' } as Element)).toBe(true)
    expect(focoEnCampo({ tagName: 'BUTTON' } as Element)).toBe(false)
    expect(focoEnCampo(null)).toBe(false)
  })
})
