// tests/unit/modules/conta/d2recibidas/ficha.test.ts
//
// D2 · La ficha de recibida con la piel nueva: lo leído del PDF en verde, lo propuesto a trazos, los totales del asiento
// que se genera y la bandeja.

import { describe, expect, it } from 'vitest'
import { bandeja, gastoPropuesto, leidoDe, totalesDelAsiento } from '@/modules/conta/piel/recibidas/ficha'

describe('D2 · de dónde viene cada casilla', () => {
  it('«PDF» y «por NIF» son leídos; «de su ficha» y «Sumied», no', () => {
    expect(leidoDe('PDF')).toBe('leido')
    expect(leidoDe('por NIF')).toBe('leido')
    expect(leidoDe('de su ficha')).toBeUndefined()
    expect(leidoDe('Sumied')).toBeUndefined()
    expect(leidoDe(undefined)).toBeUndefined()
  })
  it('la cuenta de gasto propuesta, a trazos solo mientras nadie la toca y la factura se escribe', () => {
    expect(gastoPropuesto({ escribir: true, cuenta: '62900003', propuesta: '62900003', tocada: false })).toBe('propuesto')
    expect(gastoPropuesto({ escribir: true, cuenta: '62900003', propuesta: '62900003', tocada: true })).toBeUndefined()
    expect(gastoPropuesto({ escribir: true, cuenta: '62800000', propuesta: '62900003', tocada: false })).toBeUndefined()
    expect(gastoPropuesto({ escribir: false, cuenta: '62900003', propuesta: '62900003', tocada: false })).toBeUndefined()
    expect(gastoPropuesto({ escribir: true, cuenta: '', propuesta: null, tocada: false })).toBeUndefined()
  })
})

describe('D2 · el asiento que se genera', () => {
  it('suma el debe y el haber de lo que se ve, y el descuadre (0 si cuadra)', () => {
    const l = (lado: 'debe' | 'haber', importe: number) => ({ cuenta: 'x', nombre: '', concepto: '', lado, importe })
    expect(totalesDelAsiento([{ titulo: 'Factura', lineas: [l('debe', 40), l('debe', 8.4), l('haber', 48.4)] }])).toEqual({ debe: 48.4, haber: 48.4, descuadre: 0 })
    expect(totalesDelAsiento([{ titulo: 'Factura', lineas: [l('debe', 40), l('haber', 48.4)] }]).descuadre).toBe(8.4)
    expect(totalesDelAsiento([{ titulo: 'Factura', lineas: [l('debe', 0.1), l('debe', 0.2), l('haber', 0.3)] }]).descuadre).toBe(0)
  })
})

describe('D2 · la bandeja', () => {
  it('«2 / 10» con sus vecinas; fuera de la cola, sin bandeja', () => {
    const ids = ['a', 'b', 'c']
    expect(bandeja(ids, 'b')).toEqual({ pos: 2, total: 3, antes: 'a', despues: 'c' })
    expect(bandeja(ids, 'a')).toEqual({ pos: 1, total: 3, antes: null, despues: 'b' })
    expect(bandeja(ids, 'c').despues).toBeNull()
    expect(bandeja(ids, 'z')).toEqual({ pos: null, total: 3, antes: null, despues: null })
  })
})
