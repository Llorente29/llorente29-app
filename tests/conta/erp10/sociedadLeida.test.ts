// tests/conta/erp10/sociedadLeida.test.ts — SOC2 · Lo leído de una sociedad entera, en la forma que recibe la base (_shared/traer/sociedad.ts).
// Datos inventados (T11). Importes en céntimos.

import { describe, expect, it } from 'vitest'
import { esApertura, esCierre, SociedadPreparada, type SociedadLeida } from '../../../supabase/functions/_shared/traer/sociedad'
import { serieQueCabe } from '../../../supabase/functions/_shared/traer/paraLaBase'
import type { ApunteT, FacturaT, SubcuentaT } from '../../../supabase/functions/_shared/erp10Traer'

const cuenta = (codigo: string, nif = ''): SubcuentaT => ({ codigo, nombre: `INVENTADA ${codigo}`, nombreComercial: '', nif, direccion: '', codigoPostal: '', poblacion: '', provincia: '', pais: '' })
const PLAN = [cuenta('40000001', 'B00000000'), cuenta('40000002'), cuenta('43000001', 'A00000000'), cuenta('47200000'), cuenta('47700000'), cuenta('57200000'), cuenta('62900000'), cuenta('70000000'), cuenta('10000000')]
type L = [string, number, number]
const asiento = (serie: string, documento: number, fecha: number, lineas: L[], x: Partial<ApunteT> = {}): ApunteT =>
  ({ serie, documento, fecha, tipo: 1, concepto: 'INVENTADO', lineas: lineas.map(([c, debe, haber]) => ({ cuenta: c, concepto: '', debe, haber })), ...x })
const compra = (documento: number, fecha: number, base = 10000, x: Partial<ApunteT> = {}) => asiento('2', documento, fecha, [['62900000', base, 0], ['47200000', base * 0.21, 0], ['40000001', 0, base * 1.21]], x)
const venta = (documento: number, fecha: number, base = 10000) => asiento('1', documento, fecha, [['43000001', base * 1.21, 0], ['70000000', 0, base], ['47700000', 0, base * 0.21]])
const pago = (documento: number, fecha: number, importe: number, concepto = 'Pago') => asiento('6', documento, fecha, [['40000001', importe, 0], ['57200000', 0, importe]], { concepto })
const factura = (serie: string, documento: number, fecha: number, base = 10000, x: Partial<FacturaT> = {}): FacturaT => ({
  serie, documento, fecha, fechaFactura: fecha, fechaOperacion: null, cuenta: serie === '1' ? '43000001' : '40000001', numero: `${serie === '1' ? 'F' : 'P'}-${documento}`, nombre: 'INVENTADO',
  nif: serie === '1' ? 'A00000000' : 'B00000000', claveTipo: 'F1', tipoErp: 1, tramos: base ? [{ base, tipo: 21, cuota: base * 0.21 }] : [], total: base * 1.21, retencion: null, ...x })
const sociedad = (apuntes: ApunteT[], facturas: FacturaT[], x: Partial<SociedadLeida> = {}) => new SociedadPreparada({ inicio: '2026-10-01', ejercicios: ['2025', '2026'], subcuentas: PLAN, apuntes, facturas, ...x })
const quePende = (d: { facturas: { numero: string; pendiente: number | null }[] }) => Object.fromEntries(d.facturas.map((f) => [f.numero, f.pendiente]))

