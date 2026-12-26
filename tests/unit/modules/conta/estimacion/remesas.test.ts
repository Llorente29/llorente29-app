// tests/unit/modules/conta/estimacion/remesas.test.ts
//
// BAN2 · Las remesas de GoCardless en «Revisar el banco» (estimación): qué remesa es cada abono (con el criterio de Bancos,
// abonoDeGocardless), cuándo no se casa y por qué, los cobros sin factura y los contadores con las comisiones. Datos
// inventados (T11). La población real (las 45 remesas de la autónoma) se pasó fuera del repositorio, en solo lectura: el
// recuento va en la descripción del PR.

import { describe, expect, it } from 'vitest'
import { conComisiones, dobles, facturaDelMes, mesSinFactura, noCuadra, nombreMes, remesaDe, remesasLeibles, sinFactura, textoDoble, textoEnFactura, textoRemesa, type Comision, type FacturaGcMes, type Remesa } from '@/modules/conta/estimacion/remesas'
import type { Movimiento } from '@/modules/conta/estimacion/banco'

const mov = (id: string, fecha: string, importe: number, concepto = 'TRANSFER INMEDIATA · GOCARDLESS SAS'): Movimiento => ({ id, fecha, importe, concepto, cuentaId: 'c1' })
const conF = (id: string, fecha: string, importe: number, enLibro = true) => ({ id, fecha, importe, descripcion: 'Cuota de ejemplo', facturas: [{ id: `f-${id}`, numero: `2026/1/${id}`, enLibro }] })
const remesa = (id: string, llegada: string, neto: number, extra: Partial<Remesa> = {}): Remesa => ({
  id, llegada, neto, comision: 272, referencia: null, casadaEnBancos: null,
  cobros: [conF(`${id}a`, llegada, 5300), conF(`${id}b`, llegada, 5300), conF(`${id}c`, llegada, 5900)], ...extra,
})

describe('remesaDe', () => {
  it('casa la única remesa con el mismo neto ese día, si el banco nombra a GoCardless', () => {
    const l = remesaDe(mov('m1', '2026-11-18', 16688), [remesa('PO1', '2026-11-18', 16688), remesa('PO2', '2026-11-19', 15789)], new Map())
    expect(l).toEqual({ tipo: 'casa', remesa: expect.objectContaining({ id: 'PO1' }), porBancos: false })
  })
  it('admite unos días de margen (hasta 4), no más', () => {
    expect(remesaDe(mov('m1', '2026-11-20', 16688), [remesa('PO1', '2026-11-18', 16688)], new Map())?.tipo).toBe('casa')
    expect(remesaDe(mov('m1', '2026-11-25', 16688), [remesa('PO1', '2026-11-18', 16688)], new Map())).toBeNull()
  })
  it('un cargo o un importe distinto no es una remesa', () => {
    expect(remesaDe(mov('m1', '2026-11-18', -16688), [remesa('PO1', '2026-11-18', 16688)], new Map())).toBeNull()
    expect(remesaDe(mov('m1', '2026-11-18', 16689), [remesa('PO1', '2026-11-18', 16688)], new Map())).toBeNull()
  })
  it('con dos remesas iguales esos días no casa y dice cuáles', () => {
    const l = remesaDe(mov('m1', '2026-08-19', 15789), [remesa('PO1', '2026-08-18', 15789), remesa('PO2', '2026-08-20', 15789)], new Map())
    expect(l?.tipo).toBe('no')
    expect(l && l.tipo === 'no' && l.porque).toBe('Hay 2 remesas de GoCardless de 157,89 € esos días (18/08, 20/08): no se casa sola porque no se sabe cuál es. Míralo en GoCardless.')
  })
  it('no coge dos veces la misma remesa: la que ya tiene otro movimiento no cuenta', () => {
    const rs = [remesa('PO1', '2026-08-18', 15789), remesa('PO2', '2026-08-20', 15789)]
    expect(remesaDe(mov('m2', '2026-08-19', 15789), rs, new Map([['PO1', 'm1']]))).toEqual({ tipo: 'casa', remesa: expect.objectContaining({ id: 'PO2' }), porBancos: false })
    expect(remesaDe(mov('m3', '2026-08-19', 15789), rs, new Map([['PO1', 'm1'], ['PO2', 'm2']]))).toBeNull()
  })
  it('si el banco no nombra a GoCardless, no casa sola', () => {
    const l = remesaDe(mov('m1', '2026-11-18', 16688, 'TRANSFER INMEDIATA · ORDENANTE DE EJEMPLO'), [remesa('PO1', '2026-11-18', 16688)], new Map())
    expect(l?.tipo).toBe('no')
    expect(l && l.tipo === 'no' && l.porque).toContain('el banco no nombra a GoCardless')
  })
  it('el casado del agente de Bancos manda: ese movimiento es esa remesa (solo se lee)', () => {
    const rs = [remesa('PO1', '2026-11-18', 16688, { casadaEnBancos: 'm1' })]
    expect(remesaDe(mov('m1', '2026-11-18', 16688, 'CUALQUIER CONCEPTO'), rs, new Map())).toEqual({ tipo: 'casa', remesa: expect.objectContaining({ id: 'PO1' }), porBancos: true })
    // Y no se le da a otro movimiento.
    expect(remesaDe(mov('m9', '2026-11-18', 16688), rs, new Map())).toBeNull()
  })
  it('sin ninguna factura en el libro no casa y lo dice', () => {
    const r = remesa('PO1', '2026-06-19', 7307, { cobros: [{ id: 'c1', fecha: '2026-06-15', importe: 7420, descripcion: 'Cuota de ejemplo', facturas: [] }] })
    const l = remesaDe(mov('m1', '2026-06-19', 7307), [r], new Map())
    expect(l).toEqual({ tipo: 'no', remesa: r, porque: 'Remesa de GoCardless del 19/06 · su único cobro no tiene su factura en el libro: no se casa hasta que la tenga.' })
  })
})

