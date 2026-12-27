// Las piezas comunes de Laboral: iniciales, color estable y el total que es la suma de su desglose.
import { describe, expect, it } from 'vitest'
import { COLORES_AVATAR, colorDe, inicialesDe, totalDePartes } from '@/modules/conta/laboral/piezas/piezas'
import { pestanasLaboral } from '@/modules/conta/laboral/piezas/pestanas'

describe('piezas de Laboral', () => {
  it('iniciales', () => {
    expect(inicialesDe('  lucía ejemplo prueba ')).toBe('LE')
    expect(inicialesDe('Persona')).toBe('P')
    expect(inicialesDe('')).toBe('?')
  })
  it('el color es el mismo para el mismo nombre y cae en la paleta', () => {
    expect(colorDe('Lucía Ejemplo')).toBe(colorDe(' lucía ejemplo '))
    for (const n of ['A', 'Persona Inventada', 'Ñ Ü']) { expect(colorDe(n)).toBeGreaterThanOrEqual(0); expect(colorDe(n)).toBeLessThan(COLORES_AVATAR) }
  })
  it('la cifra grande es la suma del desglose', () => {
    expect(totalDePartes([{ id: 'a', texto: 'Trabajan', cantidad: 9, tono: 'ok' }, { id: 'b', texto: 'Empiezan', cantidad: 1, tono: 'sol' }, { id: 'c', texto: 'Baja', cantidad: 2, tono: 'gris' }])).toBe(12)
  })
  it('las pestañas: «Todas las empresas» solo en un despacho', () => {
    expect(pestanasLaboral(false).map((p) => p.a)).toEqual(['/conta/laboral', '/conta/laboral/nominas', '/conta/laboral/vencimientos', '/conta/laboral/alta', '/conta/laboral/importar-historial'])
    expect(pestanasLaboral(true).map((p) => p.id)).toContain('empresas')
  })
})
