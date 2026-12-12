// tests/unit/modules/conta/d4inicio/inicioPiel.test.ts
//
// D4b · El Inicio de Contabilidad con el aspecto nuevo: lo de serie (completo), la configuración de cada persona (qué
// tarjetas, en qué orden y de qué tamaño; lo que no se entiende, fuera) y el estado del año mes a mes.

import { describe, expect, it } from 'vitest'
import {
  COLUMNAS, ESTANDAR, TARJETAS, anadir, cambiarTamano, escribirConfig, esEstandar, estadoDelAnio, fraseDelAnio, leerConfig, mesesDelEjercicio, moverA, moverUno, quePuedesAnadir, quitar,
} from '@/modules/conta/inicio/piel/inicioPiel'
import { nombreMes } from '@/modules/conta/lib/diario'

describe('D4b · lo de serie', () => {
  it('trae las cinco de Julio: año, pendiente, últimos asientos, bancos e IVA, y cada fila llena sus 12 columnas', () => {
    expect(ESTANDAR.tarjetas.map((t) => t.id)).toEqual(['anio', 'pendiente', 'asientos', 'bancos', 'iva'])
    const filas = [[0], [1, 2], [3, 4]].map((f) => f.reduce((s, i) => s + COLUMNAS[ESTANDAR.tarjetas[i].tamano], 0))
    expect(filas).toEqual([12, 12, 12])
  })
  it('cada tarjeta dice de dónde sale', () => {
    for (const t of TARJETAS) expect(t.fuente.length).toBeGreaterThan(10)
  })
  it('se puede añadir «Te deben y debes»', () => expect(quePuedesAnadir(ESTANDAR).map((t) => t.id)).toEqual(['saldos']))
})

describe('D4b · la configuración guardada', () => {
  it('ida y vuelta', () => {
    const c = cambiarTamano(moverA(ESTANDAR, 'iva', 'anio'), 'anio', 'ancho')
    expect(leerConfig(escribirConfig(c))).toEqual(c)
    expect(esEstandar(c)).toBe(false)
    expect(esEstandar(leerConfig(escribirConfig(ESTANDAR)))).toBe(true)
  })
  it('lo que no se entiende, fuera: tarjetas que no existen, repetidas, tamaños raros; texto roto, lo de serie', () => {
    expect(leerConfig('{"tarjetas":[{"id":"iva","tamano":"gigante"},{"id":"nada"},{"id":"iva","tamano":"ancho"},{"id":"saldos","tamano":"estrecho"}]}'))
      .toEqual({ version: 1, tarjetas: [{ id: 'iva', tamano: 'medio' }, { id: 'saldos', tamano: 'estrecho' }] })
    expect(leerConfig('{roto')).toBe(ESTANDAR)
    expect(leerConfig(null)).toBe(ESTANDAR)
    expect(leerConfig({ tarjetas: [] })).toEqual({ version: 1, tarjetas: [] })
  })
  it('mover arrastrando (delante de otra, o al final) y con las flechas', () => {
    const ids = (c: typeof ESTANDAR) => c.tarjetas.map((t) => t.id)
    expect(ids(moverA(ESTANDAR, 'iva', 'pendiente'))).toEqual(['anio', 'iva', 'pendiente', 'asientos', 'bancos'])
    expect(ids(moverA(ESTANDAR, 'anio', null))).toEqual(['pendiente', 'asientos', 'bancos', 'iva', 'anio'])
    expect(ids(moverUno(ESTANDAR, 'pendiente', -1))).toEqual(['pendiente', 'anio', 'asientos', 'bancos', 'iva'])
    expect(moverUno(ESTANDAR, 'anio', -1)).toBe(ESTANDAR)
    expect(moverUno(ESTANDAR, 'iva', 1)).toBe(ESTANDAR)
  })
  it('quitar y añadir (al final, con su tamaño de serie)', () => {
    const sin = quitar(ESTANDAR, 'bancos')
    expect(sin.tarjetas.map((t) => t.id)).not.toContain('bancos')
    expect(anadir(sin, 'bancos').tarjetas.at(-1)).toEqual({ id: 'bancos', tamano: 'medio' })
    expect(anadir(ESTANDAR, 'iva')).toBe(ESTANDAR)
  })
})

describe('D4b · el estado del año', () => {
  const meses = mesesDelEjercicio('2026-01-01', '2026-12-31')
  it('los doce meses del ejercicio', () => {
    expect(meses).toHaveLength(12)
    expect(mesesDelEjercicio('2025-07-01', '2026-06-30')[0]).toBe('2025-07')
  })
  it('cerrado (y por qué), por revisar, sin cerrar, en curso, por llegar', () => {
    const cierres = [{ mes: '2026-01-01', tipo: 'migrated' as const, quien: null }, { mes: '2026-02-01', tipo: 'tax_filed' as const, quien: null }, { mes: '2026-03-01', tipo: 'manual' as const, quien: null }]
    const r = estadoDelAnio(meses, '2026-12-08', cierres, new Map([['2026-11', 3], ['2026-02', 9]]))
    expect(r.slice(0, 3).map((m) => m.texto)).toEqual(['Cerrado', 'Cerrado', 'Cerrado'])
    expect(r.slice(0, 3).map((m) => m.detalle)).toEqual(['Cerrado: traído de otro programa', 'Cerrado: impuestos presentados', 'Cerrado'])
    expect(r[3]).toMatchObject({ corto: 'Abr', estado: 'abierto', texto: 'Sin cerrar' })
    expect(r[10]).toMatchObject({ corto: 'Nov', estado: 'revisar', texto: '3 por revisar', porRevisar: 3 })
    expect(r[11]).toMatchObject({ estado: 'curso', texto: 'En curso', porRevisar: 0 })
    expect(estadoDelAnio(meses, '2026-12-08', [], new Map([['2026-12', 1]]))[11]).toMatchObject({ estado: 'curso', texto: '1 por revisar', porRevisar: 1 })
    expect(estadoDelAnio(meses, '2026-06-15', [], new Map())[8]).toMatchObject({ estado: 'futuro', texto: 'Por llegar' })
  })
  it('la frase de debajo del saludo', () => {
    const cerrados = meses.slice(0, 10).map((m) => ({ mes: `${m}-01`, tipo: 'manual' as const, quien: null }))
    expect(fraseDelAnio(estadoDelAnio(meses, '2026-12-08', cerrados, new Map([['2026-11', 3]])), '2026-12-08', nombreMes))
      .toBe('Noviembre está sin cerrar: le quedan 3 asientos por revisar.')
    expect(fraseDelAnio(estadoDelAnio(meses, '2026-12-08', [...cerrados, { mes: '2026-11-01', tipo: 'manual', quien: null }], new Map()), '2026-12-08', nombreMes))
      .toBe('Todo cerrado hasta noviembre.')
    expect(fraseDelAnio(estadoDelAnio(meses, '2026-12-08', cerrados, new Map()), '2026-12-08', nombreMes)).toBe('Noviembre está sin cerrar.')
  })
})
