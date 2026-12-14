import { describe, expect, it } from 'vitest'
import {
  errorDeTexto, huecosDesconocidos, rellenar, textoDeSerie, textoDelAviso, TEXTOS_DE_SERIE, tonoDe, vistaPrevia,
} from '../../../../../supabase/functions/_shared/cobros/textosAviso'

describe('FP2c · textos del aviso', () => {
  it('los tonos: amable, recordando y firme', () => {
    expect([1, 2, 3].map((n) => tonoDe(n, 3))).toEqual(['amable', 'recordando', 'firme'])
    expect(tonoDe(1, 1)).toBe('amable')
    expect(tonoDe(2, 2)).toBe('firme')
  })
  it('los textos de serie son válidos (llevan {formas} y solo huecos que existen)', () => {
    for (const t of Object.values(TEXTOS_DE_SERIE)) expect(errorDeTexto(t)).toBeNull()
  })
  it('rechaza un hueco que no existe, un texto vacío y la falta de {formas}', () => {
    expect(errorDeTexto({ asunto: 'a', cuerpo: 'Hola {cliente} {formas}' })).toMatch(/\{cliente\}/)
    expect(errorDeTexto({ asunto: '', cuerpo: '{formas}' })).toMatch(/asunto/)
    expect(errorDeTexto({ asunto: 'a', cuerpo: 'Paga ya' })).toMatch(/\{formas\}/)
    expect(huecosDesconocidos('{nombre} {x} {x} {y}')).toEqual(['x', 'y'])
  })
  it('rellena los huecos y deja lo que no conoce', () => {
    expect(rellenar('Hola {nombre}, {importe} {otro}', { nombre: 'Ana', importe: '5,00 €' })).toBe('Hola Ana, 5,00 € {otro}')
  })
  it('sin texto propio, el de serie; con texto propio, el suyo', () => {
    expect(textoDelAviso({}, 2, 3)).toEqual(textoDeSerie(2, 3))
    expect(textoDelAviso({ '2': { asunto: 'A', cuerpo: 'B {formas}' } }, 2, 3).asunto).toBe('A')
    expect(textoDelAviso({ '2': { asunto: ' ', cuerpo: 'B' } }, 2, 3)).toEqual(textoDeSerie(2, 3))
  })
  it('la vista previa rellena todo con los datos de ejemplo y la empresa', () => {
    const v = vistaPrevia(textoDeSerie(1, 3), 'Mi despacho', 'con tarjeta, aquí: [enlace]')
    expect(v.asunto).toBe('Recibo pendiente de pago · Mi despacho') // FP2g · el de los modelos
    expect(v.cuerpo).toContain('con tarjeta, aquí: [enlace]')
    expect(v.cuerpo).not.toMatch(/\{[a-z_]+\}/)
  })
})
