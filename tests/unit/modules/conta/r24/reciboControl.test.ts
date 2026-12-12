// R24 · paso 1 · El recibo del mes (_shared/cobros/reciboControl.ts). Los mismos casos que la prueba de staging de la
// 20261129T0733 (supabase/staging/sql/20261129_r24_recibo_mes_prueba.sql). Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { claseDeGoCardless, cuadreConGoCardless, ESTADOS, puedePasar, recibosDelMes, type EstadoRecibo, type LineaRecibo }
  from '../../../../../supabase/functions/_shared/cobros/reciboControl'

const NOV = '2026-11'
const gc = (partyId: string | null, id: string, estadoGc: string, euros: number, motivo: string | null = null, fecha = '2026-11-04') =>
  ({ partyId, via: 'gocardless' as const, id, clase: claseDeGoCardless(estadoGc), cent: Math.round(euros * 100), fecha, motivo, concepto: null })
const lineas = [
  gc('p1', 'PM11', 'paid_out', 121), gc('p1', 'PM12', 'paid_out', 24.2), gc('p1', 'PM13', 'confirmed', 24.2),
  gc('p2', 'PM21', 'paid_out', 60.5), gc('p2', 'PM22', 'failed', 36.3, 'Fondos insuficientes'),
  gc('p3', 'PM31', 'cancelled', 48.4, 'El mandato se canceló'),
  gc(null, 'PM91', 'paid_out', 99),
]

describe('R24 · el recibo del mes: un recibo por cliente, con un solo estado', () => {
  it('varias cuotas del mismo cliente (gestoría y laboral, por trabajador) hacen un solo recibo, cobrado, con sus líneas', () => {
    const { recibos } = recibosDelMes(NOV, lineas)
    const r = recibos.find((x) => x.partyId === 'p1')!
    expect([r.estado, r.cobradoCent, r.lineas.length, r.devueltoCent]).toEqual(['cobrado', 16940, 3, 0])
  })
  it('con una cobrada y una devuelta, el recibo está devuelto, con lo cobrado, lo devuelto, el día y el motivo', () => {
    const r = recibosDelMes(NOV, lineas).recibos.find((x) => x.partyId === 'p2')!
    expect([r.estado, r.cobradoCent, r.devueltoCent, r.sinCargo, r.devueltoEl, r.motivoDevuelto]).toEqual(['devuelto', 6050, 3630, false, '2026-11-04', 'Fondos insuficientes'])
  })
  it('lo que no se cargó (cancelado) es devuelto «sin cargo»', () => {
    const r = recibosDelMes(NOV, lineas).recibos.find((x) => x.partyId === 'p3')!
    expect([r.estado, r.sinCargo, r.devueltoCent]).toEqual(['devuelto', true, 4840])
  })
  it('lo de diciembre aún sin mandar es previsto; mandado al banco, mandado', () => {
    expect(recibosDelMes('2026-12', [gc('p3', 'PM32', 'pending_submission', 48.4, null, '2026-12-04')]).recibos[0].estado).toBe('previsto')
    expect(recibosDelMes('2026-12', [gc('p3', 'PM33', 'submitted', 48.4, null, '2026-12-04')]).recibos[0].estado).toBe('mandado')
  })
  it('un cobro sin ficha no hace recibo: va aparte (a «Pendiente de revisar»)', () => {
    const { recibos, sinFicha } = recibosDelMes(NOV, lineas)
    expect([recibos.length, sinFicha.map((l) => l.id)]).toEqual([3, ['PM91']])
  })
  it('lo cobrado por el banco o con tarjeta suma al recibo con su vía', () => {
    const banco: LineaRecibo & { partyId: string } = { partyId: 'p2', via: 'transferencia', id: 'mov:1', clase: 'cobrado', cent: 3630, fecha: '2026-11-20', motivo: null, concepto: null }
    const r = recibosDelMes(NOV, [...lineas, banco]).recibos.find((x) => x.partyId === 'p2')!
    expect([r.cobradoCent, r.lineas.map((l) => l.via)]).toEqual([9680, ['gocardless', 'gocardless', 'transferencia']])
  })
  it('si GoCardless cobra el reintento, el recibo pasa de devuelto a cobrado', () => {
    const reintento = lineas.map((l) => (l.id === 'PM22' ? { ...l, clase: claseDeGoCardless('paid_out'), motivo: null } : l))
    expect(recibosDelMes(NOV, reintento).recibos.find((x) => x.partyId === 'p2')!.estado).toBe('cobrado')
  })
  it('reclamado, pagado e incobrable no los cambia GoCardless (sí las cifras)', () => {
    const r = recibosDelMes(NOV, lineas, new Map([['p3', 'reclamado' as EstadoRecibo]])).recibos.find((x) => x.partyId === 'p3')!
    expect([r.estado, r.devueltoCent]).toEqual(['reclamado', 4840])
  })
})