describe('a qué carga va cada factura', () => {
  it('la de diciembre apuntada en enero entra con su asiento, en enero, y con su fecha', () => {
    const s = sociedad([compra(1, 20250310), compra(1, 20260110)], [factura('2', 1, 20250310), factura('2', 1, 20260110, 10000, { numero: 'DIC', fechaFactura: 20251228 })])
    expect(s.ejerciciosDeAntes).toEqual(['2025', '2026'])
    expect(s.ejercicio('2025').facturas.map((f) => f.numero)).toEqual(['P-1'])
    expect(s.ejercicio('2026').facturas).toMatchObject([{ numero: 'DIC', fecha: '2025-12-28', asiento: '2.1|2026-01-10' }])
  })
  it('hasta el día de inicio, su ejercicio; desde ese día, en trozos', () => {
    const s = sociedad([compra(1, 20260930), compra(2, 20261001), venta(1, 20261115)], [factura('2', 1, 20260930), factura('2', 2, 20261001), factura('1', 1, 20261115)])
    expect(s.ejercicio('2026').asientos.map((a) => a.fecha)).toEqual(['2026-09-30'])
    const [t, ...mas] = s.desdeElInicio(new Set())
    expect(mas).toEqual([])
    expect(t.asientos.map((a) => a.fecha)).toEqual(['2026-10-01', '2026-11-15'])
    expect(t.facturas.map((f) => [f.libro, f.asiento])).toEqual([['recibidas', '2.2|2026-10-01'], ['expedidas', '1.1|2026-11-15']])
  })
  it('sin fecha de factura, la de su asiento', () => {
    const s = sociedad([compra(1, 20260310)], [factura('2', 1, 20260310, 10000, { fechaFactura: 99 })])
    expect(s.ejercicio('2026').facturas[0].fecha).toBe('2026-03-10')
  })
  it('el IVA del asiento lleva el tipo de SU factura, aunque otra del mismo día tenga la misma cuota', () => {
    const s = sociedad([compra(1, 20260310), compra(2, 20260310)], [factura('2', 1, 20260310, 10000), factura('2', 2, 20260310, 10000, { tramos: [{ base: 5000, tipo: 10, cuota: 500 }, { base: 7619, tipo: 21, cuota: 1600 }] })])
    const iva = s.ejercicio('2026').asientos.map((a) => a.apuntes.filter((x) => x.iva).map((x) => x.iva!.tipo))
    expect(iva).toEqual([[21], [10, 21]])
  })
})

describe('las emitidas sin ninguna cifra en el número', () => {
  it('van con el número de su asiento, en su serie, y no chocan con las que sí la llevan', () => {
    const s = sociedad([venta(1, 20261001), venta(4, 20261031), venta(5, 20261130)],
      [factura('1', 1, 20261001, 10000, { numero: '0004' }), factura('1', 4, 20261031, 10000, { numero: 'MAYO' }), factura('1', 5, 20261130, 10000, { numero: '0' })])
    expect(s.desdeElInicio(new Set())[0].facturas.map((f) => [f.numero, f.serie, f.numeroSolo])).toEqual([['0004', null, '0004'], ['MAYO', 'ERP10-1', '4'], ['0', 'ERP10-1', '5']])
  })
})

describe('la serie de las emitidas con el número muy largo', () => {
  it('dos facturas distintas con el mismo final no comparten serie', () => {
    const s = sociedad([venta(1, 20261001), venta(2, 20261031), venta(3, 20261031)],
      [factura('1', 1, 20261001, 10000, { numero: '102026111111110A001' }), factura('1', 2, 20261031, 10000, { numero: '102026222222220A001' }), factura('1', 3, 20261031, 10000, { numero: 'F-12' })])
    const fs = s.desdeElInicio(new Set())[0].facturas
    expect(fs.map((f) => [f.numero, f.numeroSolo])).toEqual([['102026111111110A001', '001'], ['102026222222220A001', '001'], ['F-12', '12']])
    expect(new Set(fs.map((f) => f.serie)).size).toBe(3)
    for (const f of fs) expect(f.serie).toMatch(/^[A-Z0-9][A-Z0-9-]{0,9}$/)   // lo que admite la base
  })
  it('la que cabe no cambia, y la que no cabe da siempre lo mismo', () => {
    expect(['F', '2026/1/', null, 'ABCDEFGHIJ'].map(serieQueCabe)).toEqual(['F', '2026/1/', null, 'ABCDEFGHIJ'])
    expect(serieQueCabe('102026111111110A')).toBe(serieQueCabe('102026111111110A'))
    expect(serieQueCabe('ABCDEFG-HIJK-----')).toMatch(/^[A-Z0-9][A-Z0-9-]{0,9}$/)
  })
})

