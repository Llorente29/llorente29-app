// tests/unit/modules/conta/e9b/promesaCrm.test.ts
//
// PROM1 · Una promesa de pago del CRM pausa los avisos hasta su fecha en «Recibos y cobros»; vencida, no. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { construirFilas, gestionCrmDe, type ImpagadosBd, type LineaBd, type PromesaCrmBd, type ReciboBd, type RecibosBd } from '../../../../../src/modules/conta/facturacion/recibos/modelo'
import { puedeReclamar } from '../../../../../src/modules/conta/facturacion/recibos/reclamar'

const devuelta: LineaBd = { via: 'gocardless', id: 'PMz', clase: 'devuelto', cent: 6050, fecha: '2026-12-04', motivo: 'Sin saldo', concepto: 'GESTORIA MENSUAL', estado_gc: 'failed', causa: 'insufficient_funds' }
const rec: ReciboBd = {
  id: 'r1', numero: 1, party_id: 'p1', nombre: 'Cliente Inventado', nif: 'B00000000', codigo: 4300001, correo: 'c@ejemplo.test', movil: null, pagador: 'Pagador', estado: 'devuelto',
  forma_pago: 'gocardless', previsto_cent: 0, mandado_cent: 0, cobrado_cent: 0, devuelto_cent: 6050, arrastrado_cent: 0, recargo_cent: 0, sin_cargo: false,
  devuelto_el: '2026-12-04', cobrado_el: null, motivo: 'Sin saldo', anulado_motivo: null, facturas: [], historial: [], lineas: [devuelta],
}
const bd: RecibosBd = { mes: '2026-12', recibos: [rec], sin_ficha: [], gocardless_leido_at: null, bancos: [] }
const imp = (crm: PromesaCrmBd[]): ImpagadosBd => ({
  hoy: '2026-12-10', empresa: 'Gestoría Inventada', cuotas: [{ gc_id: 'PMz', recibo_id: 'r1', party_id: 'p1', cliente: 'X', mes: '2026-12', estado_gc: 'failed', fecha: '2026-12-04', devuelto_el: '2026-12-04', cent: 6050, motivo: 'Sin saldo', pagado_por: null, pagado_el: null, correo: null }] as never,
  cobros_sin_cuota: [], ajustes: { cada_dias: 3, avisos: 3, reclamar_solo: true }, tpv: false, iban: null, avisos: [], paradas: [], promesas_crm: crm,
})
const crm = (extra: Partial<PromesaCrmBd> = {}): PromesaCrmBd => ({
  party_id: 'p1', promesa: '2026-12-15', responsable_id: 'u1', responsable: 'Persona Inventada', gestion_tipo: 'promesa', gestion_el: '2026-12-09T10:00:00Z', gestion_promesa: '2026-12-15', gestion_nota: 'Paga el lunes', ...extra,
})

describe('PROM1 · promesa de pago del CRM', () => {
  it('con promesa vigente: «Promete pagar el dd/mm (CRM)», no se puede reclamar y vuelven los avisos al día siguiente', () => {
    const f = construirFilas(bd, imp([crm()]))[0]
    expect(f).toMatchObject({ fase: 'promesa', dondeVa: 'Promete pagar el 15/12 (Nexo)', promesaCrm: '2026-12-15' })
    expect(f.seguimiento.some((p) => p.el === '2026-12-16' && p.tipo === 'fut')).toBe(true)
    expect(puedeReclamar(f)).toEqual({ puede: false, porque: expect.stringContaining('Promete pagar el 15/12 (Nexo)') })
  })
  it('vencida o sin promesa: sigue el recobro de siempre', () => {
    expect(construirFilas(bd, imp([crm({ promesa: null })]))[0].promesaCrm).toBeNull()
    expect(construirFilas(bd, imp([]))[0].fase).not.toBe('promesa')
    expect(construirFilas(bd, imp([crm({ promesa: '2026-12-09' })]))[0].fase).not.toBe('promesa')
  })
  it('el responsable y la última gestión salen en la fila, solo para leer', () => {
    const f = construirFilas(bd, imp([crm()]))[0]
    expect(f.responsableCrm).toEqual({ id: 'u1', nombre: 'Persona Inventada' })
    expect(f.gestionCrm).toMatchObject({ texto: 'Promesa de pago para el 15/12 · 09/12', nota: 'Paga el lunes' })
    expect(gestionCrmDe(undefined)).toBeNull()
  })
})
