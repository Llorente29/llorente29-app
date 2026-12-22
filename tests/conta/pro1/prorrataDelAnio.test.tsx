// PRO1 (22/12) · La tarjeta «Prorrata de 2031» del 303: cada desglose suma su cifra a la vista (norma de cifras, 21/12). Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { VistaProrrata } from '../../../src/modules/conta/impuestos/ProrrataDelAnio'
import { aProrrataDelAnio, claveFormulario } from '../../../src/modules/conta/services/prorrataService'

const DE = { aplica: true, tipo: 'G', provisional: 60, de: 'la de Parámetros', definitiva: null, con_derecho: 1500, sin_derecho: 800, al_cero: 800, propuesta: 66, recibidas: 3, iva: 87.33, deducido: 52.4, cerrado: false }
const ver = (o: object = {}, trimestre = '4T') => renderToStaticMarkup(<VistaProrrata p={aProrrataDelAnio({ ...DE, ...o })!} ejercicio={2031} trimestre={trimestre} />)
const cifras = (h: string) => [...h.matchAll(/<td class="s-cifra">([^<]+)<\/td>/g)].map((m) => Number(m[1].replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.')))

describe('la tarjeta de la prorrata', () => {
  it('los desgloses suman: 87,33 − 34,93 = 52,40 y 1.500 + 800 = 2.300', () => {
    const c = cifras(ver())
    expect(c).toEqual([87.33, -34.93, 52.4, 1500, 800, 2300])
  })
  it('dice de qué recibidas, el % provisional y la propuesta', () => {
    const h = ver()
    expect(h).toContain('I.V.A. de 3 recibidas')
    expect(h).toContain('General: todas las del año')
    expect(h).toContain('Se deduce (60 % provisional)')
    expect(h).toContain('la definitiva es el <b>66 %</b>')
    expect(h).toContain('van al 0 % sin decir por qué')
  })
  it('el formulario se rehace al llegar lo guardado (guardar dos veces no borra la definitiva) y al cambiar de empresa o de año', () => {
    const p = (o: object = {}) => aProrrataDelAnio({ ...DE, ...o })!
    const k = claveFormulario('e/2031', p())
    expect(claveFormulario('e/2031', p())).toBe(k)
    for (const x of [{ definitiva: 66 }, { tipo: 'E' }, { provisional: 50, de: 'puesta para 2031' }]) expect(claveFormulario('e/2031', p(x))).not.toBe(k)
    expect(claveFormulario('e/2032', p())).not.toBe(k)
  })
  it('especial, una sola, sin ventas y a mitad de año', () => {
    const h = ver({ tipo: 'E', recibidas: 1, con_derecho: 0, sin_derecho: 0, al_cero: 0, propuesta: null }, '2T')
    expect(h).toContain('I.V.A. de 1 recibida<')
    expect(h).toContain('Especial: solo las que llevan «Prorrata I.V.A.»')
    expect(h).toContain('no hay definitiva que proponer')
    expect(h).toContain('Ventas de 2031 hasta hoy')
    expect(h).not.toContain('sin decir por qué')
  })
})
