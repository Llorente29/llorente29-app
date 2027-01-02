// tests/unit/modules/conta/may1/mayorNuevo.test.ts
//
// MAY1 · El mayor nuevo sin pantalla: la caja, las fechas, y que sus cifras y su hoja son las del mayor de siempre.
// Todo inventado (T11).

import { describe, expect, it } from 'vitest'
import { cuentaDeRango } from '@/modules/conta/nucleo/mayorNuevo/fechas'
import { alPonerDesde } from '@/modules/conta/nucleo/ficha/teclas'
import { buscaCuentas, loEscrito } from '@/modules/conta/nucleo/mayorNuevo/buscaCuentas'
import { cifrasDelMayor, cuentasDeLaLista, frasesDelSaldo } from '@/modules/conta/nucleo/mayorNuevo/cifras'
import { fechasAlEscribir } from '@/modules/conta/nucleo/listado/fechaDeOtroAnio'
import { botonesDeFechas, fechasDe, rangoDeCuenta } from '@/modules/conta/nucleo/mayorNuevo/fechas'
import { arbolMayor, COLUMNAS } from '@/modules/conta/nucleo/listado/arbol'
import { arbolMayorCon } from '@/modules/conta/nucleo/listado/arbolOpciones'
import { hojaDe } from '@/modules/conta/nucleo/listado/hoja'
import { valoresPorDefecto } from '@/modules/conta/nucleo/listado/opciones'
import type { SaldoPartido } from '@/modules/conta/lib/sumasSaldos'

const PLAN = [
  ['43000001', 'Cliente Ejemplo Uno'], ['43000012', 'Cafetería Ejemplo'], ['43010000', 'Cliente Ejemplo Dos'], ['43100000', 'Efectos de ejemplo'],
  ['47700000', 'I.V.A. repercutido'], ['57200001', 'Cuenta corriente Ejemplo'], ['62800000', 'Suministros'], ['62900000', 'Otros servicios'],
  ['66900000', 'Gastos financieros'], ['40000001', 'Gas Natural Ejemplo'],
].map(([codigo, nombre]) => ({ codigo, nombre }))
const codigos = (t: string) => buscaCuentas(t, PLAN, 8).cuentas.map((c) => c.codigo)

describe('MAY1 · la caja', () => {
  it('el número corto sale el primero, con y sin punto', () => {
    expect(codigos('4301')[0]).toBe('43000001')
    expect(codigos('430.12')).toEqual(['43000012'])
  })
  it('exacta y, debajo, las que empiezan por esas cifras', () => {
    expect(codigos('4301')).toEqual(['43000001', '43010000'])
  })
  it('tres cifras o menos son todas juntas', () => {
    expect(buscaCuentas('43', PLAN, 8).grupo).toEqual({ valor: '43', texto: 'Todas las que empiezan por 43', cuantas: 4 })
    expect(buscaCuentas('430', PLAN, 8).grupo?.cuantas).toBe(3)
  })
  it('un rango', () => {
    expect(buscaCuentas('4300-4309', PLAN, 8).grupo).toEqual({ valor: '4300-4309', texto: 'De la 4300 a la 4309', cuantas: 3 })
  })
  it('por nombre, sin acentos y por palabras', () => {
    expect(codigos('cafeteria ejem')).toEqual(['43000012'])
  })
  it('las palabras de la calle se suman a lo encontrado por nombre', () => {
    expect(codigos('luz')).toEqual(['62800000'])
    expect(codigos('gas')).toEqual(['40000001', '62800000'])
    expect(codigos('internet')).toEqual(['62800000', '62900000'])
  })
  it('nada', () => {
    expect(buscaCuentas('zzz', PLAN, 8)).toEqual({ grupo: null, cuentas: [] })
    expect(buscaCuentas('99', PLAN, 8)).toEqual({ grupo: null, cuentas: [] })
  })
  it('escribir con una cuenta abierta empieza de cero, sin mezclarse con su nombre', () => {
    const m = '43000001 · Cliente Ejemplo Uno'
    expect(loEscrito(m, `${m}5`)).toBe('5')
    expect(loEscrito(m, `5${m}`)).toBe('5')
    expect(loEscrito(m, `4300000157 · Cliente Ejemplo Uno`)).toBe('57')
    expect(loEscrito(m, 'l')).toBe('l')
    expect(loEscrito(null, '430')).toBe('430')
  })
})

