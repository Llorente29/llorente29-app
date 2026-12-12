// tests/unit/modules/conta/crm/volver.test.ts
//
// CRM11 · «Volver a Sumied» y «Tu forma de verlo» del marco propio del CRM.
import { describe, expect, it } from 'vitest'
import { aDondeVolver, esDelCrm } from '@/modules/conta/crm/piel/volver'
import { FORMA_DE_FABRICA, formaGuardada } from '@/modules/conta/crm/piel/forma'

describe('Volver a Sumied', () => {
  it('reconoce las direcciones del CRM', () => {
    expect(esDelCrm('/conta/crm')).toBe(true)
    expect(esDelCrm('/conta/crm/equipo')).toBe(true)
    expect(esDelCrm('/conta/crmx')).toBe(false)
    expect(esDelCrm('/conta/inicio')).toBe(false)
  })
  it('vuelve a la última pantalla de Sumied, con su consulta', () => {
    expect(aDondeVolver('/conta/mayor?cuenta=430', '/conta/inicio')).toBe('/conta/mayor?cuenta=430')
  })
  it('sin pantalla apuntada, o si la apuntada es del CRM o de fuera, a la de entrada', () => {
    expect(aDondeVolver(null, '/conta/inicio')).toBe('/conta/inicio')
    expect(aDondeVolver('/conta/crm/tareas', '/conta/inicio')).toBe('/conta/inicio')
    expect(aDondeVolver('https://otro.sitio/', '/conta/inicio')).toBe('/conta/inicio')
  })
})

describe('Tu forma de verlo', () => {
  it('sin nada guardado, o roto, la de fábrica: cómodo y claro', () => {
    expect(formaGuardada(null)).toEqual(FORMA_DE_FABRICA)
    expect(formaGuardada('{roto')).toEqual(FORMA_DE_FABRICA)
    expect(FORMA_DE_FABRICA).toEqual({ densidad: 'comodo', tema: 'claro' })
  })
  it('lee lo guardado campo a campo y descarta lo que no vale', () => {
    expect(formaGuardada('{"densidad":"compacto","tema":"oscuro"}')).toEqual({ densidad: 'compacto', tema: 'oscuro' })
    expect(formaGuardada('{"densidad":"enorme","tema":"oscuro"}')).toEqual({ densidad: 'comodo', tema: 'oscuro' })
  })
})
