// tests/unit/modules/conta/estimacion/unaSolaPantalla.test.ts
//
// AUT2 (27/12) · Un autónomo de libros tiene una sola pantalla de facturas recibidas: a dónde va cada dirección de antes, y
// que lo que cuenta el menú (12 meses) siempre se vea en la pantalla (regla 7).

import { describe, expect, it } from 'vitest'
import { anioDe, desdeDeLasRecibidas, destinoDeLaLista, rutaCorregirRecibida, rutaPapelesSueltos, rutaRecibidaDelLibro } from '@/modules/conta/estimacion/unaSolaPantalla'

const q = (s: string) => new URLSearchParams(s)
const LIBRO = '/conta/estimacion/facturas-recibidas'

describe('las direcciones de antes llevan a la del libro', () => {
  it('la lista, sin filtro y con cualquiera que no conozca', () => {
    expect(destinoDeLaLista(q(''))).toBe(LIBRO)
    expect(destinoDeLaLista(q('ver=otras&mes=2026-11'))).toBe(LIBRO)
  })
  it('lo que esperaba revisión abre lo que falta por guardar', () => {
    for (const ver of ['por-revisar', 'para-mirar', 'por-aclarar']) expect(destinoDeLaLista(q(`ver=${ver}`))).toBe(`${LIBRO}?ver=propuestas`)
  })
  it('los documentos que aún no son factura se quedan en su lista, sin vuelta sin fin', () => {
    for (const solo of [true, false]) expect(destinoDeLaLista(q(rutaPapelesSueltos(solo).split('?')[1]))).toBeNull()
  })
  it('una factura se abre en su año; el de hoy no se dice', () => {
    expect(rutaRecibidaDelLibro('f1', '2026-11-20', '2026-12-27')).toBe(`${LIBRO}?factura=f1`)
    expect(rutaRecibidaDelLibro('f1', '2024-02-01', '2026-12-27')).toBe(`${LIBRO}?factura=f1&anio=2024`)
    expect(rutaRecibidaDelLibro('f1', null, '2026-12-27')).toBe(`${LIBRO}?factura=f1`)
  })
  it('corregir lleva a la ficha de esa factura', () => {
    expect(rutaCorregirRecibida('f1')).toBe('/conta/documentos/recibidas/f1?corregir=1')
  })
})

describe('qué fechas lee la pantalla', () => {
  it('el año de la dirección solo si es un año', () => {
    expect(anioDe(q('anio=2024'), 2026)).toBe(2024)
    for (const malo of ['', 'anio=', 'anio=24', 'anio=1999', 'anio=2024x']) expect(anioDe(q(malo), 2026)).toBe(2026)
  })
  it('nunca menos que los 12 meses que cuenta el menú', () => {
    expect(desdeDeLasRecibidas(2026, '2026-12-27')).toBe('2025-12-01')
    expect(desdeDeLasRecibidas(2027, '2027-01-10')).toBe('2026-02-01')
    expect(desdeDeLasRecibidas(2027, '2027-11-10')).toBe('2026-12-01')
    expect(desdeDeLasRecibidas(2024, '2027-01-10')).toBe('2023-12-01')
  })
})
