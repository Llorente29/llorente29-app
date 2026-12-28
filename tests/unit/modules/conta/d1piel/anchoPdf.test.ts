// tests/unit/modules/conta/d1piel/anchoPdf.test.ts
//
// D1 · El ancho del PDF al abrir una ficha.

import { describe, expect, it } from 'vitest'
import { anchoPdfAlAbrir, parteDelPdfAlAbrir } from '@/modules/conta/piel/anchoPdf'

describe('D1 · el PDF de las fichas, algo más ancho (Julio, 06/12)', () => {
  it('a 1366, 420 px (antes, 341)', () => {
    expect(anchoPdfAlAbrir(1366)).toBe(420)
  })
  it('por encima, la ficha en su ancho (1116) y el resto para el PDF', () => {
    expect(anchoPdfAlAbrir(1920)).toBe(1920 - 94 - 1116)
    expect(anchoPdfAlAbrir(1600)).toBe(420)
  })
  it('como parte de la caja, la que guarda el separador; nunca más de 0,6', () => {
    expect(parteDelPdfAlAbrir(1366)).toBeCloseTo(420 / (1366 - 94), 5)
    expect(parteDelPdfAlAbrir(800)).toBeLessThanOrEqual(0.6)
  })
})
