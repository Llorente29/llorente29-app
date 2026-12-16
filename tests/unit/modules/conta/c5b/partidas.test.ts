// C5b · Las partidas de los abonos de GoCardless (supabase/functions/conta-gocardless-leer/partidas.ts), con importes y
// identificadores inventados en la forma que da GoCardless (céntimos con un decimal y con signo).
import { describe, expect, it } from 'vitest'
import { abonosSinPartidas, filasDePartidas, leerPartida, MAX_POR_LECTURA, sumanElNeto } from '../../../../../supabase/functions/conta-gocardless-leer/partidas'
import type { PayoutGc } from '../../../../../supabase/functions/conta-gocardless-leer/lector'

const payout = (id: string, llegada: string | null, importeCent: number, estado = 'paid'): PayoutGc => ({ id, estado, llegada, importeCent, comisionCent: 80, moneda: 'EUR', referencia: null })
const item = (type: string, amount: string, payment?: string) => ({ type, amount, links: payment ? { payment } : {}, taxes: [] })

describe('C5b · partidas de un abono', () => {
  it('lee el tipo, el pago y los céntimos con signo', () => {
    expect(leerPartida(item('payment_paid_out', '5300.0', 'PM1'), 0)).toEqual({ n: 0, tipo: 'payment_paid_out', pagoGcId: 'PM1', cent: 5300 })
    expect(leerPartida(item('gocardless_fee', '-79.6', 'PM1'), 1)).toEqual({ n: 1, tipo: 'gocardless_fee', pagoGcId: 'PM1', cent: -79.6 })
    expect(leerPartida({ type: 'refund' }, 2)).toBeNull()
  })

  it('suman el neto redondeando al céntimo, como GoCardless', () => {
    const ps = [leerPartida(item('payment_paid_out', '5300.0', 'PM1'), 0)!, leerPartida(item('gocardless_fee', '-79.6', 'PM1'), 1)!]
    expect(sumanElNeto(ps, 5220)).toBe(true)
    expect(sumanElNeto(ps, 5221)).toBe(false)
  })

  it('guarda las filas solo si suman el neto del abono', () => {
    const items = [item('payment_paid_out', '5300.0', 'PM1'), item('gocardless_fee', '-80.0', 'PM1'), item('payment_charged_back', '-1000.0', 'PM0')]
    const bien = filasDePartidas('E', 'A', payout('PO1', '2027-01-08', 4220), items)
    expect(bien.porque).toBeNull()
    expect(bien.filas.map((f) => [f.n, f.tipo, f.pago_gc_id, f.cent])).toEqual([[0, 'payment_paid_out', 'PM1', 5300], [1, 'gocardless_fee', 'PM1', -80], [2, 'payment_charged_back', 'PM0', -1000]])
    expect(filasDePartidas('E', 'A', payout('PO1', '2027-01-08', 5220), items)).toEqual({ filas: [], porque: 'las partidas del abono PO1 no suman su neto' })
    expect(filasDePartidas('E', 'A', payout('PO1', '2027-01-08', 0), []).porque).toMatch(/no da partidas/)
  })

  it('pide las de los abonos pagados sin partidas, los más nuevos primero y con tope', () => {
    const ps = [payout('POa', '2026-11-17', 1), payout('POb', '2026-12-03', 1), payout('POc', '2026-12-10', 1, 'pending'), payout('POd', null, 1), payout('POe', '2026-10-01', 1)]
    expect(abonosSinPartidas(ps, new Set(['POe'])).map((p) => p.id)).toEqual(['POb', 'POa'])
    const muchos = Array.from({ length: MAX_POR_LECTURA + 5 }, (_, i) => payout(`PO${String(i).padStart(3, '0')}`, '2026-12-01', 1))
    expect(abonosSinPartidas(muchos, new Set())).toHaveLength(MAX_POR_LECTURA)
  })
})
