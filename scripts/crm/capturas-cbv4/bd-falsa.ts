// Capturas CBV4 · Las RPC del CRM, inventadas (sin red). Las gestiones las siembra main.tsx; al apuntar una promesa se suma.
export async function rpc<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const w = window as unknown as { __lista?: unknown; __gestiones?: Record<string, unknown>[] }
  if (nombre === 'conta_crm_cobranza_lista') return w.__lista as T
  if (nombre === 'conta_crm_cobranza_gestiones') return (w.__gestiones ?? []) as T
  if (nombre === 'conta_crm_cobranza_promesa_guardar') {
    w.__gestiones = [{ id: 'gn', party_id: args.p_party, tipo: 'promesa', fecha_promesa: args.p_fecha, importe_prometido_cent: args.p_importe_cent, tarea_incumplida_id: null,
      nota: args.p_nota, at: '2027-01-08T09:00:00Z', autor: 'Ana Prueba', archivo: null }, ...(w.__gestiones ?? [])]
  }
  return { id: 'gn', tipo: 'promesa', cliente: 'x' } as T
}
export const tabla = () => { throw new Error('sin red en las capturas') }
export const hayBase = () => {}
export const mensaje = (p: string) => p