describe('A19c · la cuota anulada en GoCardless («cancelled») no es deuda en la lista del mes', () => {
  const DIC = '2026-12'
  const gcDic = (partyId: string, id: string, estadoGc: string, euros: number) =>
    ({ partyId, via: 'gocardless' as const, id, clase: claseDeGoCardless(estadoGc, DIC), cent: Math.round(euros * 100), fecha: '2026-12-04', motivo: null, concepto: null })
  it('desde diciembre, «cancelled» es anulada; «failed» sigue devuelta y el rechazo del cliente, sin cargo; noviembre, como estaba', () => {
    expect([claseDeGoCardless('cancelled', DIC), claseDeGoCardless('failed', DIC), claseDeGoCardless('customer_approval_denied', DIC), claseDeGoCardless('cancelled', NOV)])
      .toEqual(['anulada', 'devuelto', 'sin_cargo', 'sin_cargo'])
  })
  it('una cobrada y dos anuladas: el recibo está cobrado, sin nada devuelto ni «sin cargo», y las anuladas siguen en sus líneas', () => {
    const r = recibosDelMes(DIC, [gcDic('p1', 'PM1', 'paid_out', 53), gcDic('p1', 'PM2', 'cancelled', 53), gcDic('p1', 'PM3', 'cancelled', 18.15)]).recibos[0]
    expect([r.estado, r.cobradoCent, r.devueltoCent, r.sinCargo, r.devueltoEl, r.lineas.map((l) => l.clase)])
      .toEqual(['cobrado', 5300, 0, false, null, ['cobrado', 'anulada', 'anulada']])
  })
  it('una anulada y una fallida: el recibo está devuelto solo por la fallida', () => {
    const r = recibosDelMes(DIC, [gcDic('p1', 'PM1', 'failed', 60.5), gcDic('p1', 'PM2', 'cancelled', 24.2)]).recibos[0]
    expect([r.estado, r.devueltoCent]).toEqual(['devuelto', 6050])
  })
  it('solo anuladas: el recibo está anulado, sin cifras', () => {
    const r = recibosDelMes(DIC, [gcDic('p1', 'PM2', 'cancelled', 24.2)]).recibos[0]
    expect([r.estado, r.previstoCent + r.mandadoCent + r.cobradoCent + r.devueltoCent, r.sinCargo]).toEqual(['anulado', 0, false])
  })
})

describe('R24 · los cambios de estado', () => {
  it('cada paso permitido, y ninguno más', () => {
    const si = ESTADOS.flatMap((de) => ESTADOS.filter((a) => puedePasar(de, a)).map((a) => `${de}→${a}`))
    expect(si).toEqual(['previsto→mandado', 'previsto→cobrado', 'previsto→devuelto', 'mandado→cobrado', 'mandado→devuelto', 'cobrado→devuelto',
      'devuelto→cobrado', 'devuelto→reclamado', 'devuelto→pagado', 'devuelto→incobrable', 'reclamado→pagado', 'reclamado→incobrable', 'incobrable→reclamado', 'incobrable→pagado',
      'anulado→previsto', 'anulado→mandado', 'anulado→cobrado', 'anulado→devuelto'])
  })
  it('de pagado no se vuelve, y nada pasa a pagado desde previsto, mandado o cobrado', () => {
    expect(ESTADOS.some((a) => puedePasar('pagado', a))).toBe(false)
    expect(['previsto', 'mandado', 'cobrado'].some((de) => puedePasar(de as EstadoRecibo, 'pagado'))).toBe(false)
  })
})

describe('R24 · el cuadre con GoCardless', () => {
  it('lo de los recibos más lo sin ficha es lo de GoCardless, al céntimo; con un céntimo menos, no cuadra', () => {
    const { recibos, sinFicha } = recibosDelMes(NOV, lineas)
    expect(cuadreConGoCardless(recibos, sinFicha, { cobradoCent: 32890, devueltoCent: 8470 })).toEqual({ cobradoCent: 32890, devueltoCent: 8470, cuadra: true })
    expect(cuadreConGoCardless(recibos, sinFicha, { cobradoCent: 32889, devueltoCent: 8470 }).cuadra).toBe(false)
  })
})
