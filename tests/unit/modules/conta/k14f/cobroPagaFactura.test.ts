// tests/unit/modules/conta/k14f/cobroPagaFactura.test.ts
//
// K14f · Si el cobro ya tiene factura, paga esa factura (_shared/cobro/porBanco.ts y _shared/cegidBanco.ts). Con los
// NÚMEROS reales del caso que lo destapó (QBO, medido el 10/12): una transferencia de 537,60 € del 12/11 que paga la factura
// 2026/1/2746 del 17/11 (537,60 €: servicios contables de octubre 80 + gestión laboral de octubre 160 + recargo 1,65 +
// abono M200 82,65 + aplazamiento SS 120, más IVA), y cuatro cuotas devueltas del cliente (05/10 193,60; 05/10 96,80;
// 29/10 145,20; 04/11 96,80). El nombre, el NIF y los identificadores son inventados (T11).

import { describe, expect, it } from 'vitest'
import {
  casarExtracto, facturaPrevia, recibosDeLaFactura, DIAS_ANTES_FACTURA,
  type ClienteBanco, type EntradaBanco, type FacturaPrevia, type ReciboSinCobrar,
} from '../../../../../supabase/functions/_shared/cobro/porBanco'
import { aDatos, aFilas } from '../../../../../supabase/functions/_shared/cobro/porBancoBd'
import { planCobro, type CobroBanco } from '../../../../../supabase/functions/_shared/cegidBanco'
import { TABLA_QBO } from '../../../../../supabase/functions/_shared/cegidMandar'

const A = 'p-cliente-a'
const CLIENTES: ClienteBanco[] = [{ partyId: A, nombre: 'CLIENTE INVENTADO ALFA SL', nif: '00000000T', nombresGc: [], ibans: [] }]
const ent = (id: string, fecha: string, euros: number): EntradaBanco =>
  ({ id, fecha, importeCent: Math.round(euros * 100), concepto: 'TRANSFER INMEDIATA, CLIENTE INVENTADO ALFA SL, CLIENTE INVENTADO ALFA SL, 1, Pago' })
const rec = (gcId: string, fecha: string, euros: number): ReciboSinCobrar => ({ gcId, partyId: A, fecha, importeCent: Math.round(euros * 100) })
const CUOTAS = [rec('PM-LABORAL-OCT', '2026-10-05', 193.6), rec('PM-GESTORIA-OCT', '2026-10-05', 96.8), rec('PM-APLAZ-OCT', '2026-10-29', 145.2), rec('PM-GESTORIA-NOV', '2026-11-04', 96.8)]
const L = (texto: string, euros: number, recargo = false) => ({ texto, totalCent: Math.round(euros * 100), recargo })
/** La 2026/1/2746 como la deja la lectura de ERP10: cada línea con su IVA (al 21 %). */
const F2746: FacturaPrevia = {
  numero: '2026/1/2746', alias: ['1/2746'], origen: 'erp10', partyId: A, fecha: '2026-11-17', totalCent: 53760,
  lineas: [L('SERVICIOS CONTABLES MES DE OCTUBRE', 96.8), L('GESTION LABORAL MES DE OCTUBRE', 193.6), L('Recargo Aplicado cobro devuelto', 2, true),
    L('ABONO IMPUESTO A SOCIEDADES M200', 100.01), L('APLAZAMIENTO DE DEUDA CON LA SEGURIDAD SOCIAL', 145.2)],
}
const COBRO = ent('mov-537', '2026-11-12', 537.6)