describe('textoRemesa y sinFactura', () => {
  it('el porqué de la fila, en una línea', () => {
    expect(textoRemesa(remesa('PO1', '2026-11-18', 16688))).toBe('Remesa de GoCardless del 18/11 · 3 cobros de facturas que ya están en el libro')
    expect(sinFactura(remesa('PO1', '2026-11-18', 16688))).toBeNull()
  })
  it('un cobro sin factura se dice en la fila, con su fecha, su concepto y su importe', () => {
    const r = remesa('PO1', '2026-11-18', 16688, { cobros: [conF('a', '2026-11-14', 5300), { id: 'b', fecha: '2026-11-15', importe: 5300, descripcion: 'Cuota de noviembre', facturas: [] }] })
    expect(textoRemesa(r)).toBe('Remesa de GoCardless del 18/11 · 1 cobro de facturas que ya están en el libro')
    expect(sinFactura(r)).toBe('1 cobro de esta remesa no tiene factura: 15/11 · Cuota de noviembre · 53,00 €.')
    expect(mesSinFactura(r)).toBe('2026-11')
  })
  it('atado a una factura que no está en el libro, también, y lo dice', () => {
    const r = remesa('PO1', '2026-11-18', 16688, { cobros: [conF('a', '2026-11-14', 5300), conF('b', '2026-11-16', 6000, false)] })
    expect(sinFactura(r)).toBe('1 cobro de esta remesa no tiene factura: 16/11 · Cuota de ejemplo · 60,00 € (su factura 2026/1/b no está en el libro).')
  })
  it('muchos: los tres primeros y cuántos más', () => {
    const r = remesa('PO1', '2026-11-17', 464596, { cobros: Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, fecha: '2026-11-12', importe: 6000, descripcion: null, facturas: [] })) })
    expect(sinFactura(r)).toBe('5 cobros de esta remesa no tienen factura: 12/11 · sin concepto · 60,00 €; 12/11 · sin concepto · 60,00 €; 12/11 · sin concepto · 60,00 € y 2 más.')
  })
})

