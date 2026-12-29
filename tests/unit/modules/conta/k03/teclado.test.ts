// tests/unit/modules/conta/k03/teclado.test.ts
//
// K03 · El teclado común (nucleo/teclado.ts).

import { describe, expect, it } from 'vitest'
import { teclaDelMarco, VUELTA_F8 } from '@/modules/conta/nucleo/teclado'

describe('K03 · el teclado común', () => {
  const ctx = { cuenta: null as string | null, pathname: '/conta/documentos', enElMarco: false }
  it('F5 con cuenta elegida: su mayor; sin cuenta, nada (y no recarga); con Ctrl o Mayúsculas, del navegador', () => {
    expect(teclaDelMarco({ key: 'F5' }, { ...ctx, cuenta: '40000007' })).toEqual({ que: 'mayor', cuenta: '40000007' })
    expect(teclaDelMarco({ key: 'F5' }, ctx)).toEqual({ que: 'nada' })
    expect(teclaDelMarco({ key: 'F5', ctrlKey: true }, ctx)).toBeNull()
    expect(teclaDelMarco({ key: 'F5', shiftKey: true }, ctx)).toBeNull()
  })
  it('F4 busca, salvo que la pantalla la haya cogido (la casilla de una cuenta)', () => {
    expect(teclaDelMarco({ key: 'F4' }, ctx)).toEqual({ que: 'buscar' })
    expect(teclaDelMarco({ key: 'F4', defaultPrevented: true }, ctx)).toBeNull()
  })
  it('F8 da la vuelta a las tres clases de documento nuevo; fuera de ellas, nada', () => {
    // K05: la emitida de F8 es la de contabilizar a mano (ventas/facturas/a-mano), no la de emitir de Facturación.
    expect(VUELTA_F8).toEqual(['documentos/nueva', 'ventas/facturas/a-mano', 'libros/diario/nuevo'])
    expect(teclaDelMarco({ key: 'F8' }, { ...ctx, pathname: '/conta/documentos/nueva' })).toEqual({ que: 'clase', a: 'ventas/facturas/a-mano' })
    expect(teclaDelMarco({ key: 'F8' }, { ...ctx, pathname: '/conta/libros/diario/nuevo' })).toEqual({ que: 'clase', a: 'documentos/nueva' })
    expect(teclaDelMarco({ key: 'F8' }, ctx)).toBeNull()
  })
  it('Esc desde el marco vuelve a la pantalla; desde la pantalla, es de la pantalla', () => {
    expect(teclaDelMarco({ key: 'Escape' }, { ...ctx, enElMarco: true })).toEqual({ que: 'volver' })
    expect(teclaDelMarco({ key: 'Escape' }, ctx)).toBeNull()
  })
  it('Alt Av Pág y Alt Re Pág, la pestaña siguiente y la anterior', () => {
    expect(teclaDelMarco({ key: 'PageDown', altKey: true }, ctx)).toEqual({ que: 'pestana', paso: 1 })
    expect(teclaDelMarco({ key: 'PageUp', altKey: true }, ctx)).toEqual({ que: 'pestana', paso: -1 })
    expect(teclaDelMarco({ key: 'PageDown' }, ctx)).toBeNull()
  })
  it('Intro no se toca aquí (va con la ficha, K04)', () => {
    expect(teclaDelMarco({ key: 'Enter' }, ctx)).toBeNull()
  })
})
