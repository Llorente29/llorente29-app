// tests/unit/modules/conta/e5a/seriesAsiento.test.ts
//
// E5a · Las series de asientos de cada empresa (src/modules/conta/lib/seriesAsiento.ts): lo que devuelve la base, por
// qué no se borra una serie, cuándo se puede guardar y los nombres de la empresa en NOMBRE_SERIE (con caída a los de
// siempre). Y el botón «Series» de Definiciones, encendido.

import { afterEach, describe, expect, it } from 'vitest'
import { NOMBRE_SERIE, NOMBRE_SERIE_DE_SIEMPRE } from '@/modules/conta/lib/libro'
import { escucharNombresDeSerie, ponerNombresDeSerie, porQueNoSeBorra, sePuedeGuardar, seriesDe } from '@/modules/conta/lib/seriesAsiento'
import { MODULOS, sitioDe } from '@/modules/conta/nucleo/mapa'
import { CONTA } from '@/config/navegacion'

const CINCO = [
  { codigo: 1, descripcion: 'Facturas expedidas' }, { codigo: 2, descripcion: 'Facturas recibidas' }, { codigo: 3, descripcion: 'Tesorería' },
  { codigo: 4, descripcion: 'General' }, { codigo: 9, descripcion: 'Asientos automáticos' },
]

afterEach(() => ponerNombresDeSerie(null))

describe('E5a · lo que devuelve conta_series_asiento', () => {
  it('en su forma, por código; lo que no es una serie, fuera', () => {
    const r = seriesDe({ ejercicio: '2026', series: [
      { codigo: 9, descripcion: 'Asientos automáticos', asientos: 2, de_siempre: true, con_asientos: true },
      { codigo: 1, descripcion: 'Facturas expedidas', asientos: '1284', de_siempre: true, con_asientos: true },
      { codigo: 0, descripcion: 'x' }, { codigo: 5, descripcion: '  ' }, null,
    ] })
    expect(r).toEqual({ ejercicio: '2026', series: [
      { codigo: 1, descripcion: 'Facturas expedidas', asientos: 1284, deSiempre: true, conAsientos: true },
      { codigo: 9, descripcion: 'Asientos automáticos', asientos: 2, deSiempre: true, conAsientos: true },
    ] })
    expect(seriesDe(null)).toEqual({ ejercicio: null, series: [] })
  })
})

describe('E5a · borrar y guardar', () => {
  const fila = { codigo: 4, descripcion: 'General', asientos: 0, deSiempre: false, conAsientos: false }
  it('una serie con asientos no se borra; una de las cinco tampoco; otra sin asientos, sí', () => {
    expect(porQueNoSeBorra({ ...fila, conAsientos: true })).toBe('Una serie con asientos no se puede borrar; solo cambiarle el nombre.')
    expect(porQueNoSeBorra({ ...fila, deSiempre: true })).toMatch(/la usa Sumied/)
    expect(porQueNoSeBorra(fila)).toBeNull()
  })
  it('se guarda un nombre no vacío, de 60 como mucho y distinto del que tiene', () => {
    expect(sePuedeGuardar('Asientos generales', 'General')).toBe(true)
    expect(sePuedeGuardar('  General ', 'General')).toBe(false)
    expect(sePuedeGuardar('   ', 'General')).toBe(false)
    expect(sePuedeGuardar('x'.repeat(61), 'General')).toBe(false)
  })
})

describe('E5a · NOMBRE_SERIE lleva los de la empresa', () => {
  it('sin leerlos, los de siempre', () => {
    expect({ ...NOMBRE_SERIE }).toEqual({ ...NOMBRE_SERIE_DE_SIEMPRE })
  })
  it('con los de la tabla, los suyos; la 8 (lo traído) se queda; con null, vuelven los de siempre', () => {
    ponerNombresDeSerie(CINCO)
    expect([1, 2, 3, 4, 9, 8].map((s) => NOMBRE_SERIE[s as 1])).toEqual(['Facturas expedidas', 'Facturas recibidas', 'Tesorería', 'General', 'Asientos automáticos', 'Lo traído'])
    ponerNombresDeSerie(null)
    expect(NOMBRE_SERIE[9]).toBe('Nóminas')
  })
  it('una serie que Sumied no conoce no entra; avisa solo si algo cambia', () => {
    let avisos = 0
    const dejar = escucharNombresDeSerie(() => { avisos += 1 })
    ponerNombresDeSerie([{ codigo: 5, descripcion: 'Otra' }])
    expect(avisos).toBe(0)
    expect((NOMBRE_SERIE as Record<number, string>)[5]).toBeUndefined()
    ponerNombresDeSerie([{ codigo: 2, descripcion: 'Compras y gastos' }])
    ponerNombresDeSerie([{ codigo: 2, descripcion: 'Compras y gastos' }])
    expect(avisos).toBe(1)
    dejar()
  })
  it('los de siempre no se pueden cambiar', () => {
    expect(Object.isFrozen(NOMBRE_SERIE_DE_SIEMPRE)).toBe(true)
  })
})

describe('E5a · el botón «Series» de Definiciones', () => {
  it('está encendido, abre «Series de asientos» y su dirección es suya', () => {
    const def = MODULOS.find((m) => m.id === 'contabilidad')!.pestanas.find((p) => p.id === 'definiciones')!
    const b = def.grupos.flatMap((g) => g.botones).find((x) => x.etiqueta === 'Series')!
    expect(b).toMatchObject({ ruta: CONTA.rutas.seriesAsiento, pestana: 'Series de asientos' })
    expect(b.apagado).toBeUndefined()
    expect(sitioDe(CONTA.rutas.seriesAsiento)?.boton.id).toBe('series')
  })
})
