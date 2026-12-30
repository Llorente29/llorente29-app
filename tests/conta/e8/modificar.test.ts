// tests/conta/e8/modificar.test.ts
//
// E8 · Las cuentas en vivo de «Modificar» (src/modules/conta/nucleo/emitida/modificar.ts), con la forma del caso que lo
// originó: dos conceptos de 180 € y 20 € al 21 % (242 €), del cliente de antes al nuevo y el primero a 200 €. El asiento
// tiene que salir como el de la base (_conta_venta_e8_apuntes, como al emitir): una 70x por cuenta, una 477 por tipo y la
// 430 por el total. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { asientoDiferencia, asientoEnVivo, cifras, conCondiciones, importeLinea, loQueCambia, type Emitida, type Linea } from '@/modules/conta/nucleo/emitida/modificar'

const tipos = [{ id: 'iva21', nombre: 'IVA 21 %', pct: 21, exento: false }, { id: 'exento', nombre: 'Exento', pct: 0, exento: true }]
const l = (concepto: string, precio: number, x: Partial<Linea> = {}): Linea => ({ concepto, cantidad: 1, precio, descuento: 0, tipoId: 'iva21', pct: 21, cuentaId: 'c705', retencionId: null, ...x })
const antes: Emitida = {
  id: 'f', companyId: 'e', numero: '2026/1/0001', fecha: '2026-11-30', vence: null, formaCobroId: null, retencionId: null, total: 242, entryId: 'a',
  cliente: { id: 'p1', nombre: 'Persona Inventada', nif: '00000001R', calle: 'Calle Inventada 1', cp: '28003', ciudad: 'Madrid', cuenta: '43000001' },
  lineas: [l('Gestoría mensual', 180), l('Gestión laboral', 20)], suplidos: [],
}
const nombres = { forma: () => '—', retencion: () => 'Sin retención' }

describe('E8 · cifras y asiento en vivo', () => {
  it('la de antes: 200 de base, 42 de IVA, 242 de total', () => {
    const c = cifras(antes.lineas, [], null, () => 0, { tipos })
    expect([c.base, c.iva, c.total]).toEqual([200, 42, 242])
  })
  it('con el primer concepto a 200: 220, 46,20 y 266,20; el asiento cuadra con una 70x y una 477', () => {
    const lineas = [l('Gestoría mensual', 200), l('Gestión laboral', 20)]
    const c = cifras(lineas, [], null, () => 0, { tipos })
    expect([c.base, c.iva, c.total]).toEqual([220, 46.2, 266.2])
    const a = asientoEnVivo({ numero: antes.numero, cuenta430: '43000002', nombreCliente: 'Sociedad Inventada', lineas, suplidos: [], c,
      codigoDe: () => '70500000', nombreDe: () => '', cuenta477: () => '47700021', cuenta473: null })
    expect(a.map((x) => [x.cuenta, x.debe, x.haber])).toEqual([['43000002', 266.2, 0], ['70500000', 0, 220], ['47700021', 0, 46.2]])
  })
  it('la retención de la factura resta y va a la 473; los suplidos suman y van a su 521', () => {
    const c = cifras(antes.lineas, [{ concepto: 'Tasas', importe: 10, cuentaId: 's' }], 15, () => 0, { tipos })
    expect([c.retencion, c.suplidos, c.total]).toEqual([30, 10, 222])
    const a = asientoEnVivo({ numero: antes.numero, cuenta430: '43000001', nombreCliente: 'x', lineas: antes.lineas, suplidos: [{ concepto: 'Tasas', importe: 10, cuentaId: 's' }], c,
      codigoDe: (id) => (id === 's' ? '55500000' : '70500000'), nombreDe: () => '', cuenta477: () => '47700021', cuenta473: '47300000' })
    const debe = a.reduce((s, x) => s + x.debe, 0); const haber = a.reduce((s, x) => s + x.haber, 0)
    expect(Math.round(debe * 100)).toBe(Math.round(haber * 100))
  })
  it('lo exento no lleva 477', () => {
    const lineas = [l('Formación', 100, { tipoId: 'exento', pct: 0 })]
    const c = cifras(lineas, [], null, () => 0, { tipos })
    const a = asientoEnVivo({ numero: 'x', cuenta430: '430', nombreCliente: 'x', lineas, suplidos: [], c, codigoDe: () => '705', nombreDe: () => '', cuenta477: () => '477', cuenta473: null })
    expect(a.map((x) => x.cuenta)).toEqual(['430', '705'])
  })
  it('lo que cambia: el cliente (con su dirección), los conceptos y el total', () => {
    const lineas = [l('Gestoría mensual', 200), l('Gestión laboral', 20)]
    const cliente = { id: 'p2', nombre: 'Sociedad Inventada', nif: '00000002W', calle: 'Calle Inventada 61', cp: '28006', ciudad: 'Madrid', cuenta: '43000002' }
    const c = loQueCambia(antes, { cliente, fecha: antes.fecha, lineas, suplidos: [], retencionId: null, formaCobroId: null }, 266.2, nombres)
    expect(c.map((x) => x.campo)).toEqual(['cliente', 'direccion', 'lineas', 'total'])
    expect(c[0]).toMatchObject({ antes: 'Persona Inventada', despues: 'Sociedad Inventada' })
    expect(importeLinea(l('x', 10, { cantidad: 3, descuento: 10 }))).toBe(27)
  })
  it('sin tocar nada, no cambia nada', () => {
    expect(loQueCambia(antes, { cliente: antes.cliente, fecha: antes.fecha, lineas: antes.lineas, suplidos: [], retencionId: null, formaCobroId: null }, 242, nombres)).toEqual([])
  })
})

