// tests/unit/modules/conta/a31/devueltoDespues.test.ts
//
// A31 (Julio, 05/12) · Un cobro devuelto después no cambia un mes ya cerrado: el mes se cuenta con cómo estaba al
// cerrarse, y la devolución va en el mes del día en que pasa.
//   · el lector de GoCardless guarda el día de la devolución, de su evento (casarDevoluciones);
//   · «Facturas del mes» (Q10): el cobro devuelto en diciembre sigue cobrado en noviembre, con su factura, y
//     «GoCardless cobró» lo cuenta; en diciembre no es de nadie;
//   · el cuadre con Cegid y el plan de mandar: lo cuentan como cobrado y ya mandado, no como «no cobrado».
// Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { casarDevoluciones, diaDeMadrid, leerCobro } from '../../../../../supabase/functions/conta-gocardless-leer/lector'
import { cobradoAlCerrar, cuadreCegid, planMandar, type CobroParaMandar } from '../../../../../supabase/functions/_shared/cegidMandar'
import { facturasDelMes, type CobroQ10, type EntradaQ10 } from '@/modules/conta/gestoria/q10/facturasDelMes'

const ev = (payment: string, action: string, created_at: string) => ({ resource_type: 'payments', action, created_at, links: { payment } })

describe('A31 · el lector: el día en que se devolvió, de su evento', () => {
  it('un charged_back: el día de Madrid de su evento (de madrugada en UTC es el día siguiente en Madrid)', () => {
    const [c] = casarDevoluciones([leerCobro({ id: 'PM1', status: 'charged_back' })], [
      ev('PM1', 'confirmed', '2026-11-05T09:00:00Z'), ev('PM1', 'paid_out', '2026-11-06T09:00:00Z'), ev('PM1', 'charged_back', '2026-12-03T23:30:00Z'),
    ])
    expect(c.devueltoEl).toBe('2026-12-04')
    expect(diaDeMadrid('2026-07-31T22:30:00Z')).toBe('2026-08-01')
  })
  it('un charged_back cuenta aunque su «confirmed» sea de antes de lo leído', () => {
    const [c] = casarDevoluciones([leerCobro({ id: 'PM1', status: 'charged_back' })], [ev('PM1', 'charged_back', '2026-12-04T10:00:00Z')])
    expect(c.devueltoEl).toBe('2026-12-04')
  })
  it('un fallo después de cobrado (late failure) lleva día; un fallo sin haberse cobrado, no', () => {
    const r = casarDevoluciones([leerCobro({ id: 'PM1', status: 'failed' }), leerCobro({ id: 'PM2', status: 'failed' })], [
      ev('PM1', 'confirmed', '2026-11-05T09:00:00Z'), ev('PM1', 'failed', '2026-11-12T09:00:00Z'),
      ev('PM2', 'submitted', '2026-11-03T09:00:00Z'), ev('PM2', 'failed', '2026-11-05T09:00:00Z'),
    ])
    expect(r.map((c) => c.devueltoEl)).toEqual(['2026-11-12', null])
  })
  it('un cobro cobrado hoy no lleva día (si se reclamó y se anuló, vuelve a contar)', () => {
    const [c] = casarDevoluciones([leerCobro({ id: 'PM1', status: 'paid_out' })], [ev('PM1', 'charged_back', '2026-12-04T10:00:00Z'), ev('PM1', 'chargeback_cancelled', '2026-12-10T10:00:00Z')])
    expect(c.devueltoEl).toBeNull()
  })
})

describe('A31 · cobrado al cerrar el mes', () => {
  it('cobrado hoy, o devuelto después de acabar el mes', () => {
    expect(cobradoAlCerrar({ estado: 'paid_out' }, '2026-11')).toBe(true)
    expect(cobradoAlCerrar({ estado: 'charged_back', devueltoEl: '2026-12-04' }, '2026-11')).toBe(true)
    expect(cobradoAlCerrar({ estado: 'charged_back', devueltoEl: '2026-12-04' }, '2026-12')).toBe(false)
    expect(cobradoAlCerrar({ estado: 'charged_back', devueltoEl: '2026-11-20' }, '2026-11')).toBe(false)
    expect(cobradoAlCerrar({ estado: 'failed', devueltoEl: null }, '2026-11')).toBe(false)
  })
})

