import { describe, expect, it } from 'vitest'
import { aCentimos, contarEstados, filtrar, filtroAUrl, filtroDeUrl, FILTRO_VACIO, importeQueManda, marcarLasQueSeVen, noCuadra, sumar, type FilaCobro } from '@/modules/conta/gestoria/g05/filtroCobro'

const f = (o: Partial<FilaCobro> & { clave: string }): FilaCobro => ({ partyId: o.clave, cliente: o.clave, nif: null, codigo: null, tipo: null, conceptos: [], sumiedCent: 0, gcCent: null, baseCent: 0, ivaCent: 0, estados: ['igual'], ...o })
const filas = [
  f({ clave: 'a', cliente: 'Ángela Pérez', nif: 'X1234567A', tipo: 'self_employed', conceptos: ['Gestoría mensual'], sumiedCent: 6050, gcCent: 6050, baseCent: 5000, ivaCent: 1050 }),
  f({ clave: 'b', cliente: 'Bar Uno SL', tipo: 'company', conceptos: ['Nóminas'], sumiedCent: 12100, gcCent: 12000, estados: ['cambios', 'no_cuadra'] }),
  f({ clave: 'c', cliente: 'Carlos', sumiedCent: 3000, estados: ['nuevo', 'aviso'], baseCent: 2479, ivaCent: 521 }),
]

describe('filtroCobro', () => {
  it('céntimos', () => { expect(aCentimos('12,50')).toBe(1250); expect(aCentimos('')).toBeNull(); expect(aCentimos('x')).toBeNull() })
  it('busca sin tildes y por NIF', () => {
    expect(filtrar(filas, { ...FILTRO_VACIO, q: 'angela' }).map((x) => x.clave)).toEqual(['a'])
    expect(filtrar(filas, { ...FILTRO_VACIO, q: 'x1234' }).map((x) => x.clave)).toEqual(['a'])
  })
  it('concepto, tipo, importe (manda GoCardless) y estado', () => {
    expect(filtrar(filas, { ...FILTRO_VACIO, concepto: 'nomina' }).map((x) => x.clave)).toEqual(['b'])
    expect(filtrar(filas, { ...FILTRO_VACIO, tipo: 'company' }).map((x) => x.clave)).toEqual(['b'])
    expect(filtrar(filas, { ...FILTRO_VACIO, desde: '120', hasta: '120' }).map((x) => x.clave)).toEqual(['b'])
    expect(filtrar(filas, { ...FILTRO_VACIO, estados: ['nuevo', 'no_cuadra'] }).map((x) => x.clave)).toEqual(['b', 'c'])
  })
  it('cuenta estados', () => { expect(contarEstados(filas)).toEqual({ igual: 1, cambios: 1, nuevo: 1, aviso: 1, frena: 0, no_cuadra: 1, repetido: 0 }) })
  it('marcar las que se ven no marca las bloqueadas', () => {
    const s = marcarLasQueSeVen(new Set(), filas, true)
    expect([...s].sort()).toEqual(['a', 'c'])
    expect([...marcarLasQueSeVen(s, [filas[0]], false)]).toEqual(['c'])
  })
  it('suma al céntimo con lo que queda fuera', () => {
    const r = sumar(filas, new Set(['a', 'c']))
    expect(r).toEqual({ marcadas: 2, total: 3, totalCent: 6050 + 3000, baseCent: 7479, ivaCent: 1571, fueraCent: 12000 })
  })
  it('la URL va y vuelve', () => {
    const fl = { ...FILTRO_VACIO, q: 'bar', tipo: 'company' as const, desde: '10', estados: ['frena' as const, 'igual' as const] }
    expect(filtroDeUrl(new URLSearchParams(filtroAUrl(fl)))).toEqual(fl)
    expect(filtroDeUrl(new URLSearchParams('est=raro,frena')).estados).toEqual(['frena'])
  })
  it('un trabajo extra no descuadra: GoCardless solo lleva la cuota, y lo que manda es la cuota más el extra', () => {
    const x = f({ clave: 'd', sumiedCent: 14220, gcCent: 12100, extrasCent: 2120 })
    expect(noCuadra(x)).toBe(false); expect(importeQueManda(x)).toBe(14220)
    expect([...marcarLasQueSeVen(new Set(), [x], true)]).toEqual(['d'])
    expect(noCuadra({ ...x, gcCent: 12000 })).toBe(true)
  })
})
