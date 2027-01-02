// CTL1 · Lo que dice la pantalla de lo que falta.
import { describe, expect, it } from 'vitest'
import { controlParado, enGmail, ficherosDe, grupoDe, porqueDelCorreo, totales } from '../../../src/modules/conta/automatizacion/porQueFalta'

describe('CTL1 · la lista de lo que falta', () => {
  it('cuenta por grupos con los totales de la base', () => {
    expect(totales({ hay: true, cuentas: { completo: 40, 'falta:sin_cliente': 3, 'falta:adjuntos': 2, 'falta:automatico': 7, otros: 1, mirando: 1, cerrado: 9 } })).toEqual({ bien: 40, faltan: 5, aparte: 7, otros: 1, curso: 1 })
  })
  it('un motivo que no conoce no se esconde', () => {
    expect(grupoDe({ estado: 'falta', motivo: 'algo_nuevo' })).toBe('faltan')
    expect(porqueDelCorreo({ motivo: 'algo_nuevo' })).toMatch(/no se ha podido/)
  })
  it('dice el porqué de cada fichero y calla las firmas y lo copiado', () => {
    expect(ficherosDe({ motivo: 'adjuntos', adjuntos: [{ n: 'a.pdf', e: 'copiado' }, { n: 'firma.png', e: 'logo', m: 'logo' }, { n: 'c.zip', e: 'a_mano', m: 'zip_clave' }, { n: 'x.pdf', e: 'falta', m: 'sin_cliente' }] }))
      .toEqual(['c.zip (tiene contraseña: está en Drive, pero hay que abrirlo a mano)', 'x.pdf'])
  })
  it('avisa si el control está parado', () => {
    const ahora = new Date('2027-01-02T10:00:00Z')
    expect(controlParado({ hay: true, activa: true, mirado_at: null }, ahora)).toBe(true)
    expect(controlParado({ hay: true, activa: true, mirado_at: '2027-01-02T09:30:00Z' }, ahora)).toBe(false)
  })
  it('el enlace abre el correo en su buzón', () => {
    expect(enGmail({ gmail_id: 'abc', en: 'contacto@despachoinventado.example' })).toBe('https://mail.google.com/mail/?authuser=contacto%40despachoinventado.example#all/abc')
  })
})