const cobroQ10 = (gcId: string, importe: number, o: Partial<CobroQ10> = {}): CobroQ10 =>
  ({ gcId, estado: 'paid_out', fecha: '2026-11-04', importe, suscripcionId: `SB-${gcId}`, mandatoId: `MD-${gcId}`, motivo: null, ...o })
const entrada = (mes: string, cobros: CobroQ10[]): EntradaQ10 => ({
  mes,
  empresa: { id: 'e1', nombre: 'Gestoría de Prueba, S.L.', retiene: false },
  cobros,
  suscripciones: cobros.map((c) => ({ gcId: `SB-${c.gcId}`, nombre: 'GESTORIA MENSUAL', gcClienteId: `CU-${c.gcId}` })),
  mandatos: cobros.map((c) => ({ gcId: `MD-${c.gcId}`, gcClienteId: `CU-${c.gcId}` })),
  enlaces: cobros.map((c) => ({ gcClienteId: `CU-${c.gcId}`, partyId: `p-${c.gcId}`, estado: 'atado' })),
  fichas: cobros.map((c) => ({ partyId: `p-${c.gcId}`, nombre: `Cliente ${c.gcId}`, nif: '00000000T', direccion: null })),
  retenciones: new Map(),
})

describe('A31 · «Facturas del mes»: noviembre, como estaba al cerrarse', () => {
  const cobros = [cobroQ10('PM1', 121), cobroQ10('PM2', 60.5, { estado: 'charged_back', devueltoEl: '2026-12-04' }), cobroQ10('PM3', 24.2, { estado: 'failed' })]
  it('el devuelto en diciembre lleva su factura de noviembre y «GoCardless cobró» lo cuenta; el fallido, no', () => {
    const m = facturasDelMes(entrada('2026-11', cobros))
    expect(m.facturas.map((f) => f.cobro.gcId)).toEqual(['PM1', 'PM2'])
    expect(m.sinFactura.map((s) => s.cobro.gcId)).toEqual(['PM3'])
    expect(m.cobradoCent).toBe(18150)
    expect(m.cuadra).toBe(true)
    expect(m.frase).toContain('GoCardless cobró 181,50 €')
  })
  it('devuelto en noviembre: no cuenta en noviembre', () => {
    const m = facturasDelMes(entrada('2026-11', [cobroQ10('PM2', 60.5, { estado: 'charged_back', devueltoEl: '2026-11-20' })]))
    expect(m.cobradoCent).toBe(0)
    expect(m.sinFactura).toHaveLength(1)
  })
})

describe('A31 · Cegid: el cuadre y el plan de mandar', () => {
  const cobro = (o: Partial<CobroParaMandar> & { gcId: string }): CobroParaMandar => ({
    estado: 'confirmed', fecha: '2026-11-05', importe: 60.5, concepto: 'GESTION MENSUAL', partyId: 'p1', nombre: 'Cliente Uno SL', codigoCegid: 101, ...o,
  })
  it('ya mandado y devuelto en diciembre: cuenta como mandado, no como «no cobrado»', () => {
    const p = planMandar('2026-11', [cobro({ gcId: 'PM1', estado: 'charged_back', devueltoEl: '2026-12-04' })], new Set(['PM1']))
    expect(p.yaMandados).toBe(1)
    expect(p.noSalen).toEqual([])
  })
  it('devuelto en diciembre sin haberse mandado: no sale ahora (un cobro devuelto sin factura no se factura, A20o)', () => {
    const p = planMandar('2026-11', [cobro({ gcId: 'PM1', estado: 'charged_back', devueltoEl: '2026-12-04' })], new Set())
    expect(p.noSalen.map((x) => [x.gcId, x.porque])).toEqual([['PM1', 'no_cobrado']])
  })
  it('el cuadre con las incidencias del mes lo cuenta como cobrado', () => {
    const c = cuadreCegid('2026-11', [cobro({ gcId: 'PM1', estado: 'charged_back', devueltoEl: '2026-12-04' })],
      [{ cliente: 101, incidencia: 1, concepto: '00001', titulo: 'GESTION MENSUAL', texto: 'GESTION MENSUAL', importe: 50, total: 60.5, facturada: false, serieFactura: null, numeroFactura: null }],
      [{ gcCobroId: 'PM1', cliente: 101, incidencia: 1, estado: 'mandada' }], new Map())
    expect(c.cuadra).toBe(true)
  })
})