describe('E8 · la factura nueva trae las condiciones del cliente', () => {
  const conRecargo = [{ id: 'iva21', nombre: 'IVA 21 %', pct: 21, exento: false, recargo: 5.2 }, { id: 'iva10', nombre: 'IVA 10 %', pct: 10, exento: false, recargo: 1.4 }, { id: 'exento', nombre: 'Exento', pct: 0, exento: true, recargo: null }]
  it('con recargo de equivalencia: se suma al total y va a la misma 477, en su apunte', () => {
    const lineas = [l('Vino', 100), l('Pan', 50, { tipoId: 'iva10', pct: 10 }), l('Curso', 30, { tipoId: 'exento', pct: 0 })]
    const c = cifras(lineas, [], null, () => 0, { tipos: conRecargo }, true)
    expect([c.base, c.iva, c.recargo, c.total]).toEqual([180, 26, 5.9, 211.9])
    const a = asientoEnVivo({ numero: 'nueva', cuenta430: '43000001', nombreCliente: 'Minorista Inventado', lineas, suplidos: [], c,
      codigoDe: () => '70000000', nombreDe: () => '', cuenta477: (pct) => `477000${pct}`, cuenta473: null })
    expect(a.filter((x) => x.concepto.startsWith('Recargo')).map((x) => [x.cuenta, x.haber])).toEqual([['47700021', 5.2], ['47700010', 0.7]])
    const suma = (k: 'debe' | 'haber') => Math.round(a.reduce((t, x) => t + x[k], 0) * 100) / 100
    expect(suma('debe')).toBe(suma('haber'))
  })
  it('sin recargo, las cifras son las de siempre', () => {
    expect(cifras([l('Vino', 100)], [], null, () => 0, { tipos: conRecargo })).toMatchObject({ recargo: 0, total: 121 })
  })
  it('rellena lo vacío y no pisa lo escrito; el recargo, el de su ficha', () => {
    const suyas = { retencionId: 'r15', dias: 30, formaCobroId: 'giro', correo: 'uno@prueba.test', recargo: true }
    expect(conCondiciones({ fecha: '2026-12-27', formaCobroId: null, retencionId: null }, suyas)).toEqual({ vence: '2027-01-26', formaCobroId: 'giro', retencionId: 'r15', correo: 'uno@prueba.test', recargo: true })
    expect(conCondiciones({ fecha: '2026-12-27', vence: '2026-12-31', formaCobroId: 'efectivo', retencionId: 'r7', correo: 'otro@prueba.test' }, suyas))
      .toEqual({ vence: '2026-12-31', formaCobroId: 'efectivo', retencionId: 'r7', correo: 'otro@prueba.test', recargo: true })
  })
})

describe('Rectificativa · el asiento previo es la diferencia', () => {
  const o = { numero: 'R1', cuenta430: '43000001', nombreCliente: 'x', cat: { tipos }, recargo: false, codigoDe: () => '70500000', nombreDe: () => '', cuenta477: () => '47700021' }
  const ant = [l('Cuota', 200)]
  it('importes a la baja: 430 al haber y 70x/477 al debe, por la diferencia', () => {
    const a = asientoDiferencia({ ...o, antes: ant, ahora: [l('Cuota', 100)] })
    expect(a.map((x) => [x.cuenta, x.debe, x.haber])).toEqual([['43000001', 0, 121], ['70500000', 100, 0], ['47700021', 21, 0]])
  })
  it('anular: todo en negativo', () => {
    const a = asientoDiferencia({ ...o, antes: ant, ahora: [] })
    expect(a.map((x) => [x.cuenta, x.debe, x.haber])).toEqual([['43000001', 0, 242], ['70500000', 200, 0], ['47700021', 42, 0]])
  })
  it('datos: sin asiento', () => {
    expect(asientoDiferencia({ ...o, antes: ant, ahora: ant })).toEqual([])
  })
})
