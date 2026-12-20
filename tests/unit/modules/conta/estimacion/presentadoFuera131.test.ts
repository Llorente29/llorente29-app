// M131d2 · El 131 presentado fuera: el cuadre casilla a casilla y la comprobación de lo tecleado.
import { describe, expect, it } from 'vitest'
import { filasCuadre131 } from '@/modules/conta/estimacion/modelo131Pantalla'
import { centimos131, errorCasillas131 } from '@/modules/conta/estimacion/presentadoFuera131'
import { CASILLAS_131, type Casillas131 } from '@/modules/conta/estimacion/modulos'

const base = (): Casillas131 => ({ '01': 1250000, '02': 50000, '03': 0, '04': 0, '05': 0, '06': 0, '07': 50000, '08': 1000, '09': 10000, '10': 39000, '11': 0, '12': 0, '13': 39000, '14': 0, '15': 39000 })

describe('M131d2 · cuadre del 131 presentado fuera', () => {
  it('iguales: 15 filas y todas coinciden', () => {
    const f = filasCuadre131(base(), base())
    expect(f).toHaveLength(15)
    expect(f.map((x) => x.casilla)).toEqual([...CASILLAS_131])
    expect(f.every((x) => x.coincide && x.diferencia === 0)).toBe(true)
  })
  it('un céntimo de diferencia en la 08 se ve, con su signo', () => {
    const s = { ...base(), '08': 1001 }
    const f = filasCuadre131(base(), s).filter((x) => !x.coincide)
    expect(f).toEqual([{ casilla: '08', presentado: 1000, sumied: 1001, diferencia: 1, coincide: false }])
  })
})

describe('M131d2 · lo tecleado del justificante', () => {
  it('importes con coma, con punto de millares y con punto decimal', () => {
    expect(centimos131('1.234,56')).toBe(123456)
    expect(centimos131('1234.56')).toBe(123456)
    expect(centimos131(' 0 ')).toBe(0)
    expect(centimos131('')).toBeNull()
    expect(centimos131('abc')).toBeNull()
    expect(centimos131('12.500')).toBe(1250000)
    expect(centimos131('12,345')).toBeNull()
    expect(centimos131('1,234.56')).toBeNull()
  })
  it('la aritmética del impreso', () => {
    expect(errorCasillas131(base())).toBeNull()
    expect(errorCasillas131({ ...base(), '07': 1 })).toMatch(/07/)
    expect(errorCasillas131({ ...base(), '10': 1 })).toMatch(/10/)
    expect(errorCasillas131({ ...base(), '13': 1 })).toMatch(/13/)
    expect(errorCasillas131({ ...base(), '15': 1 })).toMatch(/15/)
  })
})
