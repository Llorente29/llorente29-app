// tests/unit/modules/conta/req1/cuadreRecargo.test.ts
//
// REQ1 · El recargo de equivalencia en lo comprobado del 303: el libro de IVA contra [170], [21] y [24]. Cifras inventadas.

import { describe, expect, it } from 'vitest'
import { cuadreLibro303, type CasillaTrimestre, type FilaLibroTrimestre } from '@/modules/conta/impuestos/trimestre'

const fila = (tax_rate: number, tax_amount: number, surcharge_amount: number, tax_base = 0): FilaLibroTrimestre => (
  { book: 'issued', tax_rate, tax_base, tax_amount, surcharge_amount, reverse_charge: false, operation_key: '01', investment_good: false })
const cs = (o: Record<string, number>): CasillaTrimestre[] =>
  Object.entries(o).map(([casilla, valor]) => ({ casilla, valor, texto: null, origen: 'calculated', motivo: null }))

describe('el recargo de equivalencia en lo comprobado del 303', () => {
  it('casa el recargo del libro con [170], [21] y [24] al céntimo', () => {
    const libro = [fila(21, 210, 52), fila(21, 21, 5.2), fila(10, 50, 7), fila(4, 8, 1)]
    const r = cuadreLibro303(libro, cs({ '03': 8, '06': 50, '09': 231, '170': 1, '21': 7, '24': 57.2 }))
    const por = (c: string) => r.find((x) => x.casilla === c)
    expect(por('24')).toMatchObject({ libro: 57.2, presentado: 57.2, casa: true })
    expect(por('21')).toMatchObject({ libro: 7, casa: true })
    expect(por('170')).toMatchObject({ libro: 1, casa: true })
  })
  it('un recargo que el 303 no lleva sale como que no casa', () => {
    const r = cuadreLibro303([fila(21, 210, 52)], cs({ '09': 210 }))
    expect(r.find((x) => x.casilla === '24')).toMatchObject({ libro: 52, presentado: 0, casa: false })
  })
  it('el recargo del tabaco (1,75 %) va a la [158], no a la [24]', () => {
    const libro = [fila(21, 210, 52, 1000), fila(21, 21, 1.75, 100)]
    const r = cuadreLibro303(libro, cs({ '09': 231, '24': 52, '158': 1.75 }))
    expect(r.find((x) => x.casilla === '24')).toMatchObject({ libro: 52, casa: true })
    expect(r.find((x) => x.casilla === '158')).toMatchObject({ libro: 1.75, casa: true })
  })
  it('sin recargo no aparecen las filas del recargo', () => {
    const r = cuadreLibro303([fila(21, 210, 0)], cs({ '09': 210 }))
    expect(r.map((x) => x.casilla)).toEqual(['09'])
  })
})