describe('las emitidas sin I.V.A. van al libro en su línea de venta', () => {
  type T = FacturaT['tramos'][number]
  const sin = (base: number): T => ({ base, tipo: 0, cuota: 0 })
  const lineas = (ls: L[], tramos: T[], x: Partial<SociedadLeida> = {}) => {
    const s = sociedad([asiento('1', 1, 20261005, ls)], [factura('1', 1, 20261005, 10000, { tramos, total: ls[0][1] - ls[0][2] })], x)
    return s.desdeElInicio(new Set())[0].asientos[0].apuntes.filter((y) => y.cuenta !== '43000001').map((y) => [y.cuenta, y.debe, y.haber, y.iva ? `${y.iva.tipo}% de ${y.iva.base}${y.iva.exento ? ' exento' : ''}` : '-'])
  }
  it('toda sin I.V.A., con y sin suplido: la línea entera', () => {
    expect(lineas([['43000001', 10000, 0], ['70000000', 0, 10000]], [sin(10000)])).toEqual([['70000000', 0, 10000, '0% de 10000 exento']])
    expect(lineas([['43000001', 11000, 0], ['70000000', 0, 10000], ['55500000', 0, 1000]], [sin(10000)])).toEqual([['70000000', 0, 10000, '0% de 10000 exento'], ['55500000', 0, 1000, '-']])
  })
  it('una parte con I.V.A. y otra sin él en la misma cuenta: se parte la línea, y la cuenta suma lo mismo', () => {
    expect(lineas([['43000001', 12100, 0], ['70000000', 0, 11680], ['47700000', 0, 420]], [{ base: 2000, tipo: 21, cuota: 420 }, sin(9000), sin(680)])).toEqual([
      ['70000000', 0, 2000, '-'], ['70000000', 0, 9680, '0% de 9680 exento'], ['47700000', 0, 420, '21% de 2000']])
  })
  it('VEX4 · la parte sin I.V.A. que resta: se parte la línea si suma justo todas las bases; si no, no se adivina', () => {
    const t21 = { base: 12000, tipo: 21, cuota: 2520 }
    expect(lineas([['43000001', 13520, 0], ['70500000', 0, 11000], ['47700021', 0, 2520]], [t21, sin(-1000)])).toEqual([
      ['70500000', 0, 12000, '-'], ['70500000', 0, -1000, '0% de -1000 exento'], ['47700021', 0, 2520, '21% de 12000']])
    // El abono de esa factura, en el debe.
    expect(lineas([['43000001', 0, 13520], ['70500000', 11000, 0], ['47700021', 2520, 0]], [{ base: -12000, tipo: 21, cuota: -2520 }, sin(1000)]).slice(0, 2)).toEqual([
      ['70500000', 12000, 0, '-'], ['70500000', -1000, 0, '0% de 1000 exento']])
    // Si la venta no suma las bases, o la parte con I.V.A. no va a entrar en el libro, tampoco entra sola la que resta.
    const exentas = (ls: L[], tramos: T[]) => lineas(ls, tramos).filter((y) => String(y[3]).includes('exento'))
    expect(exentas([['43000001', 13620, 0], ['70500000', 0, 11100], ['47700021', 0, 2520]], [t21, sin(-1000)])).toEqual([])
    expect(exentas([['43000001', 14020, 0], ['70500000', 0, 11500], ['47700021', 0, 2520]], [t21, sin(-1000), { base: 500, tipo: null, cuota: 0 }])).toEqual([])
    expect(exentas([['43000001', 13519, 0], ['70500000', 0, 11000], ['47700021', 0, 2519]], [t21, sin(-1000)])).toEqual([])
    expect(exentas([['43000001', 13520, 0], ['70500000', 0, 11000], ['47700021', 0, 2000], ['47700010', 0, 520]], [t21, sin(-1000)])).toEqual([])
  })
  it('cada parte en su cuenta: la que coincide', () => {
    expect(lineas([['43000001', 11420, 0], ['70000000', 0, 2000], ['75000000', 0, 9000], ['47700000', 0, 420]], [{ base: 2000, tipo: 21, cuota: 420 }, sin(9000)])).toEqual([
      ['70000000', 0, 2000, '-'], ['75000000', 0, 9000, '0% de 9000 exento'], ['47700000', 0, 420, '21% de 2000']])
  })
  it('el abono, con su signo, esté en el debe o en negativo en el haber', () => {
    expect(lineas([['43000001', 0, 10000], ['70000000', 10000, 0]], [sin(-10000)])).toEqual([['70000000', 10000, 0, '0% de -10000 exento']])
    expect(lineas([['43000001', -10000, 0], ['70000000', 0, -10000]], [sin(-10000)])).toEqual([['70000000', 0, -10000, '0% de -10000 exento']])
  })
  it('cada tipo de I.V.A. en su cuenta (ALT10): cada cuota al libro con su base, y si no casan uno a uno no se adivina', () => {
    const t21 = { base: 2000, tipo: 21, cuota: 420 }, t4 = { base: 1000, tipo: 4, cuota: 40 }
    const venta: L[] = [['43000001', 3460, 0], ['70000000', 0, 3000], ['47700004', 0, 40], ['47700021', 0, 420]]
    expect(lineas(venta, [t21, t4])).toEqual([['70000000', 0, 3000, '-'], ['47700004', 0, 40, '4% de 1000'], ['47700021', 0, 420, '21% de 2000']])
    // Con una parte sin I.V.A., esa va en la línea de venta y no sale otra a cero.
    expect(lineas([['43000001', 3960, 0], ['70000000', 0, 3000], ['75000000', 0, 500], ['47700004', 0, 40], ['47700021', 0, 420]], [t21, t4, sin(500)])).toEqual([
      ['70000000', 0, 3000, '-'], ['75000000', 0, 500, '0% de 500 exento'], ['47700004', 0, 40, '4% de 1000'], ['47700021', 0, 420, '21% de 2000']])
    // El abono, en el debe.
    expect(lineas([['43000001', 0, 3460], ['70000000', 3000, 0], ['47700004', 40, 0], ['47700021', 420, 0]], [{ base: -2000, tipo: 21, cuota: -420 }, { base: -1000, tipo: 4, cuota: -40 }])
      .map((y) => String(y[3]).split(' ')[0])).toEqual(['-', '4%', '21%'])
    const enElLibro = (tramos: T[]) => lineas(venta, tramos).filter((y) => y[3] !== '-')
    expect(enElLibro([t21, { base: 1000, tipo: 4, cuota: 41 }])).toEqual([])          // una no casa
    expect(enElLibro([t21, t4, { base: 100, tipo: 10, cuota: 10 }])).toEqual([])      // sobra un tramo
    expect(enElLibro([t21, { base: 1000, tipo: null, cuota: 40 }])).toEqual([])       // sin saber el tipo
    expect(enElLibro([t21, { base: 533, tipo: 7.5, cuota: 40 }])).toEqual([])         // un tipo que ya no está vigente: entera o nada
    // La misma cuota en dos tipos: lo dice la cuenta (…10, …04); si no lo dice, no se adivina.
    const misma = (a: string, b: string) => lineas([['43000001', 3080, 0], ['70000000', 0, 3000], [a, 0, 40], [b, 0, 40]], [t4, { base: 400, tipo: 10, cuota: 40 }]).filter((y) => y[3] !== '-').map((y) => [y[0], y[3]])
    expect(misma('47700010', '47700004')).toEqual([['47700010', '10% de 400'], ['47700004', '4% de 1000']])
    expect(misma('47700001', '47700002')).toEqual([])
    expect(misma('47700010', '47700002')).toEqual([])
  })
  it('la recibida con cada tipo en su cuenta (ALT10): al libro de recibidas, también su abono y con una parte sin I.V.A.', () => {
    const recibida = (ls: L[], tramos: T[], total: number) => sociedad([asiento('2', 1, 20261005, ls)], [factura('2', 1, 20261005, 10000, { tramos, total })])
      .desdeElInicio(new Set())[0].asientos[0].apuntes.map((y) => [y.cuenta, y.debe, y.haber, y.iva ? `${y.iva.tipo}% de ${y.iva.base} ${y.iva.libro}` : '-']).filter((y) => y[3] !== '-')
    const t = [{ base: 2000, tipo: 21, cuota: 420 }, { base: 1000, tipo: 10, cuota: 100 }]
    expect(recibida([['62900000', 3000, 0], ['47200010', 100, 0], ['47200021', 420, 0], ['40000001', 0, 3520]], t, 3520)).toEqual([
      ['47200010', 100, 0, '10% de 1000 received'], ['47200021', 420, 0, '21% de 2000 received']])
    expect(recibida([['62900000', 0, 3000], ['47200010', 0, 100], ['47200021', 0, 420], ['40000001', 3520, 0]], t.map((x) => ({ ...x, base: -x.base, cuota: -x.cuota })), -3520).map((y) => [y[0], y[1], y[2], String(y[3]).split('%')[0]])).toEqual([
      ['47200010', 0, 100, '10'], ['47200021', 0, 420, '21']])
    // La parte sin I.V.A. va en una línea a cero con su base; un tramo con tipo y sin cuota, no.
    expect(recibida([['62900000', 3500, 0], ['47200010', 100, 0], ['47200021', 420, 0], ['40000001', 0, 4020]], [...t, sin(500), { base: 900, tipo: 21, cuota: 0 }], 4020)).toEqual([
      ['47200010', 100, 0, '10% de 1000 received'], ['47200010', 0, 0, '0% de 500 received'], ['47200021', 420, 0, '21% de 2000 received']])
  })
  it('no se adivina: solo suplidos, dos líneas que no lo aclaran o un cliente de fuera de España sin su tipo de ERP10', () => {
    expect(lineas([['43000001', 1000, 0], ['55500000', 0, 1000]], [sin(0)])).toEqual([['55500000', 0, 1000, '-']])
    expect(lineas([['43000001', 12420, 0], ['70000000', 0, 6000], ['75000000', 0, 6000], ['47700000', 0, 420]], [{ base: 2000, tipo: 21, cuota: 420 }, sin(10000)]).map((y) => y[3]).filter((y) => y.toString().includes('exento'))).toEqual([])
    const exenta = (pais: string, nif: string, tipoErp: number | null = null) => {
      const s = sociedad([asiento('1', 1, 20261005, [['43000001', 10000, 0], ['70000000', 0, 10000]])], [factura('1', 1, 20261005, 10000, { tramos: [sin(10000)], total: 10000, nif, tipoErp })],
        { subcuentas: PLAN.map((c) => (c.codigo === '43000001' ? { ...c, pais, nif } : c)) })
      return s.desdeElInicio(new Set())[0].asientos[0].apuntes.some((y) => y.iva?.exento)
    }
    // Española: por su N.I.F. o, sin él, por el país de su cliente (o si no lo dice).
    expect([exenta('ES', 'A00000000'), exenta('PT', 'A00000000'), exenta('', '00000000T'), exenta('ES', ''), exenta('', '')]).toEqual([true, true, true, true, true])
    // De fuera: por su N.I.F. aunque el país falte o esté mal, por el país si no hay N.I.F., y por su tipo en ERP10.
    expect([exenta('PT', 'PT500000000'), exenta('', 'PT500000000'), exenta('ES', 'PT500000000'), exenta('US', ''), exenta('ES', 'A00000000', 5)]).toEqual([false, false, false, false, false])
    // VEX3 · Con su tipo de ERP10, manda él: corriente (1), inversión del sujeto pasivo (6) o intracomunitaria (7), sea de donde sea el cliente.
    expect([exenta('PT', 'PT500000000', 1), exenta('US', '', 6), exenta('ES', 'A00000000', 6), exenta('PT', 'PT500000000', 7)]).toEqual([true, true, true, true])
  })
  it('VEX3 · la emitida sin I.V.A. dice qué operación es, por su tipo de ERP10', () => {
    const op = (tipoErp: number | null, tramos: T[] = [sin(10000)], serie = '1') => sociedad([asiento(serie, 1, 20261005, serie === '1' ? [['43000001', 10000, 0], ['70000000', 0, 10000]] : [['62900000', 10000, 0], ['40000001', 0, 10000]])],
      [factura(serie, 1, 20261005, 10000, { tramos, total: 10000, tipoErp })]).desdeElInicio(new Set())[0].facturas[0].operacionIva
    expect([op(6), op(7), op(1), op(5), op(null)]).toEqual(['S2', 'E5', undefined, undefined, undefined])
    // Toda con I.V.A., solo suplidos o una recibida: no lleva operación.
    expect([op(6, [{ base: 10000, tipo: 21, cuota: 2100 }]), op(6, [sin(0)]), op(7, [sin(10000)], '2')]).toEqual([undefined, undefined, undefined])
  })
})

