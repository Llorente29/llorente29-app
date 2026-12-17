// tests/unit/modules/conta/e9b/otraVia.test.ts
//
// E9b · paso 3 · «Cobrado por otra vía», lo que se calcula: qué pagaría un movimiento del banco (el motor K14), qué hará
// al guardar (sin emitir, sin Bitrix24), cuándo se puede y la frase de después con lo que dice la base. Importes como los
// de la maqueta (una cuota de 72,60 € y un movimiento de 74,60 €); ids, nombres y conceptos inventados (T11).

import { describe, expect, it } from 'vitest'
import { buscarMovimientos, fraseCobrado, loQueHaraOtraVia, loQuePaga, puedeOtraVia, type Movimiento } from '../../../../../src/modules/conta/facturacion/recibos/otraVia'
import type { FilaRecibo } from '../../../../../src/modules/conta/facturacion/recibos/modelo'

const fila = (x: Partial<FilaRecibo> = {}): FilaRecibo => ({
  clave: 'r4', reciboId: 'r4', numero: '2026-12/0004', partyId: 'p4', nombre: 'Persona Inventada', sinFicha: false, anulado: false, fase: 'aviso',
  debeCent: 7260, recargoCent: 200, mes: '2026-12',
  cuotasDebe: [{ gcId: 'PM1', fecha: '2026-12-04', cent: 7260, devuelta: true }], propuestas: [],
  ...x,
} as FilaRecibo)
const mov = (cent: number, fecha = '2026-12-09', x: Partial<Movimiento> = {}): Movimiento =>
  ({ id: 'm1', fecha, cent, via: 'transferencia', ordenante: 'PERSONA INVENTADA', concepto: 'TRANSFERENCIA DE PERSONA INVENTADA, REC 2026-12/0004', banco: 'Banco de Prueba', por: 'importe', porque: null, ...x })

describe('E9b · paso 3 · qué pagaría un movimiento (el motor K14)', () => {
  it('la cuota con sus gastos de devolución: 74,60 € = 72,60 € + 2,00 €', () => {
    expect(loQuePaga(mov(7460), fila())).toEqual({ cuotas: 1, ids: ['PM1'], pagaCent: 7260, recargoCent: 200, sobraCent: 0, quedaCent: 0 })
  })
  it('la cuota justa: sin gastos de devolución (no se enseñan)', () => {
    expect(loQuePaga(mov(7260), fila())).toEqual({ cuotas: 1, ids: ['PM1'], pagaCent: 7260, recargoCent: 0, sobraCent: 0, quedaCent: 0 })
  })
  it('el recargo es lo pagado de verdad menos la cuota, hasta 2,00 € por cuota; lo demás, cobro del mes', () => {
    expect(loQuePaga(mov(7310), fila()).recargoCent).toBe(50)
    expect(loQuePaga(mov(10000), fila())).toMatchObject({ recargoCent: 200, sobraCent: 2540 })
  })
  it('no alcanza: no paga nada (una cuota no se paga a medias)', () => {
    expect(loQuePaga(mov(5000), fila()).cuotas).toBe(0)
  })
  it('un movimiento de antes de la cuota no la paga', () => {
    expect(loQuePaga(mov(7460, '2026-12-01'), fila()).cuotas).toBe(0)
  })
  it('dos cuotas y un movimiento que paga la más antigua: sigue debiendo la otra', () => {
    const f = fila({ cuotasDebe: [{ gcId: 'PM0', fecha: '2026-11-04', cent: 7260, devuelta: true }, { gcId: 'PM1', fecha: '2026-12-04', cent: 7260, devuelta: true }], debeCent: 14520 })
    expect(loQuePaga(mov(7460), f)).toEqual({ cuotas: 1, ids: ['PM0'], pagaCent: 7260, recargoCent: 200, sobraCent: 0, quedaCent: 7260 })
  })
  it('lo que no se llegó a cargar no lo paga el banco (K14 solo paga devueltas)', () => {
    expect(loQuePaga(mov(7260), fila({ cuotasDebe: [{ gcId: 'PM1', fecha: '2026-12-04', cent: 7260, devuelta: false }] })).cuotas).toBe(0)
  })
})

describe('E9b · paso 3 · «Al guardar, Sumied»', () => {
  it('como la maqueta, sin emitir ni Bitrix24', () => {
    const l = loQueHaraOtraVia(fila(), mov(7460), loQuePaga(mov(7460), fila())).map((x) => `${x.antes ?? ''}${x.fuerte}${x.despues}`)
    expect(l).toEqual([
      'Da el recibo 2026-12/0004 por cobrado el 09/12 por transferencia.',
      'Apunta el cobro para facturar: la factura sale en el siguiente «Emitir lo nuevo» de «Facturar el mes», con fecha 09/12/2026 por 74,60 €: el recibo (72,60 €) y los gastos de devolución (2,00 €).',
      'Para los avisos: ya no se le reclama.',
    ])
    expect(l.join(' ')).not.toMatch(/Bitrix|Emite la factura/)
  })
  it('sin gastos de devolución, no los nombra', () => {
    expect(loQueHaraOtraVia(fila(), mov(7260), loQuePaga(mov(7260), fila()))[1].despues).toMatch(/: el recibo \(72,60 €\)\.$/)
  })
  it('en parte: los avisos siguen por lo que falta', () => {
    const f = fila({ cuotasDebe: [{ gcId: 'PM0', fecha: '2026-11-04', cent: 7260, devuelta: true }, { gcId: 'PM1', fecha: '2026-12-04', cent: 7260, devuelta: true }], debeCent: 14520 })
    const l = loQueHaraOtraVia(f, mov(7460), loQuePaga(mov(7460), f))
    expect(l[0].fuerte).toBe('pagado en parte el 09/12')
    expect(`${l[2].fuerte}${l[2].despues}`).toBe('Los avisos siguen por lo que falta: 72,60 €.')
  })
})

