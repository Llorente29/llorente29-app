// tests/unit/modules/personal/lse1bEmpresa.test.ts
//
// LSE1b · Qué entra en lo que se ve con una empresa abierta.

import { describe, expect, it } from 'vitest'
import { FOLVY, SUMIED, deLaEmpresa } from '@/modules/personal/laboral/productoLaboral'

describe('deLaEmpresa', () => {
  it('en Folvy entra todo', () => {
    expect(deLaEmpresa('otra', FOLVY)).toBe(true)
    expect(deLaEmpresa(null, FOLVY)).toBe(true)
  })

  it('con varias empresas, solo lo de la abierta; lo que no tiene empresa va al aviso', () => {
    const p = { ...SUMIED, empresaId: 'a', unaEmpresa: false }
    expect(deLaEmpresa('a', p)).toBe(true)
    expect(deLaEmpresa('b', p)).toBe(false)
    expect(deLaEmpresa(null, p)).toBe(false)
  })

  it('con una sola empresa, quien no la tiene puesta no desaparece', () => {
    const p = { ...SUMIED, empresaId: 'a', unaEmpresa: true }
    expect(deLaEmpresa(undefined, p)).toBe(true)
    expect(deLaEmpresa('b', p)).toBe(false)
  })
})