describe('las cuentas y las fichas', () => {
  it('con el primer ejercicio va el plan entero; con el siguiente, solo lo que usa', () => {
    const s = sociedad([compra(1, 20250310), venta(1, 20260310)], [])
    expect(s.ejercicio('2025').cuentas).toHaveLength(PLAN.length)
    expect(s.ejercicio('2025').terceros.map((t) => t.codigo)).toEqual(['40000001', '40000002', '43000001'])
    expect(s.ejercicio('2026').cuentas.map((c) => c.codigo)).toEqual(['43000001', '47700000', '70000000'])
    expect(s.ejercicio('2026').terceros.map((t) => t.codigo)).toEqual(['43000001'])
  })
  it('si el primer año está vacío, el plan entero va con el que tenga algo', () => {
    const s = sociedad([venta(1, 20260310)], [])
    expect(s.ejerciciosDeAntes).toEqual(['2026'])
    expect(s.ejercicio('2026').cuentas).toHaveLength(PLAN.length)
  })
})

describe('lo que queda pendiente', () => {
  const APERTURA = asiento('9', 1, 20260101, [['57200000', 12100, 0], ['40000001', 0, 12100]], { tipo: 3 })
  const CIERRE = asiento('9', 9, 20251231, [['40000001', 12100, 0], ['57200000', 0, 12100]], { tipo: 5 })
  it('el cierre y la apertura no son pagos: la de 2025 sin pagar sigue pendiente', () => {
    const s = sociedad([compra(1, 20250310), CIERRE, APERTURA], [factura('2', 1, 20250310)])
    expect(quePende(s.ejercicio('2025'))).toEqual({ 'P-1': 12100 })
  })
  it('una de 2025 pagada en 2026 está pagada', () => {
    const s = sociedad([compra(1, 20250310), CIERRE, APERTURA, pago(1, 20260210, 12100, 'Pago P-1')], [factura('2', 1, 20250310)])
    expect(quePende(s.ejercicio('2025'))).toEqual({ 'P-1': 0 })
  })
  it('un pago parcial con su número baja la suya, no la última', () => {
    const s = sociedad([compra(1, 20260310), compra(2, 20260410), pago(1, 20260420, 2100, 'Pago P-1')], [factura('2', 1, 20260310), factura('2', 2, 20260410)])
    expect(quePende(s.ejercicio('2026'))).toEqual({ 'P-1': 10000, 'P-2': 12100 })
  })
  it('un pago que no se sabe de cuál es: el saldo, entre las más nuevas, y nunca más que el saldo', () => {
    const s = sociedad([compra(1, 20260310), compra(2, 20260410), pago(1, 20260420, 15000)], [factura('2', 1, 20260310), factura('2', 2, 20260410)])
    expect(quePende(s.ejercicio('2026'))).toEqual({ 'P-1': 0, 'P-2': 9200 })
  })
  it('la deuda de antes de lo leído no se le carga a una factura pagada', () => {
    const deuda = asiento('9', 1, 20250101, [['57200000', 10000, 0], ['40000001', 0, 10000]], { tipo: 3 })
    const s = sociedad([deuda, compra(1, 20260310), pago(1, 20260410, 12100, 'Pago P-1')], [factura('2', 1, 20260310)])
    expect(quePende(s.ejercicio('2026'))).toEqual({ 'P-1': 0 })
  })
  it('un pago que no dice qué paga no toca la que ya está pagada por su número', () => {
    const s = sociedad([compra(1, 20260310), compra(2, 20260311), compra(3, 20260312), pago(1, 20260410, 12100, 'Pago P-3'), pago(2, 20260411, 12100, 'Transferencia')],
      [factura('2', 1, 20260310), factura('2', 2, 20260311), factura('2', 3, 20260312)])
    expect(quePende(s.ejercicio('2026'))).toEqual({ 'P-1': 0, 'P-2': 12100, 'P-3': 0 })
  })
  it('miles de facturas en una sola cuenta caben en el tiempo del servidor', () => {
    const n = 4000, dia = (i: number) => 20260101 + (i % 28)
    const asientos = Array.from({ length: n }, (_, i) => venta(i + 1, dia(i)))
    const cobros = Array.from({ length: n - 3 }, (_, i) => asiento('4', i + 1, 20260301, [['57200000', 12100, 0], ['43000001', 0, 12100]], { concepto: i % 2 ? `Cobro F-${i + 1}` : 'Cobro' }))
    const facturas = Array.from({ length: n }, (_, i) => factura('1', i + 1, dia(i)))
    const t = process.cpuUsage()
    const s = sociedad([...asientos, ...cobros], facturas)
    const { user } = process.cpuUsage(t)
    expect(Object.values(quePende(s.ejercicio('2026'))).reduce((a: number, x) => a + (x ?? 0), 0)).toBe(3 * 12100)
    expect(user / 1e6).toBeLessThan(2)   // comparando todas con todos eran 8 a 15 s
  })
  it('con retención, el total de ERP10 ya es lo que se paga: no se le quita otra vez', () => {
    const ret = { retencion: { tipo: 15, importe: 1500 }, total: 10600 }
    const conRet = (documento: number, fecha: number) => asiento('2', documento, fecha, [['62900000', 10000, 0], ['47200000', 2100, 0], ['47510000', 0, 1500], ['40000001', 0, 10600]])
    const s = sociedad([conRet(1, 20260310), conRet(2, 20260410), pago(1, 20260420, 10600)], [factura('2', 1, 20260310, 10000, ret), factura('2', 2, 20260410, 10000, ret)], { subcuentas: [...PLAN, cuenta('47510000')] })
    expect(quePende(s.ejercicio('2026'))).toEqual({ 'P-1': 0, 'P-2': 10600 })
    expect(s.ejercicio('2026').facturas.map((f) => [f.total, f.retencion?.importe])).toEqual([[10600, 1500], [10600, 1500]])
  })
  it('un pago posterior al día de inicio también cuenta para la de antes', () => {
    const s = sociedad([compra(1, 20260310), pago(1, 20261110, 12100, 'Pago P-1')], [factura('2', 1, 20260310)])
    expect(quePende(s.ejercicio('2026'))).toEqual({ 'P-1': 0 })
  })
  it('sin cuenta de tercero no se sabe: nulo, no cero', () => {
    const s = sociedad([venta(1, 20260310), venta(2, 20260311)], [factura('1', 1, 20260310), factura('1', 2, 20260311, 10000, { cuenta: '' })])
    expect(quePende(s.ejercicio('2026'))).toEqual({ 'F-1': 12100, 'F-2': null })
  })
  it('un cobro del 31 de diciembre que habla de un cierre de caja no es el cierre', () => {
    expect(esCierre(asiento('6', 1, 20251231, [], { concepto: 'Cierre de caja' }))).toBe(false)
    expect(esCierre(asiento('9', 1, 20251231, [], { concepto: 'Cierre del ejercicio' }))).toBe(true)
    expect(esApertura(asiento('9', 1, 20260102, [], { tipo: 3 }))).toBe(false)
  })
})

