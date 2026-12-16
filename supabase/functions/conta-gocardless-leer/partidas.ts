// supabase/functions/conta-gocardless-leer/partidas.ts
//
// C5b (17/12) · Las partidas de cada abono de GoCardless (payout_items) para el cuadre del cobro: cada cobro abonado, cada
// comisión y cada devolución o contracargo que GoCardless descontó. Se piden UNA vez por abono pagado (un abono pagado no
// cambia) y se guardan en conta_gc_payout_partida. Con ellas, «Revisar el cobro» dice por qué un abono trae menos que sus
// cobros menos la comisión, y de qué nota es cada descuento.
//   · GoCardless da el importe en céntimos con un decimal y con signo («1000.0», «-24.0»); la suma redondeada al céntimo
//     es el neto del abono (https://docs.gocardless.com/docs/api-reference/payout-item).
//   · Los abonos de hace más de 6 meses contestan 410: no se piden (la lectura solo trae los de 6 meses).
//   · Como mucho MAX_POR_LECTURA abonos por lectura: los demás, en la siguiente. Si GoCardless falla con uno, se sigue
//     con los otros y se dice en el registro: las partidas no paran nunca la lectura.
// Puro salvo `leerPartidas`, que recibe el pedir de la lectura. Lo prueba tests/unit/modules/conta/c5b/partidas.test.ts.

import type { PayoutGc } from './lector.ts'

export const MAX_POR_LECTURA = 40

export interface Partida { n: number; tipo: string; pagoGcId: string | null; cent: number }

/** Una partida de payout_items, tal cual (tipo, pago y céntimos con un decimal). Null si no trae importe. */
export function leerPartida(x: Record<string, unknown>, n: number): Partida | null {
  const cent = Number(x.amount)
  if (x.amount == null || x.amount === '' || !Number.isFinite(cent)) return null
  const pago = (x.links as { payment?: unknown } | undefined)?.payment
  return { n, tipo: String(x.type ?? 'desconocido').slice(0, 60) || 'desconocido', pagoGcId: typeof pago === 'string' && pago ? pago : null, cent: Math.round(cent * 10) / 10 }
}

/** ¿Suman las partidas el neto del abono? (redondeadas al céntimo, como hace GoCardless). */
export const sumanElNeto = (partidas: readonly Partida[], netoCent: number) => Math.round(partidas.reduce((s, p) => s + p.cent, 0)) === netoCent

/**
 * Los abonos a los que hay que pedir sus partidas: pagados, con llegada, de los que no hay ninguna guardada. Los más nuevos
 * primero (son los del cuadre de este mes), hasta MAX_POR_LECTURA.
 */
export function abonosSinPartidas(payouts: readonly PayoutGc[], conPartidas: ReadonlySet<string>): PayoutGc[] {
  return payouts.filter((p) => p.estado === 'paid' && p.llegada && !conPartidas.has(p.id))
    .sort((a, b) => (b.llegada ?? '').localeCompare(a.llegada ?? '') || a.id.localeCompare(b.id))
    .slice(0, MAX_POR_LECTURA)
}

/** Las filas de conta_gc_payout_partida de un abono. Si no suman su neto, no se guarda ninguna (se vuelve a pedir otro día). */
export function filasDePartidas(empresa: string, cuenta: string, payout: PayoutGc, items: readonly Record<string, unknown>[]):
  { filas: Record<string, unknown>[]; porque: string | null } {
  const partidas = items.map((x, i) => leerPartida(x, i))
  if (partidas.some((p) => p === null)) return { filas: [], porque: `una partida del abono ${payout.id} no trae importe` }
  const ps = partidas as Partida[]
  if (!ps.length) return { filas: [], porque: `GoCardless no da partidas del abono ${payout.id}` }
  if (!sumanElNeto(ps, payout.importeCent)) return { filas: [], porque: `las partidas del abono ${payout.id} no suman su neto` }
  return { filas: ps.map((p) => ({ company_id: empresa, account_id: cuenta, payout_gc_id: payout.id, n: p.n, tipo: p.tipo, pago_gc_id: p.pagoGcId, cent: p.cent })), porque: null }
}