describe('K14f · un cobro con factura previa paga esa factura y no reparte', () => {
  it('ANTES (lo que hizo K14): repartida entre las cuatro cuotas, también la de noviembre', () => {
    const [c] = casarExtracto([COBRO], CLIENTES, CUOTAS)
    expect(c.recibos.map((r) => r.gcId).sort()).toEqual(['PM-APLAZ-OCT', 'PM-GESTORIA-NOV', 'PM-GESTORIA-OCT', 'PM-LABORAL-OCT'])
    expect(c.recargoCent).toBe(520)
  })

  it('AHORA: paga la 2026/1/2746; cuotas, solo las tres de octubre que cubre por sus líneas; la de noviembre se sigue debiendo', () => {
    const [c] = casarExtracto([COBRO], CLIENTES, CUOTAS, new Map(), [F2746])
    expect(c.estado).toBe('casado')
    expect(c.facturas).toEqual(['2026/1/2746'])
    expect(c.recibos.map((r) => r.gcId).sort()).toEqual(['PM-APLAZ-OCT', 'PM-GESTORIA-OCT', 'PM-LABORAL-OCT'])
    expect(c.recibos.reduce((t, r) => t + r.importeCent, 0)).toBe(43560)
    expect(c.recargoCent).toBe(200)
    // Ni un céntimo de cobro del mes: no se vuelve a facturar.
    expect(c.cobroCent).toBe(0)
    expect(c.porque).toContain('Paga la factura 2026/1/2746')
  })

  it('lo que decidió una persona («Paga una factura que ya existe», 1/2746) manda, aunque la búsqueda no la encontrara', () => {
    const lejos = { ...F2746, fecha: '2026-12-31' }
    expect(facturaPrevia(COBRO, A, [lejos])).toEqual([])
    const [c] = casarExtracto([COBRO], CLIENTES, CUOTAS, new Map(), [lejos], new Map([['mov-537', ['1/2746']]]))
    expect(c.facturas).toEqual(['2026/1/2746'])
    expect(c.cobroCent).toBe(0)
    expect(c.porque).toContain('lo decidió una persona')
  })

  it('una decisión con una factura que no se ha leído: paga esa factura y ninguna cuota se da por pagada por suposición', () => {
    const [c] = casarExtracto([COBRO], CLIENTES, CUOTAS, new Map(), [], new Map([['mov-537', ['1/9999']]]))
    expect(c.facturas).toEqual(['1/9999'])
    expect(c.recibos).toEqual([])
    expect(c.cobroCent).toBe(0)
  })

  it('si una línea no dice qué cuota es (dos del mismo importe y sin mes), ninguna', () => {
    const f = { ...F2746, lineas: [L('GESTORIA MENSUAL', 96.8)], totalCent: 9680 }
    expect(recibosDeLaFactura(f, [rec('X1', '2026-10-05', 96.8), rec('X2', '2026-11-04', 96.8)], '2026-11-30').recibos).toEqual([])
    // Con el mes en la línea, la de ese mes.
    const g = { ...f, lineas: [L('GESTORIA MES DE NOVIEMBRE', 96.8)] }
    expect(recibosDeLaFactura(g, [rec('X1', '2026-10-05', 96.8), rec('X2', '2026-11-04', 96.8)], '2026-11-30').recibos.map((r) => r.gcId)).toEqual(['X2'])
  })
})

