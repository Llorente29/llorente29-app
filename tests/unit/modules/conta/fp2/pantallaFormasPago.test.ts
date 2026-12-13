// tests/unit/modules/conta/fp2/pantallaFormasPago.test.ts
//
// FP2 · Las piezas puras de la pantalla rehecha de Ajustes › Formas de pago y TPV (src/modules/conta/lib/formasPago.ts):
// dónde se configura cada forma, las que aún no están aparte, lo que sale en la vista previa del aviso y el IBAN.
// Los textos de detalle son los que devuelve conta_formas_pago (20261213T0805_fp1_formas_de_pago.sql).
import { describe, expect, it } from 'vitest'
import { dondeSeConfigura, finalIban, formasDelAviso, leerCatalogo, resumenUso, separarFormas } from '@/modules/conta/lib/formasPago'

const fila = (forma: string, estado: string, orden: number, extra: Record<string, unknown> = {}) => ({
  forma, estado, nombre: forma, que: '', detalle: '', proveedor: null, encendida: estado === 'lista' || estado === 'a_mano', en_aviso: false, orden, decidido: null, ...extra,
})

const catalogo = leerCatalogo({ formas: [
  fila('domiciliacion', 'lista', 1, { detalle: 'Con remesas de recibos de tu banco.' }),
  fila('transferencia', 'lista', 2, { en_aviso: true, detalle: 'Al IBAN acabado en 0000. Sumied la casa con el banco por la referencia.' }),
  fila('tarjeta', 'pruebas', 3, { encendida: true, en_aviso: true }),
  fila('bizum', 'lista', 4, { en_aviso: true }),
  fila('apple_google', 'sin_hacer', 5),
  fila('bizum_numero', 'sin_hacer', 6),
  fila('efectivo', 'a_mano', 7),
  fila('paypal', 'sin_hacer', 8),
  fila('plazos', 'sin_hacer', 9),
] })

describe('FP2 · pantalla de formas de pago', () => {
  it('tarjeta y Bizum se configuran en la pasarela; transferencia y domiciliación, en Bancos; lo demás, en ningún sitio', () => {
    expect(catalogo.map((f) => dondeSeConfigura(f))).toEqual(['bancos', 'bancos', 'pasarela', 'pasarela', null, null, null, null, null])
  })

  it('separa las que existen de las que aún no están, sin perder ninguna', () => {
    const { disponibles, pronto } = separarFormas(catalogo)
    expect(disponibles.map((f) => f.forma)).toEqual(['domiciliacion', 'transferencia', 'tarjeta', 'bizum', 'efectivo'])
    expect(pronto.map((f) => f.forma)).toEqual(['apple_google', 'bizum_numero', 'paypal', 'plazos'])
    expect(disponibles.length + pronto.length).toBe(catalogo.length)
    expect(resumenUso(catalogo)).toBe('5 de 5 en uso')
  })

  it('la vista previa del aviso solo enseña lo que está en el aviso y funciona de verdad (la tarjeta en pruebas, no)', () => {
    expect(formasDelAviso(catalogo).map((f) => f.forma)).toEqual(['transferencia', 'bizum'])
  })

  it('saca las 4 últimas cifras del IBAN del detalle de la transferencia, o nada', () => {
    expect(finalIban(catalogo)).toBe('0000')
    expect(finalIban(leerCatalogo({ formas: [fila('transferencia', 'falta', 2, { detalle: 'Pon el IBAN de tu banco en Bancos.' })] }))).toBeNull()
  })
})
