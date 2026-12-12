// A19b · Una cuota devuelta solo se paga con el dinero que la paga a ella, y anulado = cero
// (_shared/cobros/reciboControl.ts e impagados.ts). Los mismos casos que la prueba de staging de la 20261210T0533
// (supabase/staging/sql/20261210_a19b_cuota_devuelta_prueba.sql). Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { cifrasVivas, pagoDeLaDevuelta, type CuotaGc, type PagoAtado } from '../../../../../supabase/functions/_shared/cobros/reciboControl'
import { clasificar, resumen, type CuotaDevuelta } from '../../../../../supabase/functions/_shared/cobros/impagados'

const cuota = (x: Partial<CuotaGc> & { gcId: string }): CuotaGc =>
  ({ mandato: 'MD1', suscripcion: 'SB1', estadoGc: 'failed', fecha: '2026-11-04', cent: 6050, concepto: 'GESTORIA MENSUAL', ...x })
const nada = { otraVia: [] as PagoAtado[], banco: [] as PagoAtado[] }

describe('A19b · cuándo está pagada una cuota devuelta', () => {
  const noviembre = cuota({ gcId: 'PM11' })
  const diciembre = cuota({ gcId: 'PM12', estadoGc: 'paid_out', fecha: '2026-12-04' })

  it('devuelta en noviembre + el cobro normal de diciembre de la misma suscripción → noviembre sigue debiéndose', () => {
    expect(pagoDeLaDevuelta(noviembre, { ...nada, cuotas: [noviembre, diciembre] })).toBeNull()
  })
  it('devuelta + un cargo nuevo por su importe y concepto (suelto, mismo mandato, cobrado después) → pagada por GoCardless', () => {
    const nuevo = cuota({ gcId: 'PM13', suscripcion: null, estadoGc: 'paid_out', fecha: '2026-12-15', concepto: ' Gestoria Mensual ' })
    expect(pagoDeLaDevuelta(noviembre, { ...nada, cuotas: [noviembre, diciembre, nuevo] })).toEqual({ el: '2026-12-15', por: 'gocardless', via: 'gocardless' })
  })
  it('un cargo nuevo que no se ha cobrado, de otro importe, otro concepto u otro mandato → no la paga', () => {
    for (const x of [{ estadoGc: 'submitted' }, { cent: 6000 }, { concepto: 'OTRA COSA' }, { mandato: 'MD2' }]) {
      const nuevo = cuota({ gcId: 'PM13', suscripcion: null, estadoGc: 'paid_out', fecha: '2026-12-15', ...x })
      expect(pagoDeLaDevuelta(noviembre, { ...nada, cuotas: [noviembre, nuevo] })).toBeNull()
    }
  })
  it('dos devueltas iguales y un solo cargo nuevo que encaja con las dos → hay duda: las dos siguen debiéndose', () => {
    const otra = cuota({ gcId: 'PM21', suscripcion: 'SB2' })
    const nuevo = cuota({ gcId: 'PM13', suscripcion: null, estadoGc: 'paid_out', fecha: '2026-12-15' })
    const d = { ...nada, cuotas: [noviembre, otra, nuevo] }
    expect([pagoDeLaDevuelta(noviembre, d), pagoDeLaDevuelta(otra, d)]).toEqual([null, null])
  })
  it('devuelta + un cobro del banco casado a ella → pagada, con su día y su vía', () => {
    expect(pagoDeLaDevuelta(noviembre, { ...nada, banco: [{ gcId: 'PM11', fecha: '2026-12-10', via: 'transferencia' }], cuotas: [noviembre, diciembre] }))
      .toEqual({ el: '2026-12-10', por: 'banco', via: 'transferencia' })
  })
  it('devuelta + «pagado por otra vía» → pagada; un pago atado a otra cuota no la paga', () => {
    expect(pagoDeLaDevuelta(noviembre, { ...nada, otraVia: [{ gcId: 'PM11', fecha: '2026-11-20', via: 'portal_tarjeta' }], cuotas: [noviembre] }))
      .toEqual({ el: '2026-11-20', por: 'otra_via', via: 'tarjeta' })
    expect(pagoDeLaDevuelta(noviembre, { ...nada, banco: [{ gcId: 'PM99', fecha: '2026-12-10', via: 'transferencia' }], cuotas: [noviembre] })).toBeNull()
  })
})

describe('A19b · impagados: el pago de cada cuota, del mismo sitio', () => {
  const base: CuotaDevuelta = { gcId: 'PM11', reciboId: 'R-11', partyId: 'A', cliente: 'CLIENTE A', mes: '2026-11', estadoGc: 'failed', fecha: '2026-11-04',
    devueltoEl: '2026-11-06', cent: 6050, motivo: 'Fondos insuficientes', pagadoPor: null, pagadoEl: null, correo: 'a@ejemplo.test' }
  it('devuelta y reintentada por GoCardless (la misma cuota, ya cobrada) → pagada', () => {
    const [c] = clasificar([{ ...base, estadoGc: 'paid_out' }], [], '2026-12-10')
    expect([c.situacion, c.debeCent]).toEqual(['pagado', 0])
  })
  it('pagada por un cargo nuevo de GoCardless → no se le reclama, y lo dice', () => {
    const [c] = clasificar([{ ...base, pagadoPor: 'gocardless', pagadoEl: '2026-12-15' }], [], '2026-12-20')
    expect([c.situacion, c.debeCent, c.porque]).toEqual(['pagado', 0, 'Pagado por un cargo nuevo de GoCardless el 15/12: no se le reclama.'])
  })
  it('sin un pago suyo sigue debiéndose (el cobro del mes siguiente no llega aquí)', () => {
    const r = resumen(clasificar([base], [], '2026-12-10'))
    expect([r.impagados.cuotas, r.impagados.cent, r.impagados.recargoCent]).toEqual([1, 6050, 200])
  })
})

describe('A19b · anulado = cero', () => {
  const recibo = { previstoCent: 1210, mandadoCent: 0, cobradoCent: 0, devueltoCent: 3630, arrastradoCent: 6050, recargoCent: 200, lineas: [{}, {}] }
  it('un recibo anulado no suma en ninguna cifra ni lleva líneas', () => {
    expect(cifrasVivas({ ...recibo, estado: 'anulado' })).toEqual({ previstoCent: 0, mandadoCent: 0, cobradoCent: 0, devueltoCent: 0, arrastradoCent: 0, recargoCent: 0, lineas: 0 })
  })
  it('uno vivo, las suyas', () => {
    expect(cifrasVivas({ ...recibo, estado: 'devuelto' })).toEqual({ previstoCent: 1210, mandadoCent: 0, cobradoCent: 0, devueltoCent: 3630, arrastradoCent: 6050, recargoCent: 200, lineas: 2 })
  })
})
