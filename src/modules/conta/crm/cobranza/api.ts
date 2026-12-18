// src/modules/conta/crm/cobranza/api.ts
//
// CBV1 · Lo que la cobranza viva pide a la base (20261218T0030). Solo lee: si una tarea es de cobranza y su lista.
import { rpc, tabla } from '@/modules/conta/services/bd'
import type { ListaBase } from '@/modules/conta/crm/cobranza/modelo'

export interface CobranzaMes { id: string; mes: string; responsable_id: string }

/** La fila de cobranza de una tarea, o null si la tarea no es de cobranza. */
export async function cobranzaDeTarea(tareaId: string): Promise<CobranzaMes | null> {
  const { data, error } = await tabla('conta_crm_cobranza_mes').select('id, mes, responsable_id').eq('tarea_id', tareaId).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as CobranzaMes | null) ?? null
}

export const listaCobranza = (tareaId: string) => rpc<ListaBase>('conta_crm_cobranza_lista', { p_tarea: tareaId })