const ap = (cuenta: string, fecha: string, debe: number, haber: number, numero: number) =>
  ({ cuenta, nombreCuenta: 'Cliente Ejemplo', plantilla: null, fecha, debe, haber, entryId: `e${numero}`, serie: 1, numero, concepto: 'Apunte de ejemplo' })
const partes = (p: Partial<SaldoPartido>): SaldoPartido => ({
  code: '43000001', name: 'Cliente Ejemplo', templateCode: null, inicialDebe: 0, inicialHaber: 0, aperturaDebe: 0, aperturaHaber: 0,
  periodoDebe: 0, periodoHaber: 0, regularizacionDebe: 0, regularizacionHaber: 0, cierreDebe: 0, cierreHaber: 0, ...p,
})
const RANGO = { desde: '43000001', hasta: '43000001' }
const VALS = valoresPorDefecto('mayor', '2026-12-31')

describe('MAY1 · las cifras son las del mayor', () => {
  // Con apertura y con cierre: la lista suma las cinco partes y el mayor trae todos los asientos.
  const ms = [ap('43000001', '2026-01-01', 605, 0, 1), ap('43000001', '2026-02-10', 2090, 0, 2), ap('43000001', '2026-03-05', 0, 1485, 3), ap('43000001', '2026-12-31', 0, 1210, 4)]
  it('saldo de la lista = saldo final del mayor, con apertura', () => {
    const a = arbolMayorCon(ms.slice(0, 3), '2026-01-01', '2026-12-31', RANGO, VALS, null)
    const lista = cuentasDeLaLista([partes({ aperturaDebe: 605, periodoDebe: 2090, periodoHaber: 1485 })])
    expect(lista[0].saldo).toBe(1210)
    expect(cifrasDelMayor(a).final).toBe(lista[0].saldo)
  })
  it('y con cierre', () => {
    const a = arbolMayorCon(ms, '2026-01-01', '2026-12-31', RANGO, VALS, null)
    const lista = cuentasDeLaLista([partes({ aperturaDebe: 605, periodoDebe: 2090, periodoHaber: 1485, cierreHaber: 1210 })])
    expect(lista[0].saldo).toBe(0)
    expect(cifrasDelMayor(a).final).toBe(0)
  })
  it('la cifra principal y la cuenta que la suma, deudor y acreedor', () => {
    const c = (n: number) => String(n)
    const x = cifrasDelMayor(arbolMayorCon(ms.slice(0, 3), '2026-02-01', '2026-12-31', RANGO, VALS, null))
    expect(x).toEqual({ inicial: 605, debe: 2090, haber: 1485, final: 1210 })
    expect(frasesDelSaldo(x, c)).toEqual({ titulo: 'Saldo deudor', importe: 1210, cuenta: '605 al empezar + 2090 de debe − 1485 de haber' })
    expect(frasesDelSaldo({ inicial: -100, debe: 30, haber: 50, final: -120 }, c)).toEqual({ titulo: 'Saldo acreedor', importe: 120, cuenta: '100 al empezar + 50 de haber − 30 de debe' })
  })
  it('la hoja es la del mayor de siempre, línea a línea, y las columnas en su orden', () => {
    const cab = { empresa: 'Empresa de Ejemplo', nif: null, subtitulo: 'Del 01/01/2026 al 31/12/2026', hoy: '2026-12-31' }
    const nueva = hojaDe(arbolMayorCon(ms, '2026-01-01', '2026-12-31', RANGO, VALS, null), 'mayor', cab)
    const deSiempre = hojaDe(arbolMayor(ms, '2026-01-01', '2026-12-31', RANGO), 'mayor', cab)
    expect(nueva.paginas).toEqual(deSiempre.paginas)
    expect(nueva.columnas.map((c) => c.titulo)).toEqual(['Cuenta', 'Asiento', 'Nombre', 'Debe', 'Haber', 'Saldo deudor', 'Saldo acreedor'])
    expect(nueva.columnas).toEqual(COLUMNAS.mayor)
  })
})

