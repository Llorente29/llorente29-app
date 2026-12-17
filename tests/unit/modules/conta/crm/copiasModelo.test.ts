// tests/unit/modules/conta/crm/copiasModelo.test.ts
//
// CRM P4 · CC, CCO y «Responder a todos»: partir lo escrito, la dirección mala y a quién más contestar.
import { describe, expect, it } from 'vitest'
import { aTodos, deCabeceras, errorCopias, MAX_COPIAS, partirDirecciones, textoCopias } from '@/modules/conta/crm/copiasModelo'

describe('lo que se escribe en CC o CCO', () => {
  it('separado por comas, punto y coma o espacios; en minúsculas y sin repetir', () => {
    expect(partirDirecciones(' Ana@Ejemplo.invalid, luis@ejemplo.invalid;ana@ejemplo.invalid  marta@ejemplo.invalid ')).toEqual([
      'ana@ejemplo.invalid', 'luis@ejemplo.invalid', 'marta@ejemplo.invalid',
    ])
  })

  it('con nombre delante («Ana <ana@…>») se queda la dirección', () => {
    expect(partirDirecciones('<ana@ejemplo.invalid>')).toEqual(['ana@ejemplo.invalid'])
  })

  it('vacío, ninguna', () => {
    expect(partirDirecciones('')).toEqual([])
    expect(partirDirecciones(null)).toEqual([])
  })
})

describe('lo que impide mandarlas', () => {
  it('una dirección mala, con en cuál', () => {
    expect(errorCopias(['ana@ejemplo.invalid', 'ana'], [])).toBe('En CC, «ana» no es una dirección de correo.')
    expect(errorCopias([], ['luis@ejemplo'])).toBe('En CCO, «luis@ejemplo» no es una dirección de correo.')
  })

  it('más de 20', () => {
    const muchas = Array.from({ length: MAX_COPIAS + 1 }, (_, i) => `x${i}@ejemplo.invalid`)
    expect(errorCopias(muchas, [])).toBe('En CC caben como mucho 20 direcciones.')
    expect(errorCopias(muchas.slice(0, MAX_COPIAS), [])).toBeNull()
  })
})

describe('responder a todos', () => {
  it('saca las direcciones de las cabeceras, con o sin nombre', () => {
    expect(deCabeceras('Ana Inventada <ANA@ejemplo.invalid>, "Luis, el de nóminas" <luis@ejemplo.invalid>', 'ana@ejemplo.invalid')).toEqual([
      'ana@ejemplo.invalid', 'luis@ejemplo.invalid',
    ])
  })

  it('los demás del Para y el CC, sin el contacto ni nuestras direcciones', () => {
    const para = 'Despacho <despacho@ejemplo.invalid>, Marta <marta@ejemplo.invalid>'
    const cc = 'socio@ejemplo.invalid, Gestoría <altas@ejemplo.invalid>'
    expect(aTodos(para, cc, 'cliente@ejemplo.invalid', ['Despacho@ejemplo.invalid', 'altas@ejemplo.invalid', null])).toEqual([
      'marta@ejemplo.invalid', 'socio@ejemplo.invalid',
    ])
    expect(aTodos('cliente@ejemplo.invalid', null, 'Cliente@ejemplo.invalid', [])).toEqual([])
  })
})

describe('el aviso', () => {
  it('dice a cuántas personas va en copia', () => {
    expect(textoCopias([], [])).toBe('')
    expect(textoCopias(['a@x.es'], [])).toBe(', con copia a 1 persona')
    expect(textoCopias(['a@x.es'], ['b@x.es'])).toBe(', con copia a 2 personas')
  })
})
