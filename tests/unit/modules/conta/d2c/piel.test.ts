// tests/unit/modules/conta/d2c/piel.test.ts
//
// D2c · Lo que decide la cara nueva del asiento general y del libro diario (sin pantalla): la analítica que sale (solo
// la encendida), la frase del pie (lo que falta y a qué lado; la línea de abajo lo trae de siempre: subirLinea) y la
// línea de la cabecera del libro.

import { describe, expect, it } from 'vitest'
import { ejesDelApunte, frasePie } from '@/modules/conta/nucleo/asiento/asientoGeneralPiel'
import { subirLinea, apunteVacio, totalesDe } from '@/modules/conta/nucleo/asiento/asientoGeneral'
import { subtituloDelLibro } from '@/modules/conta/libro/libroDiarioPiel'

const eje = (nombre: string) => ({ nombre, plural: `${nombre}s` })

describe('D2c · la analítica del apunte: solo la encendida', () => {
  it('apagada, ninguna columna', () => expect(ejesDelApunte({ local: null, marca: null, plataforma: null })).toEqual([]))
  it('solo el local', () => expect(ejesDelApunte({ local: eje('Local'), marca: null })).toEqual([{ eje: 'local', nombre: 'Local' }]))
  it('las tres, en su orden', () =>
    expect(ejesDelApunte({ local: eje('Local'), marca: eje('Marca'), plataforma: eje('Plataforma') }).map((x) => x.eje)).toEqual(['local', 'marca', 'plataforma']))
})

describe('D2c · el pie del asiento', () => {
  it('con más al debe, falta al haber', () => expect(frasePie(4.5, 4)).toEqual({ texto: 'Falta 4,50 al haber: te lo propongo en la línea de abajo.', tono: 'falta' }))
  it('con más al haber, falta al debe', () => expect(frasePie(-1210, 2)?.texto).toBe('Falta 1.210,00 al debe: te lo propongo en la línea de abajo.'))
  it('cuadrado, se contabiliza con Ctrl ↵', () => expect(frasePie(0, 3)).toEqual({ texto: 'Cuadrado: Ctrl ↵ lo contabiliza.', tono: 'cuadra' }))
  it('sin apuntes, nada', () => expect(frasePie(0, 0)).toBeNull())
  it('lo que dice el pie es lo que la línea nueva propone (la lógica de siempre)', () => {
    const l = (cuenta: string, debe: string, haber: string) => ({ ...apunteVacio('Cuota'), cuentaId: cuenta, codigo: cuenta, debe, haber })
    let ap = subirLinea([], l('52000000', '412,35', ''), null).apuntes
    ap = subirLinea(ap, l('66230000', '87,65', ''), null).apuntes
    ap = subirLinea(ap, l('57200000', '', '500'), null).apuntes
    const r = subirLinea(ap, l('62600000', '4,50', ''), null)
    expect(frasePie(totalesDe(r.apuntes).descuadre, r.apuntes.length)?.texto).toBe('Falta 4,50 al haber: te lo propongo en la línea de abajo.')
    expect(r.propuesto).toBe('haber')
    expect(r.nueva.haber).toBe('4,50')
  })
})

describe('D2c · la cabecera del libro diario', () => {
  it('el ejercicio, el mes y lo que hay para revisar, en una línea', () =>
    expect(subtituloDelLibro({ ejercicio: '2026', mes: 'diciembre', asientosMes: 0, estadoMes: 'Abierto', apoyoMes: 'octubre cerrado', sinValidar: '', resultado: 2873.4, revisar: 2 }))
      .toBe('Ejercicio 2026 · Diciembre: 0 asientos, abierto (octubre cerrado) · resultado +2.873,40 € · 2 para revisar'))
  it('sin resultado ni nada que revisar, sin esas partes', () =>
    expect(subtituloDelLibro({ ejercicio: '2025', mes: 'marzo', asientosMes: 1, estadoMes: 'Cerrado', apoyoMes: '', sinValidar: '2 asientos sin validar dentro', resultado: null, revisar: 0 }))
      .toBe('Ejercicio 2025 · Marzo: 1 asiento, cerrado, con 2 asientos sin validar dentro'))
})