describe('K14f · el criterio de casar factura', () => {
  it('mismo cliente, el total al céntimo y la fecha cerca: si no, no', () => {
    expect(facturaPrevia(COBRO, A, [F2746]).map((f) => f.numero)).toEqual(['2026/1/2746'])
    expect(facturaPrevia(COBRO, 'otro-cliente', [F2746])).toEqual([])
    expect(facturaPrevia({ ...COBRO, importeCent: 53761 }, A, [F2746])).toEqual([])
    expect(facturaPrevia(COBRO, A, [{ ...F2746, fecha: '2026-10-01' }])).toEqual([])
    expect(DIAS_ANTES_FACTURA).toBe(20)
  })

  it('la suma de varias ya hechas, si solo hay una forma', () => {
    const f1 = { ...F2746, numero: '2026/1/1', totalCent: 30000 }, f2 = { ...F2746, numero: '2026/1/2', totalCent: 23760 }
    expect(facturaPrevia(COBRO, A, [f1, f2]).map((f) => f.numero)).toEqual(['2026/1/1', '2026/1/2'])
  })

  it('dos del mismo importe a la misma distancia: ninguna (no se adivina)', () => {
    const f1 = { ...F2746, numero: '2026/1/1', fecha: '2026-11-10' }, f2 = { ...F2746, numero: '2026/1/2', fecha: '2026-11-14' }
    expect(facturaPrevia(COBRO, A, [f1, f2])).toEqual([])
  })

  it('una factura ya pagada por un cobro no la paga otro', () => {
    const otro = ent('mov-otro', '2026-11-13', 537.6)
    const [a, b] = casarExtracto([COBRO, otro], CLIENTES, [], new Map(), [F2746])
    expect(a.facturas).toEqual(['2026/1/2746'])
    expect(b.facturas).toEqual([])
    expect(b.cobroCent).toBe(53760)
  })

  it('antes de noviembre se casa como siempre (todo se facturaba en ERP10), pero su factura queda usada', () => {
    const viejo = ent('mov-oct', '2026-10-28', 537.6)
    const f = { ...F2746, fecha: '2026-10-28' }
    const [a, b] = casarExtracto([viejo, { ...COBRO, fecha: '2026-11-02' }], CLIENTES, [], new Map(), [f])
    expect(a.facturas).toEqual([])
    expect(a.cobroCent).toBe(53760)
    expect(b.facturas).toEqual([])
  })

  it('SIN factura previa: la regla del 26/11, como siempre (al recibo pendiente más antiguo)', () => {
    const [c] = casarExtracto([ent('m', '2026-11-12', 96.8)], CLIENTES, CUOTAS, new Map(), [F2746])
    expect(c.facturas).toEqual([])
    expect(c.recibos.map((r) => r.gcId)).toEqual(['PM-GESTORIA-OCT'])
  })

  it('la misma factura leída dos veces (Sumied y ERP10) cuenta una vez: la de las líneas', () => {
    const sinLineas = { ...F2746, origen: 'sumied' as const, lineas: [] }
    const [c] = casarExtracto([COBRO], CLIENTES, CUOTAS, new Map(), [sinLineas, F2746])
    expect(c.facturas).toEqual(['2026/1/2746'])
    expect(c.recibos).toHaveLength(3)
  })
})

describe('K14f · con la base: lee las facturas y guarda qué paga', () => {
  it('aDatos lee «facturas» y «pagan»; aFilas guarda «facturas»', () => {
    const d = aDatos({ aplica: true, entradas: [], clientes: [], recibos: [], decisiones: [],
      facturas: [{ numero: '2026/1/2746', alias: ['1/2746'], origen: 'erp10', party_id: A, fecha: '2026-11-17', total: 537.6,
        lineas: [{ texto: 'GESTION LABORAL MES DE OCTUBRE', total: 193.6, recargo: false }] }],
      pagan: [{ movement_id: 'mov-537', facturas: ['1/2746'] }] })
    expect(d.facturas[0]).toMatchObject({ numero: '2026/1/2746', totalCent: 53760, lineas: [{ totalCent: 19360, recargo: false }] })
    expect(d.pagan.get('mov-537')).toEqual(['1/2746'])
    const [c] = casarExtracto([COBRO], CLIENTES, CUOTAS, new Map(), [F2746])
    expect(aFilas([c])[0]).toMatchObject({ facturas: ['2026/1/2746'], cobro: 0, recargo: 2 })
  })
})

describe('K14f · nunca una segunda factura de un cobro que ya la tiene', () => {
  const cobro = (pagaFacturas: string[] | null): CobroBanco => ({ clave: 'mov:mov-537', tipo: 'banco', movementId: 'mov-537', fecha: '2026-11-12', importe: 537.6,
    via: 'transferencia', estado: 'casado', texto: null, codigo: 159, decision: null, pagaFacturas,
    recibos: [{ gcId: 'PM-LABORAL-OCT', importe: 193.6, fecha: '2026-10-05', texto: 'GESTION LABORAL (HASTA 11 EMPLEADOS)', elegido: null, devuelto: true }] })

  it('«Facturar el mes» no saca ninguna línea: paga la factura que ya existe, por todo el cobro', () => {
    const p = planCobro('2026-11', cobro(['2026/1/2746']), () => false, new Set(), TABLA_QBO)
    expect(p.estado).toBe('paga_factura')
    expect(p.lineas).toEqual([])
    expect(p.pagaFacturaCent).toBe(53760)
    expect(p.porque).toBe('Paga la factura 2026/1/2746, que ya existe: no se vuelve a facturar.')
  })

  it('sin la factura previa, el mismo cobro sí saldría a facturar (es lo que la regla evita)', () => {
    expect(planCobro('2026-11', cobro(null), () => false, new Set(), TABLA_QBO).estado).not.toBe('paga_factura')
  })
})
