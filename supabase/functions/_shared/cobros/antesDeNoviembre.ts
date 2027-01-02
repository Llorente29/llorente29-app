// supabase/functions/_shared/cobros/antesDeNoviembre.ts
//
// CLI30 · Los recibos de GoCardless de antes del 1/11/2026 sin pago comprobado. No son «Debe» (Julio: «antes, la verdad es ERP10») y no se
// reclaman; se enseñan aparte, con este nombre y esta cifra, en la lista de Clientes, la ficha, las pantallas de la gestoría y la pestaña de
// Bitrix24. La cuenta la hace la base (conta_clientes_antes_de_noviembre): aquí solo se lee y se suma. Puro.

export const ANTES_NOMBRE = 'Antes de noviembre, sin confirmar'
export const ANTES_NOTA = 'No suma en «Debe» y no se reclama.'

/** partyId vacío: el recibo no es de un solo cliente de Sumied. */
export interface ReciboDeAntes { partyId: string; empresaId: string; gcId: string; fecha: string; cent: number; estado: string }

export function leerAntes(j: unknown): ReciboDeAntes[] {
  return (Array.isArray(j) ? (j as Record<string, unknown>[]) : []).map((x) => ({
    partyId: x.party_id ? String(x.party_id) : '', empresaId: String(x.empresa_id), gcId: String(x.gc_id), fecha: String(x.fecha).slice(0, 10), cent: Number(x.cent), estado: String(x.estado),
  }))
}

export const sumaDeAntes = (rs: readonly ReciboDeAntes[]): number => rs.reduce((t, x) => t + x.cent, 0)

export function antesPorCliente(rs: readonly ReciboDeAntes[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const x of rs) if (x.partyId) m.set(x.partyId, (m.get(x.partyId) ?? 0) + x.cent)
  return m
}
