// tests/unit/modules/conta/crm/borradorModelo.test.ts
//
// CRM P3 · El borrador que no se pierde (por cuenta y conversación, 30 días) y la cuenta atrás de «Deshacer envío».
import { describe, expect, it } from 'vitest'
import {
  claveBorrador, conBorrador, DESHACER_SEGUNDOS, guardarBorrador, leerBorrador, leerBorradorEntero, quedan, quitarBorrador, type Almacen,
} from '@/modules/conta/crm/borradorModelo'

function almacen(): Almacen & { datos: Map<string, string> } {
  const datos = new Map<string, string>()
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => { datos.set(k, v) },
    removeItem: (k) => { datos.delete(k) },
    key: (i) => [...datos.keys()][i] ?? null,
    get length() { return datos.size },
  }
}
const roto: Almacen = {
  getItem: () => { throw new Error('bloqueado') }, setItem: () => { throw new Error('bloqueado') },
  removeItem: () => { throw new Error('bloqueado') }, key: () => { throw new Error('bloqueado') }, length: 1,
}
const DIA = 86_400_000

describe('el borrador', () => {
  it('se guarda por cuenta y conversación y se vuelve a leer', () => {
    const a = almacen()
    expect(guardarBorrador(a, 'A', 'c1', 'Hola, te lo miro')).toBe(true)
    expect(leerBorrador(a, 'A', 'c1')).toBe('Hola, te lo miro')
    expect(leerBorrador(a, 'A', 'c2')).toBe('')
    expect(leerBorrador(a, 'B', 'c1')).toBe('')
  })

  it('en blanco no se guarda, y borra el que hubiera', () => {
    const a = almacen()
    guardarBorrador(a, 'A', 'c1', 'algo')
    expect(guardarBorrador(a, 'A', 'c1', '   \n')).toBe(false)
    expect(a.datos.has(claveBorrador('A', 'c1'))).toBe(false)
  })

  it('quitarlo al enviarse', () => {
    const a = almacen()
    guardarBorrador(a, 'A', 'c1', 'algo')
    quitarBorrador(a, 'A', 'c1')
    expect(leerBorrador(a, 'A', 'c1')).toBe('')
  })

  it('lo que no es un borrador se ignora', () => {
    const a = almacen()
    a.setItem(claveBorrador('A', 'c1'), '{roto')
    a.setItem(claveBorrador('A', 'c2'), JSON.stringify({ texto: 3 }))
    expect(leerBorrador(a, 'A', 'c1')).toBe('')
    expect(leerBorrador(a, 'A', 'c2')).toBe('')
  })

  it('sin almacén (ventana privada, datos bloqueados) no se guarda y nada falla', () => {
    expect(guardarBorrador(null, 'A', 'c1', 'x')).toBe(false)
    expect(guardarBorrador(roto, 'A', 'c1', 'x')).toBe(false)
    expect(leerBorrador(roto, 'A', 'c1')).toBe('')
    expect(() => quitarBorrador(roto, 'A', 'c1')).not.toThrow()
    expect(conBorrador(roto, 'A').size).toBe(0)
  })
})

describe('CRM P4 · el borrador con sus copias', () => {
  it('guarda y devuelve lo escrito en CC y CCO; solo con copias, también es borrador', () => {
    const a = almacen()
    guardarBorrador(a, 'A', 'c1', 'Hola', 1, { cc: 'socio@ejemplo.invalid', cco: '' })
    expect(leerBorradorEntero(a, 'A', 'c1')).toEqual({ texto: 'Hola', cc: 'socio@ejemplo.invalid', cco: '' })
    expect(guardarBorrador(a, 'A', 'c2', '', 1, { cc: '', cco: 'oculta@ejemplo.invalid' })).toBe(true)
    expect([...conBorrador(a, 'A', 1)].sort()).toEqual(['c1', 'c2'])
  })

  it('los borradores de antes (sin copias) se leen con las copias vacías', () => {
    const a = almacen()
    a.setItem(claveBorrador('A', 'c1'), JSON.stringify({ texto: 'de P3', at: 1 }))
    expect(leerBorradorEntero(a, 'A', 'c1')).toEqual({ texto: 'de P3', cc: '', cco: '' })
    expect(leerBorradorEntero(a, 'A', 'nada')).toEqual({ texto: '', cc: '', cco: '' })
  })
})

describe('qué conversaciones tienen borrador', () => {
  it('solo las de esta cuenta, y tira los de más de 30 días y los vacíos', () => {
    const a = almacen()
    const ahora = Date.parse('2026-12-17T12:00:00Z')
    guardarBorrador(a, 'A', 'c1', 'hoy', ahora)
    guardarBorrador(a, 'A', 'c2', 'hace 29 días', ahora - 29 * DIA)
    guardarBorrador(a, 'A', 'c3', 'hace 31 días', ahora - 31 * DIA)
    guardarBorrador(a, 'B', 'c4', 'otra cuenta', ahora)
    a.setItem(claveBorrador('A', 'c5'), JSON.stringify({ texto: '  ', at: ahora }))
    a.setItem('otra.cosa', 'x')
    expect([...conBorrador(a, 'A', ahora)].sort()).toEqual(['c1', 'c2'])
    expect(a.datos.has(claveBorrador('A', 'c3'))).toBe(false)
    expect(a.datos.has(claveBorrador('A', 'c5'))).toBe(false)
    expect(a.datos.has(claveBorrador('B', 'c4'))).toBe(true)
    expect(a.datos.has('otra.cosa')).toBe(true)
  })
})

describe('deshacer envío', () => {
  it('cuenta atrás de 10 s, redondeando hacia arriba y sin bajar de 0', () => {
    expect(DESHACER_SEGUNDOS).toBe(10)
    expect(quedan(1000, 1000)).toBe(10)
    expect(quedan(1000, 1100)).toBe(10)
    expect(quedan(1000, 4000)).toBe(7)
    expect(quedan(1000, 12_000)).toBe(0)
    expect(quedan(5000, 1000)).toBe(10)
  })
})