describe('E9b · paso 3 · cuándo se puede', () => {
  it('con lo que se debe y con ficha', () => expect(puedeOtraVia(fila())).toEqual({ puede: true, porque: null }))
  it('sin ficha, anulado, incobrable o sin deuda, no', () => {
    expect(puedeOtraVia(fila({ sinFicha: true, partyId: null })).porque).toBe('Antes hay que atar el pagador a su cliente')
    expect(puedeOtraVia(fila({ anulado: true })).porque).toBe('Está anulado: no es deuda')
    expect(puedeOtraVia(fila({ fase: 'incobrable' })).porque).toBe('Está dado por incobrable')
    expect(puedeOtraVia(fila({ debeCent: 0, cuotasDebe: [] })).porque).toBe('No debe nada')
    expect(puedeOtraVia(null).puede).toBe(false)
  })
})

describe('E9b · paso 3 · la frase de después (regla 8), con lo que dice la base', () => {
  const cruzado = { estado: 'casado', fecha: '2026-12-09', cent: 7460, via: 'transferencia', recargoCent: 200, cobroCent: 0, cuotas: ['PM1'] }
  it('cobrado: con el importe, sus partes y que los avisos se paran', () => {
    expect(fraseCobrado(fila(), cruzado)).toEqual({ bien: true, frase: '2026-12/0004 · Persona Inventada: cobrado el 09/12 por transferencia, 74,60 € (recibo 72,60 € + 2,00 € de gastos de devolución). La factura sale en el siguiente «Emitir lo nuevo». Los avisos se paran.' })
  })
  it('si la base no ha pagado ninguna cuota de este recibo, no es un éxito', () => {
    expect(fraseCobrado(fila(), { ...cruzado, cuotas: ['OTRA'] }).bien).toBe(false)
    expect(fraseCobrado(fila(), { ...cruzado, estado: 'por_confirmar' }).bien).toBe(false)
  })
})

describe('E9b · paso 3 · buscar otro movimiento', () => {
  const ms = [mov(7460, '2026-12-09', { id: 'a' }), mov(12000, '2026-12-11', { id: 'b', ordenante: 'OTRA EMPRESA INVENTADA', concepto: 'TRANSFERENCIA DE OTRA EMPRESA INVENTADA' })]
  it('los más recientes primero; por importe o por nombre', () => {
    expect(buscarMovimientos(ms, '').map((m) => m.id)).toEqual(['b', 'a'])
    expect(buscarMovimientos(ms, '74,60').map((m) => m.id)).toEqual(['a'])
    expect(buscarMovimientos(ms, '120,00 €').map((m) => m.id)).toEqual(['b'])
    expect(buscarMovimientos(ms, 'otra empresa').map((m) => m.id)).toEqual(['b'])
  })
})

describe('5hctz5 · un movimiento del banco de otra empresa de la cuenta', () => {
  const otra = { id: 'e-otra', nombre: 'Otra Empresa Inventada' }
  const dos = fila({ debeCent: 9540, recargoCent: 400, cuotasDebe: [
    { gcId: 'PMa', fecha: '2026-11-04', cent: 7420, devuelta: true }, { gcId: 'PMb', fecha: '2026-11-04', cent: 2120, devuelta: true }] })
  it('qué cuotas paga (las que caben, de la más antigua): las ids van a la base', () => {
    expect(loQuePaga(mov(24780, '2026-12-04', { otraEmpresa: otra }), dos)).toMatchObject({ cuotas: 2, ids: ['PMa', 'PMb'], pagaCent: 9540, quedaCent: 0 })
  })
  it('al guardar: aquí no hay factura, la hace la otra empresa; los avisos se paran', () => {
    const m = mov(24780, '2026-12-04', { otraEmpresa: otra })
    const l = loQueHaraOtraVia(dos, m, loQuePaga(m, dos))
    expect(l.map((x) => `${x.antes ?? ''}${x.fuerte}${x.despues}`)).toEqual([
      'Da el recibo 2026-12/0004 por cobrado el 04/12 por transferencia al banco de Otra Empresa Inventada: 2 cuotas (95,40 €).',
      'Aquí no hace factura: el cobro de 247,80 € es de Otra Empresa Inventada, que lo factura en su «Facturar el mes».',
      'Para los avisos: ya no se le reclama.',
    ])
  })
  it('se encuentra también por el nombre de la empresa', () => {
    const ms = [mov(24780, '2026-12-04', { id: 'mo', otraEmpresa: otra, ordenante: null, concepto: 'TRANSFER' }), mov(5000, '2026-12-05', { id: 'mp', ordenante: null, concepto: 'TRASPASO' })]
    expect(buscarMovimientos(ms, 'inventada').map((m) => m.id)).toEqual(['mo'])
  })
})
