import { describe, expect, it } from 'vitest'
import { buscarPorCodigoYNombre, elegidoPorCodigo, filasDeIva } from '@/modules/conta/nucleo/recibida/k13'

describe('K13 · las filas del IVA crecen', () => {
  it('empieza con dos filas (cuatro huecos)', () => {
    expect(filasDeIva(0)).toBe(2)
    expect(filasDeIva(1)).toBe(2)
    expect(filasDeIva(2)).toBe(2)
    expect(filasDeIva(3)).toBe(2)
  })
  it('al usar el último hueco libre sale otra fila vacía, sin límite', () => {
    expect(filasDeIva(4)).toBe(3)
    expect(filasDeIva(5)).toBe(3)
    expect(filasDeIva(6)).toBe(4)
    expect(filasDeIva(11)).toBe(6)
    // Siempre queda al menos un hueco libre.
    for (let n = 0; n < 30; n++) expect(filasDeIva(n) * 2).toBeGreaterThan(n)
  })
})

describe('K13 · el código corto', () => {
  const locales = [
    { id: 'a', nombre: 'Alcalá', codigo: '001' },
    { id: 'b', nombre: 'Carabanchel', codigo: '002' },
    { id: 'c', nombre: 'Sin código', codigo: null },
  ]
  const marcas = [
    { id: 'm', nombre: 'Milanesa de Prueba', codigo: 'MIL' },
    { id: 'n', nombre: 'Ñandú', codigo: 'NAN' },
    { id: 'p', nombre: 'Pollos Mil', codigo: 'POL' },
  ]
  it('con Intro, el código exacto elige, sin mirar mayúsculas ni espacios', () => {
    expect(elegidoPorCodigo(locales, '002')?.id).toBe('b')
    expect(elegidoPorCodigo(marcas, ' mil ')?.id).toBe('m')
    expect(elegidoPorCodigo(marcas, 'MI')).toBeNull()
    expect(elegidoPorCodigo(locales, '')).toBeNull()
  })
  it('la lupa busca por código y por nombre, primero los del código y sin acentos', () => {
    expect(buscarPorCodigoYNombre(marcas, 'mil').map((x) => x.id)).toEqual(['m', 'p'])
    expect(buscarPorCodigoYNombre(marcas, 'nandu').map((x) => x.id)).toEqual(['n'])
    expect(buscarPorCodigoYNombre(locales, 'alca').map((x) => x.id)).toEqual(['a'])
    expect(buscarPorCodigoYNombre(locales, '').map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })
})