describe('conComisiones', () => {
  it('las comisiones por aprobar cuentan en «Por aprobar»; las decididas, no', () => {
    const c = (id: string, estado: Comision['estado'], importe: number): Comision => ({ id, movimientoId: 'm', payout: 'p', fecha: '2026-11-18', importe, estado, facturaId: null, grupo: '21', concepto: 'x', porque: 'y', otroId: null, lote: null, quien: null, cuando: null })
    const base = { cargosSinGasto: { n: 1, importe: 1000 }, porAprobar: { n: 2, importe: 5000 }, abonosSinIngreso: { n: 0, importe: 0 } }
    expect(conComisiones(base, [c('a', 'por_aprobar', 272), c('b', 'aprobado', 261), c('c', 'por_aprobar', 449)]).porAprobar).toEqual({ n: 4, importe: 5721 })
  })
})

describe('la factura mensual de GoCardless (Julio, 13/12)', () => {
  const c = (id: string, fecha: string, estado: Comision['estado']): Comision => ({ id, movimientoId: 'm', payout: 'p', fecha, importe: 272, estado, facturaId: null, grupo: '21', concepto: 'x', porque: 'y', otroId: null, lote: null, quien: null, cuando: null })
  const nov: FacturaGcMes = { mes: '2026-11', comisiones: 9824, cuadra: false, factura: { id: 'f1', numero: 'GC-EJEMPLO-11', fecha: '2026-12-08', total: 9500, enLibro: true } }
  const dic: FacturaGcMes = { mes: '2026-12', comisiones: 96, cuadra: false, factura: null }
  it('la fila dice en qué factura va, con el mes de las remesas', () => {
    expect(nombreMes('2026-11')).toBe('noviembre')
    expect(textoEnFactura(nov)).toBe('Va en la factura de GoCardless de noviembre (n.º GC-EJEMPLO-11)')
    expect(facturaDelMes(c('a', '2026-11-18', 'en_factura'), [nov, dic])).toBe(nov)
    expect(facturaDelMes(c('b', '2026-12-03', 'por_aprobar'), [nov, dic])).toBeNull()
    expect(textoDoble(nov)).toBe('Se aprobó suelta y la factura de GoCardless de noviembre (n.º GC-EJEMPLO-11) ya la lleva: cuenta dos veces.')
  })
  it('si no cuadra, las dos cifras; si cuadra o no hay factura, nada', () => {
    expect(noCuadra(nov)).toBe('Las comisiones de las remesas de noviembre suman 98,24 € y la factura de GoCardless, 95,00 €: no cuadran. No se aprueba nada solo: revisa la factura.')
    expect(noCuadra({ ...nov, cuadra: true })).toBeNull()
    expect(noCuadra(dic)).toBeNull()
  })
  it('una aprobada suelta de un mes con factura cuenta dos veces; la de un mes sin factura, no', () => {
    expect(dobles([c('a', '2026-11-18', 'aprobado'), c('b', '2026-11-19', 'en_factura'), c('d', '2026-12-03', 'aprobado')], [nov, dic]).map((x) => x.id)).toEqual(['a'])
  })
})

describe('remesasLeibles (BAN4)', () => {
  it('una remesa casada con facturas que vinieron de Cegid no se lee cobro a cobro; las demás, sí', () => {
    const rs = [remesa('PO1', '2026-10-15', 100), remesa('PO2', '2026-11-18', 100), remesa('PO3', '2026-11-19', 100)]
    const revs = [{ payout: 'PO1', documentoIds: ['e1', 'e2'] }, { payout: 'PO2', documentoIds: ['c1'] }, { payout: null, documentoIds: ['e2'] }]
    const facturas = [{ id: 'e1' }, { id: 'e2', deCegid: true as const }, { id: 'c1' }]
    expect([...remesasLeibles(rs, revs, facturas).keys()]).toEqual(['PO2', 'PO3'])
  })
})
