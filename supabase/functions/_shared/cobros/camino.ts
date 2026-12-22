// supabase/functions/_shared/cobros/camino.ts
//
// RS1 (Julio, 19/12) · EL CAMINO DEL RECOBRO SEGÚN EL MOTIVO DE LA DEVOLUCIÓN. Puro: lo usan la pantalla (la marca «riesgo de
// baja»), el texto del aviso 1 y, con la misma lista en SQL (conta_recobro_camino_de_causa), los avisos automáticos y «Volver a
// pasar». Tres caminos, por el código de GoCardless (details.cause, el que guarda conta_gc_cobro.causa):
//   · despiste: sin saldo o el banco no dice por qué. Aviso 1 amable; se puede volver a pasar.
//   · cuenta: la cuenta ya no vale (cerrada, bloqueada, datos no válidos, domiciliación caducada o no admitida). Aviso 1 pide la
//     cuenta nueva; NO se vuelve a pasar el cargo (fallaría seguro y sumaría otro recargo).
//   · reclamado: el cliente lo reclamó a su banco o canceló la domiciliación. Sin aviso automático: llama una persona el mismo día.
// Una causa que no está en la lista (o sin causa) no tiene camino: el recobro de siempre. Apagado de serie por empresa
// (conta_recobro_ajuste.camino_motivo): sin encender, nada de esto cambia.

export type Camino = 'despiste' | 'cuenta' | 'reclamado'

export const CAUSAS_POR_CAMINO: Readonly<Record<Camino, readonly string[]>> = {
  despiste: ['insufficient_funds', 'refer_to_payer', 'reason_not_specified'],
  cuenta: ['bank_account_closed', 'bank_account_disabled', 'account_blocked_for_any_financial_transaction', 'invalid_bank_details', 'mandate_expired', 'direct_debit_not_enabled'],
  reclamado: ['authorisation_disputed', 'refund_requested', 'mandate_cancelled'],
}

/** De más a menos grave: si un cliente tiene varias cuotas devueltas, manda la peor. */
export const GRAVEDAD: readonly Camino[] = ['reclamado', 'cuenta', 'despiste']

/** El camino de una causa de GoCardless, o null si no es de ninguno. */
export function caminoDeCausa(causa: string | null | undefined): Camino | null {
  if (!causa) return null
  for (const c of GRAVEDAD) if (CAUSAS_POR_CAMINO[c].includes(causa)) return c
  return null
}

/** El camino de un conjunto de causas (las cuotas devueltas de un recibo): el más grave, o null si ninguna tiene. */
export function caminoDeCausas(causas: readonly (string | null | undefined)[]): Camino | null {
  const hay = new Set(causas.map(caminoDeCausa).filter((c): c is Camino => c !== null))
  return GRAVEDAD.find((c) => hay.has(c)) ?? null
}

/** Lo que se le dice a quien trabaja el recobro. */
export const FRASE_DE_CAMINO: Readonly<Record<Camino, string>> = {
  despiste: 'Despiste o sin saldo: aviso amable y se puede volver a pasar.',
  cuenta: 'La cuenta ya no vale: pide la cuenta nueva; no se vuelve a pasar el cargo.',
  reclamado: 'Lo reclamó el cliente a su banco: riesgo de baja. Llámale hoy; no sale ningún aviso solo.',
}
