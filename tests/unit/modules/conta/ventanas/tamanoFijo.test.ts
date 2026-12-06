// A01c (Julio, 06/12 08:24, producción: «volvemos a lo mismo, no sé en qué se parecen estas pantallas»). «Mantenimiento de
// usuarios» salía ocupando toda la zona de trabajo: la sesión del navegador guardaba dónde quedó la ventana con la versión
// anterior (que ocupaba toda la zona y no pedía tamaño), y lo guardado mandaba sobre el tamaño que pide la pantalla. Ahora
// lo guardado de una ventana de tamaño fijo lleva la marca de su tamaño y solo vale si casa con el que pide hoy.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  alternarMaximizada, conMarca, geometriaQueVale, guardadoVale, guardarVentanas, leerVentanas, marcaDeTamano, maximizadaQueVale,
  type EstadoVentanas,
} from '@/modules/conta/nucleo/ventanas/estado'

const USUARIOS = marcaDeTamano({ w: 920, h: 560 })
const LL = 'qbo|administracion/usuarios'
const VIEJA = { x: 15, y: 2, w: 1800, h: 900 }

describe('lo guardado de una ventana de tamaño fijo solo vale con su mismo tamaño', () => {
  it('la marca del tamaño', () => {
    expect(USUARIOS).toBe('920x560')
    expect(marcaDeTamano(null)).toBeUndefined()
  })
  it('geometría de la versión anterior (sin marca): no vale; sale de su tamaño y centrada', () => {
    expect(geometriaQueVale(VIEJA, USUARIOS)).toBeNull()
  })
  it('geometría guardada con otro tamaño pedido: no vale', () => {
    expect(geometriaQueVale({ ...VIEJA, t: '800x500' }, USUARIOS)).toBeNull()
  })
  it('geometría guardada con el mismo tamaño (la movió el usuario): vale, sin la marca', () => {
    expect(geometriaQueVale({ x: 40, y: 30, w: 920, h: 560, t: '920x560' }, USUARIOS)).toEqual({ x: 40, y: 30, w: 920, h: 560 })
  })
  it('ventanas sin tamaño fijo: lo guardado vale siempre, como hasta ahora', () => {
    expect(geometriaQueVale(VIEJA, undefined)).toEqual(VIEJA)
    expect(geometriaQueVale({ ...VIEJA, t: '920x560' }, undefined)).toEqual(VIEJA)
    expect(maximizadaQueVale(true, undefined)).toBe(true)
    expect(guardadoVale(undefined, undefined)).toBe(true)
  })
  it('«maximizada» de la versión anterior: no vale para la de tamaño fijo; la del mismo tamaño, sí', () => {
    expect(maximizadaQueVale(true, USUARIOS)).toBe(false)
    expect(maximizadaQueVale('920x560', USUARIOS)).toBe(true)
    expect(maximizadaQueVale(undefined, USUARIOS)).toBe(false)
  })
  it('al mover, se guarda con la marca del tamaño pedido (y sin ella si no lo hay)', () => {
    expect(conMarca({ x: 1, y: 2, w: 920, h: 560 }, USUARIOS)).toEqual({ x: 1, y: 2, w: 920, h: 560, t: '920x560' })
    expect(conMarca({ x: 1, y: 2, w: 3, h: 4 }, undefined)).toEqual({ x: 1, y: 2, w: 3, h: 4 })
  })
  it('maximizar una de tamaño fijo con un «maximizada» viejo: se ve restaurada, así que se maximiza (con su marca)', () => {
    const v: EstadoVentanas = { geometria: {}, maximizadas: { [LL]: true }, minimizadas: {} }
    const a = alternarMaximizada(v, LL, USUARIOS)
    expect(a.maximizadas[LL]).toBe('920x560')
    expect(alternarMaximizada(a, LL, USUARIOS).maximizadas[LL]).toBeUndefined()
  })
  it('sin tamaño fijo, maximizar y restaurar como siempre', () => {
    const v: EstadoVentanas = { geometria: {}, maximizadas: {}, minimizadas: {} }
    const a = alternarMaximizada(v, 'x|y')
    expect(a.maximizadas['x|y']).toBe(true)
    expect(alternarMaximizada(a, 'x|y').maximizadas['x|y']).toBeUndefined()
  })
})

describe('la sesión del navegador: guarda y lee la marca', () => {
  const almacen = new Map<string, string>()
  beforeEach(() => {
    almacen.clear()
    ;(globalThis as { window?: unknown }).window = { sessionStorage: { getItem: (k: string) => almacen.get(k) ?? null, setItem: (k: string, v: string) => { almacen.set(k, v) } } }
  })
  afterEach(() => { delete (globalThis as { window?: unknown }).window })

  it('lo de la versión anterior (sin marca, maximizada a true) se lee, y no vale para Usuarios', () => {
    almacen.set('folvy.conta.nucleo.ventanas', JSON.stringify({ geometria: { [LL]: VIEJA }, maximizadas: { [LL]: true }, minimizadas: {} }))
    const v = leerVentanas()
    expect(v.geometria[LL]).toEqual(VIEJA)
    expect(geometriaQueVale(v.geometria[LL], USUARIOS)).toBeNull()
    expect(maximizadaQueVale(v.maximizadas[LL], USUARIOS)).toBe(false)
  })
  it('lo guardado con marca vuelve con su marca', () => {
    guardarVentanas({ geometria: { [LL]: { x: 5, y: 6, w: 920, h: 560, t: '920x560' } }, maximizadas: { otra: '920x560', vieja: true }, minimizadas: {} })
    const v = leerVentanas()
    expect(v.geometria[LL]).toEqual({ x: 5, y: 6, w: 920, h: 560, t: '920x560' })
    expect(v.maximizadas).toEqual({ otra: '920x560', vieja: true })
  })
  it('basura en la marca: se ignora (ventana sin marca)', () => {
    almacen.set('folvy.conta.nucleo.ventanas', JSON.stringify({ geometria: { [LL]: { ...VIEJA, t: 7 } }, maximizadas: { [LL]: '' } }))
    const v = leerVentanas()
    expect(v.geometria[LL]).toEqual(VIEJA)
    expect(v.maximizadas[LL]).toBe(true)
  })
})

describe('la ventana usa lo que vale, no lo guardado a secas', () => {
  const leer = (p: string) => readFileSync(resolve(__dirname, '../../../../..', p), 'utf8')
  const ventana = leer('src/modules/conta/nucleo/ventanas/VentanaDeTrabajo.tsx')
  const marco = leer('src/modules/conta/nucleo/MarcoNucleo.tsx')
  it('VentanaDeTrabajo calcula geometría y maximizada con la marca del tamaño pedido', () => {
    expect(ventana).toMatch(/const marca = marcaDeTamano\(pedido\)/)
    expect(ventana).toMatch(/const geometria = geometriaQueVale\(guardada, marca\)/)
    expect(ventana).toMatch(/const maximizada = maximizadaQueVale\(maximizadaGuardada, marca\)/)
    expect(ventana).toMatch(/alMover\(conMarca\(g, marca\)\)/)
  })
  it('el marco le pasa lo guardado tal cual y maximiza con la marca', () => {
    expect(marco).toMatch(/guardada=\{ventanas\.geometria\[llave\] \?\? null\} maximizadaGuardada=\{ventanas\.maximizadas\[llave\]\}/)
    expect(marco).toMatch(/alternarMaximizada\(v, llave, m\)/)
  })
})
