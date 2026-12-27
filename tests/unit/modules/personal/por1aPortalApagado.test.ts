import { describe, expect, it } from 'vitest'
import { portalApagado } from '@/modules/personal/laboral/portalApagado'

describe('POR1a · portal apagado', () => {
  it('en Sumied con una cuenta con marca, apagado', () => {
    expect(portalApagado(true, 'sumied')).toBe(true)
    expect(portalApagado(true, 'contabilidad')).toBe(true)
  })
  it('en Folvy, o en una cuenta sin marca, como siempre', () => {
    expect(portalApagado(false, 'sumied')).toBe(false)
    expect(portalApagado(true, null)).toBe(false)
    expect(portalApagado(true, undefined)).toBe(false)
  })
})
