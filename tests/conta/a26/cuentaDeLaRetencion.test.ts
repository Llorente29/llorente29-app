import { describe, expect, it } from 'vitest'
import { cuentaDeLaRetencion } from '@/modules/conta/lib/cuentaDeLaRetencion'

const codigos = new Set(['47510000', '47510001', '47510015'])
const sinEnlace = () => null

describe('A26 · la subcuenta de la retención', () => {
  it('la enlazada al tipo manda', () => {
    const enlace = (e: string, id: string, r: string) => (e === 'withholding_rate' && id === 'mod' && r === 'principal' ? '47510015' : null)
    expect(cuentaDeLaRetencion({ tipo: { id: 'mod', pgcHint: '47510001' }, enlace, codigos, hoja4751: '47510000' })).toBe('47510015')
  })
  it('sin enlace, la «Cuenta» del tipo si existe en el plan (QBO: módulos a la 47510001, como en ERP10)', () => {
    expect(cuentaDeLaRetencion({ tipo: { id: 'mod', pgcHint: '47510001' }, enlace: sinEnlace, codigos, hoja4751: '47510000' })).toBe('47510001')
  })
  it('una «Cuenta» que no está en el plan no se inventa: la primera 4751', () => {
    expect(cuentaDeLaRetencion({ tipo: { id: 'mod', pgcHint: '47519999' }, enlace: sinEnlace, codigos, hoja4751: '47510000' })).toBe('47510000')
  })
  it('una pista corta (4751) es la hoja: la primera 4751', () => {
    expect(cuentaDeLaRetencion({ tipo: { id: 'x', pgcHint: '4751' }, enlace: sinEnlace, codigos, hoja4751: '47510000' })).toBe('47510000')
  })
  it('sin tipo ni hoja, la 47510000 de siempre', () => {
    expect(cuentaDeLaRetencion({ tipo: null, enlace: sinEnlace, codigos: undefined, hoja4751: null })).toBe('47510000')
  })
})
