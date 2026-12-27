import { describe, expect, it } from 'vitest'
import { portalApagado } from '@/modules/personal/laboral/portalApagado'

describe('POR1a · portal apagado', () => {
  it('en Sumied con una cuenta con marca, apagado', () => {
    expect(portalApagado(true, { product_brand: 'sumied' })).toBe(true)
    expect(portalApagado(true, { product_brand: 'contabilidad' })).toBe(true)
  })
  it('en Sumied, mientras no se ha leído la cuenta, apagado', () => {
    expect(portalApagado(true, null)).toBe(true)
  })
  it('en Folvy, o en una cuenta sin marca, como siempre', () => {
    expect(portalApagado(false, { product_brand: 'sumied' })).toBe(false)
    expect(portalApagado(false, null)).toBe(false)
    expect(portalApagado(true, { product_brand: null })).toBe(false)
  })
})