describe('desde el día de inicio', () => {
  it('sin los que van a cero ni los que ya están, y 40 en cada trozo', () => {
    const muchos = Array.from({ length: 85 }, (_, i) => compra(i + 1, 20261110))
    const s = sociedad([...muchos, asiento('5', 1, 20261111, [['62900000', 0, 0], ['57200000', 0, 0]])], [])
    expect(s.desdeElInicio(new Set()).map((t) => t.asientos.length)).toEqual([40, 40, 5])
    expect(s.desdeElInicio(new Set(['2026|2|1', '2026|2|85'])).map((t) => t.asientos.length)).toEqual([40, 40, 3])
    expect(s.desdeElInicio(new Set())[0].cuentas.map((c) => c.codigo)).toEqual(['40000001', '47200000', '62900000'])
  })
})

describe('las facturas que no entran, cada una con su motivo', () => {
  it('lo que no se manda y lo que la base ha apartado', () => {
    const cero = asiento('2', 3, 20261112, [['62900000', 0, 0], ['40000001', 0, 0]])
    const s = sociedad([compra(1, 20260310), cero, asiento('8', 1, 20260311, [['62900000', 5, 0], ['57200000', 0, 5]])],
      [factura('2', 1, 20260310), factura('2', 3, 20261112, 0), factura('2', 77, 20261113), factura('8', 1, 20260311, 100, { cuenta: '' })])
    const mirar = [
      { que: 'factura', frase: 'La factura A-1 de INVENTADO ya estaba en Sumied: no se ha traído otra vez.' },
      { que: 'factura', frase: 'La factura A-2 de INVENTADO ya estaba en Sumied: su asiento ha entrado, la factura no se ha traído otra vez.' },
      { que: 'factura', frase: 'La factura emitida X no tiene un número que Sumied pueda guardar: no se ha traído.' },
      { que: 'factura', frase: 'Ya hay en Sumied una factura emitida F-1 del 2026: la F-1 de ERP10 no se ha traído.' },
      // Esta sí entró, sin su retención; y lo de los terceros no es una factura.
      { que: 'factura', frase: 'La factura A-3 de INVENTADO lleva una retención de 1,00 € que no sé de qué tipo es: se ha traído sin ella. Pónsela al repasarla.' },
      { que: 'tercero', frase: 'El proveedor INVENTADO (B00000000) ya estaba en Sumied: se ha enlazado a la cuenta 40000001; lo demás de su ficha no se toca.' },
    ]
    const r = s.motivosDeFuera([{ counts: { fuera_facturas: 4 }, mirar }, { counts: {}, mirar: null }])
    expect(r.map((m) => m.n)).toEqual([1, 2, 4, 1, 1, 2])
  })
  it('si ha entrado todo, ninguno', () => {
    expect(sociedad([compra(1, 20260310)], [factura('2', 1, 20260310)]).motivosDeFuera([{ counts: { fuera_facturas: 0 }, mirar: [] }])).toEqual([])
  })
})
