import { describe, expect, it } from 'vitest'
import { aCentimos, enEuros, frenoDelPlan, repartir } from '@/modules/conta/facturacion/recibos/plazos'

describe('RS4 · pago a plazos', () => {
  const hoy = '2027-01-10'
  it('reparte al céntimo, con el resto en el primero y cada 30 días', () => {
    const p = repartir(13001, 3, hoy)
    expect(p.map((x) => x.cent)).toEqual([4335, 4333, 4333])
    expect(p.map((x) => x.fecha)).toEqual(['2027-01-10', '2027-02-09', '2027-03-11'])
    expect(frenoDelPlan(p, 13001, 3000, hoy)).toBeNull()
  })
  it('frena lo que la base no guardaría', () => {
    expect(frenoDelPlan(repartir(5000, 2, hoy), 5000, 3000, hoy)).toContain('al menos 30,00')
    expect(frenoDelPlan(repartir(13000, 2, hoy), 13001, 3000, hoy)).toContain('al céntimo')
    expect(frenoDelPlan([{ fecha: hoy, cent: 6500 }, { fecha: hoy, cent: 6500 }], 13000, 3000, hoy)).toContain('después del anterior')
    expect(frenoDelPlan([{ fecha: hoy, cent: 6500 }, { fecha: '2027-06-01', cent: 6500 }], 13000, 3000, hoy)).toContain('100 días')
    expect(frenoDelPlan([{ fecha: hoy, cent: null }], 13000, 3000, hoy)).toContain('importe')
  })
  it('lee importes escritos', () => {
    expect(aCentimos('43,7')).toBe(4370)
    expect(aCentimos('43.07')).toBe(4307)
    expect(aCentimos('1.000,00')).toBeNull()
    expect(enEuros(4307)).toBe('43,07')
  })
})