describe('MAY1 · fechas y dirección', () => {
  const e = { inicio: '2026-01-01', fin: '2026-12-31' }
  it('en el ejercicio de hoy: este año, este trimestre y este mes', () => {
    expect(botonesDeFechas(e, '2026-11-20').map((b) => [b.nombre, b.desde, b.hasta])).toEqual([
      ['Este año', '2026-01-01', '2026-11-20'], ['Este trimestre', '2026-10-01', '2026-12-31'], ['Este mes', '2026-11-01', '2026-11-30'],
    ])
  })
  it('en un ejercicio pasado, entero y sus trimestres', () => {
    expect(botonesDeFechas(e, '2027-01-03').map((b) => b.nombre)).toEqual(['Todo el año', '1T', '2T', '3T', '4T'])
    expect(fechasDe(e, '2027-01-03', null, null)).toEqual({ desde: '2026-01-01', hasta: '2026-12-31' })
  })
  it('fechas de la dirección que no valen, las de entrar', () => {
    expect(fechasDe(e, '2026-11-20', '2025-01-01', '2026-02-01')).toEqual({ desde: '2026-01-01', hasta: '2026-11-20' })
    expect(fechasDe(e, '2026-11-20', '2026-04-01', '2026-06-30')).toEqual({ desde: '2026-04-01', hasta: '2026-06-30' })
  })
  it('SAL4 · una fecha de otro año lleva a ese ejercicio; manda la escrita', () => {
    const ejs = [{ code: '2027', inicio: '2027-01-01', fin: '2027-12-31' }, { code: '2026', ...e }]
    const dice = (r: ReturnType<typeof fechasAlEscribir<(typeof ejs)[number]>>) => r && [r.ejercicio.code, r.desde, r.hasta]
    expect(dice(fechasAlEscribir(ejs, 'desde', '2026-10-01', '2027-01-02'))).toEqual(['2026', '2026-10-01', '2026-12-31'])
    expect(dice(fechasAlEscribir(ejs, 'hasta', '2026-10-31', '2027-01-01'))).toEqual(['2026', '2026-01-01', '2026-10-31'])
    expect(dice(fechasAlEscribir(ejs, 'desde', '2026-05-01', '2026-04-30'))).toEqual(['2026', '2026-05-01', '2026-05-01'])
    expect(dice(fechasAlEscribir(ejs, 'hasta', '2026-06-30', '2026-04-01'))).toEqual(['2026', '2026-04-01', '2026-06-30'])
    expect(fechasAlEscribir(ejs, 'desde', '2020-01-01', '2027-01-02')).toBeNull()
  })
  it('una cuenta o un rango', () => {
    expect(rangoDeCuenta('43')).toEqual({ desde: '43', hasta: '43', prefijo: '43' })
    expect(rangoDeCuenta('4300-4309')).toEqual({ desde: '4300', hasta: '4309', prefijo: undefined })
  })
})

describe('«De la cuenta … a la …»', () => {
  it('la segunda se rellena con la primera, y sigue a la primera si no se ha tocado', () => {
    expect(alPonerDesde({ desde: '', hasta: '' }, '43090000')).toEqual({ desde: '43090000', hasta: '43090000' })
    expect(alPonerDesde({ desde: '43090000', hasta: '43090000' }, '43000001')).toEqual({ desde: '43000001', hasta: '43000001' })
    expect(alPonerDesde({ desde: '43090000', hasta: '43090000' }, '')).toEqual({ desde: '', hasta: '' })
  })
  it('una segunda puesta a mano se respeta mientras no quede por debajo', () => {
    expect(alPonerDesde({ desde: '43000001', hasta: '43999999' }, '43090000')).toEqual({ desde: '43090000', hasta: '43999999' })
    expect(alPonerDesde({ desde: '43000001', hasta: '43999999' }, '57200001')).toEqual({ desde: '57200001', hasta: '57200001' })
  })
})

describe('mayor nuevo: desde y hasta', () => {
  it('la misma cuenta es una sola; dos, el rango; un «hasta» anterior manda él solo', () => {
    expect(cuentaDeRango('43000001', '43000001')).toBe('43000001')
    expect(cuentaDeRango('43000001', '43999999')).toBe('43000001-43999999')
    expect(cuentaDeRango('43000001', '430')).toBe('43000001-430')
    expect(cuentaDeRango('57200001', '43000001')).toBe('43000001')
    expect(cuentaDeRango('', '43000001')).toBe('43000001')
  })
})
