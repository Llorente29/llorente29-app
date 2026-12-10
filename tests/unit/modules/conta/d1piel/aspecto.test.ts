// tests/unit/modules/conta/d1piel/aspecto.test.ts
//
// D1 · El interruptor «aspecto nuevo» (por persona, apagado de fábrica), la cinta plegable y el ancho del PDF al abrir.

import { describe, expect, it } from 'vitest'
import {
  CLAVE_PERFIL, DE_FABRICA, apagadoParaTodos, aspectoDeLaDireccion, lineaDelMenu, aspectoQueVale, anchoPdfAlAbrir, modoAGuardar, modoAlEntrar, parteDelPdfAlAbrir,
  saleElInterruptor, siguienteModo, type ModoCinta,
} from '@/modules/conta/piel/aspecto'

describe('D1 · el interruptor «aspecto nuevo»', () => {
  it('D6 · de fábrica, ENCENDIDO para todos: sin nada guardado, el nuevo', () => {
    expect(DE_FABRICA).toBe('nuevo')
    expect(aspectoQueVale({ direccion: null, perfil: undefined, navegador: null })).toBe('nuevo')
  })
  it('D6 · quien eligió el anterior lo sigue teniendo (en su perfil o, sin sesión, en el navegador)', () => {
    expect(aspectoQueVale({ direccion: null, perfil: 'hoy', navegador: null })).toBe('hoy')
    expect(aspectoQueVale({ direccion: null, perfil: undefined, navegador: 'hoy' })).toBe('hoy')
  })
  it('D6 · el interruptor general: el anterior para todos, diga lo que diga lo demás', () => {
    expect(apagadoParaTodos('apagado')).toBe(true)
    for (const v of [undefined, '', 'si', 'APAGADO', true, 'encendido']) expect(apagadoParaTodos(v)).toBe(false)
    expect(aspectoQueVale({ direccion: 'nuevo', perfil: 'nuevo', navegador: 'nuevo', apagado: true })).toBe('hoy')
    expect(aspectoQueVale({ direccion: null, perfil: undefined, navegador: null, apagado: true })).toBe('hoy')
  })
  it('va en el perfil de la persona (user_metadata), no en la cuenta', () => {
    expect(CLAVE_PERFIL).toBe('sumied_aspecto')
  })
  it('manda la dirección; luego el perfil; luego el navegador', () => {
    expect(aspectoQueVale({ direccion: 'nuevo', perfil: 'hoy', navegador: 'hoy' })).toBe('nuevo')
    expect(aspectoQueVale({ direccion: 'hoy', perfil: 'nuevo', navegador: 'nuevo' })).toBe('hoy')
    expect(aspectoQueVale({ direccion: null, perfil: 'nuevo', navegador: 'hoy' })).toBe('nuevo')
    expect(aspectoQueVale({ direccion: null, perfil: 'hoy', navegador: 'nuevo' })).toBe('hoy')
    expect(aspectoQueVale({ direccion: null, perfil: undefined, navegador: 'nuevo' })).toBe('nuevo')
  })
  it('lo que no se entiende, como si no estuviera', () => {
    expect(aspectoQueVale({ direccion: 'si', perfil: true, navegador: '1' })).toBe('nuevo')
    expect(aspectoDeLaDireccion('?aspecto=nuevo')).toBe('nuevo')
    expect(aspectoDeLaDireccion('?ejercicio=2026&aspecto=hoy')).toBe('hoy')
    expect(aspectoDeLaDireccion('?aspecto=NUEVO')).toBeNull()
    expect(aspectoDeLaDireccion('')).toBeNull()
  })
  it('D6 · el cambio de aspecto sale en el menú de todos; con el interruptor general, en el de nadie', () => {
    expect(saleElInterruptor({ apagado: false })).toBe(true)
    expect(saleElInterruptor({ apagado: true })).toBe(false)
  })
  it('D6 · la línea del menú: lo que hace y qué cambia, en palabras de todos los días', () => {
    expect(lineaDelMenu('nuevo')).toMatchObject({ texto: 'Volver al aspecto anterior', pasaA: 'hoy' })
    expect(lineaDelMenu('hoy')).toMatchObject({ texto: 'Usar el aspecto nuevo', pasaA: 'nuevo' })
    for (const a of ['hoy', 'nuevo'] as const) expect(lineaDelMenu(a).nota.length).toBeLessThan(90)
  })
})

describe('D1 · la cinta plegable (como Office)', () => {
  const tras = (m: ModoCinta, ...gs: Parameters<typeof siguienteModo>[1][]) => gs.reduce(siguienteModo, m)
  it('al entrar, plegada; fija si la persona la dejó fija', () => {
    expect(modoAlEntrar(null)).toBe('plegada')
    expect(modoAlEntrar('fija')).toBe('fija')
    expect(modoAlEntrar('flotando')).toBe('plegada')
  })
  it('un clic en una pestaña la despliega flotando; en la misma otra vez, la pliega', () => {
    expect(tras('plegada', { que: 'pestana', misma: true })).toBe('flotando')
    expect(tras('plegada', { que: 'pestana', misma: false })).toBe('flotando')
    expect(tras('flotando', { que: 'pestana', misma: true })).toBe('plegada')
    expect(tras('flotando', { que: 'pestana', misma: false })).toBe('flotando')
  })
  it('flotando: Esc, un clic fuera, pulsar un botón o abrir una ficha la pliegan', () => {
    for (const que of ['esc', 'fuera', 'boton', 'abrir'] as const) expect(tras('flotando', { que })).toBe('plegada')
  })
  it('fija: nada la pliega salvo Ctrl+F1, el doble clic o «Plegar la cinta»', () => {
    for (const que of ['esc', 'fuera', 'boton', 'abrir'] as const) expect(tras('fija', { que })).toBe('fija')
    expect(tras('fija', { que: 'pestana', misma: true })).toBe('fija')
    expect(tras('fija', { que: 'ctrlF1' })).toBe('plegada')
    expect(tras('fija', { que: 'doble' })).toBe('plegada')
    expect(tras('fija', { que: 'ver' })).toBe('plegada')
  })
  it('la chincheta y Ctrl+F1 la dejan fija', () => {
    expect(tras('flotando', { que: 'chincheta' })).toBe('fija')
    expect(tras('plegada', { que: 'ctrlF1' })).toBe('fija')
  })
  it('se recuerda solo si está fija (flotando es de un momento)', () => {
    expect(modoAGuardar('fija')).toBe('fija')
    expect(modoAGuardar('flotando')).toBe('plegada')
  })
})

describe('D1 · el PDF de las fichas, algo más ancho (Julio, 06/12)', () => {
  it('a 1366, 420 px (antes, 341)', () => {
    expect(anchoPdfAlAbrir(1366)).toBe(420)
  })
  it('por encima, la ficha en su ancho (1116) y el resto para el PDF', () => {
    expect(anchoPdfAlAbrir(1920)).toBe(1920 - 94 - 1116)
    expect(anchoPdfAlAbrir(1600)).toBe(420)
  })
  it('como parte de la caja, la que guarda el separador; nunca más de 0,6', () => {
    expect(parteDelPdfAlAbrir(1366)).toBeCloseTo(420 / (1366 - 94), 5)
    expect(parteDelPdfAlAbrir(800)).toBeLessThanOrEqual(0.6)
  })
})
