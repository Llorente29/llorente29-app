// tests/unit/modules/conta/fp1/formasPago.test.ts
//
// FP1 · Las piezas puras de Ajustes › Pagos y TPV (src/modules/conta/lib/formasPago.ts). Los datos son los que devuelve
// conta_formas_pago en la prueba de staging (supabase/staging/sql/20261213_fp1_formas_de_pago_prueba.sql): TPV en
// pruebas, sin Stripe, efectivo a mano.
import { describe, expect, it } from 'vitest'
import { ejemploPedido, enElAviso, errorPrefijo, leerCatalogo, sePuedeAvisar, sePuedeEncender, textoEstado, tonoEstado } from '@/modules/conta/lib/formasPago'

const fila = (forma: string, estado: string, extra: Record<string, unknown> = {}) => ({
  forma, estado, nombre: forma, que: '', detalle: '', proveedor: null, encendida: estado !== 'sin_hacer', en_aviso: false, orden: 0, decidido: null, ...extra,
})

describe('FP1 · formas de pago', () => {
  it('lee el catálogo, en su orden, y no pinta a medias lo que no entiende', () => {
    const c = leerCatalogo({ formas: [fila('bizum', 'pruebas', { orden: 4 }), fila('transferencia', 'lista', { orden: 2, en_aviso: true, nombre: 'Transferencia' }),
      fila('tarjeta', 'pruebas', { orden: 3, prefijo: '7', con_tpv: true, decidido: { at: '2026-12-13T08:00:00Z', por: 'Julio' } })] })
    expect(c.map((f) => f.forma)).toEqual(['transferencia', 'tarjeta', 'bizum'])
    expect(c[1]).toMatchObject({ prefijo: '7', conTpv: true, decidido: { por: 'Julio' } })
    expect(() => leerCatalogo({ formas: [fila('cheque', 'lista')] })).toThrow('no se entiende')
    expect(() => leerCatalogo(null)).toThrow('no ha devuelto')
  })

  it('dice el estado en palabras y con su tono', () => {
    expect([textoEstado({ estado: 'lista', encendida: true }), tonoEstado({ estado: 'lista', encendida: true })]).toEqual(['Activa', 'seguro'])
    expect([textoEstado({ estado: 'pruebas', encendida: true }), tonoEstado({ estado: 'pruebas', encendida: true })]).toEqual(['En pruebas', 'duda'])
    expect([textoEstado({ estado: 'falta', encendida: true }), tonoEstado({ estado: 'falta', encendida: true })]).toEqual(['Falta algo', 'falta'])
    expect([textoEstado({ estado: 'lista', encendida: false }), tonoEstado({ estado: 'lista', encendida: false })]).toEqual(['Apagada', 'neutro'])
    expect([textoEstado({ estado: 'sin_hacer', encendida: false }), tonoEstado({ estado: 'sin_hacer', encendida: false })]).toEqual(['Aún no está', 'neutro'])
    expect(textoEstado({ estado: 'a_mano', encendida: true })).toBe('A mano')
  })

  it('solo se enciende lo que existe y solo va al aviso lo que funciona de verdad', () => {
    expect(sePuedeEncender({ estado: 'sin_hacer' })).toBe(false)
    expect(sePuedeEncender({ estado: 'falta' })).toBe(true)
    expect(sePuedeAvisar({ estado: 'pruebas', encendida: true })).toBe(false)
    expect(sePuedeAvisar({ estado: 'lista', encendida: false })).toBe(false)
    expect(sePuedeAvisar({ estado: 'lista', encendida: true })).toBe(true)
  })

  it('dice qué saldría en el aviso, y si no sale nada, lo dice', () => {
    const c = leerCatalogo({ formas: [fila('bizum', 'lista', { orden: 4, en_aviso: true, nombre: 'Bizum por enlace' }),
      fila('transferencia', 'lista', { orden: 2, en_aviso: true, nombre: 'Transferencia' }), fila('tarjeta', 'pruebas', { orden: 3, en_aviso: true, nombre: 'Tarjeta por enlace' }),
      fila('efectivo', 'a_mano', { orden: 7, en_aviso: true, nombre: 'Efectivo' })] })
    expect(enElAviso(c)).toBe('Transferencia y Bizum por enlace')
    expect(enElAviso([])).toBe('Ninguna: el aviso no sabría cómo pedir el pago.')
  })

  it('el prefijo: vacío o de 1 a 4 cifras', () => {
    expect(errorPrefijo('')).toBeNull()
    expect(errorPrefijo(' 7 ')).toBeNull()
    expect(errorPrefijo('1234')).toBeNull()
    expect(errorPrefijo('12345')).not.toBeNull()
    expect(errorPrefijo('12a')).not.toBeNull()
    expect(ejemploPedido('7')).toBe('Los pedidos de Sumied empezarán por 7: 7 + fecha y hora + 4 cifras (12 en total).')
    expect(ejemploPedido(null)).toBe('Sin prefijo: fecha y hora + 4 cifras (12 en total).')
  })
})
