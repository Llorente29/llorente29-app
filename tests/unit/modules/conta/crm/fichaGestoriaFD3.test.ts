// FD3 · Cabecera y banda de la ficha: forma jurídica en español, comprobaciones con ✓/✗ y cifras sin «—». Datos inventados.
import { describe, expect, it } from 'vitest'
import { comprobacionesBanda, formaJuridica, tituloBanda } from '@/modules/conta/crm/clientes/ficha/modeloCabecera'

describe('forma jurídica', () => {
  it('traduce lo que la base admite y calla el resto', () => {
    expect(formaJuridica('company')).toBe('Sociedad')
    expect(formaJuridica('self_employed')).toBe('Autónomo')
    expect(formaJuridica('otra_cosa')).toBeNull()
    expect(formaJuridica(null)).toBeNull()
  })
})

describe('comprobaciones de la banda', () => {
  it('todo en orden: tres ✓', () => {
    const c = comprobacionesBanda({ activas: 2, devueltos: 0, responsable: 'Ana Prueba' })
    expect(c.map((x) => x.ok)).toEqual([true, true, true])
    expect(c[0].texto).toBe('Cobro activo en GoCardless (2 suscripciones)')
  })
  it('sin cobro, con devueltos y sin responsable: tres ✗', () => {
    const c = comprobacionesBanda({ activas: 0, devueltos: 1, responsable: null })
    expect(c.map((x) => [x.ok, x.texto])).toEqual([[false, 'Sin cobro activo en GoCardless'], [false, '1 recibo devuelto'], [false, 'Sin responsable asignado']])
  })
  it('lo que aún no se ha leído no se afirma', () => {
    expect(comprobacionesBanda({ activas: null, devueltos: null, responsable: 'Ana Prueba' }).map((x) => x.id)).toEqual(['responsable'])
  })
  it('el título de la banda', () => {
    expect(tituloBanda('activo', false)).toBe('Activo')
    expect(tituloBanda('inactivo', false)).toBe('Inactivo')
    expect(tituloBanda('activo', true)).toBe('Por revisar')
  })
})
