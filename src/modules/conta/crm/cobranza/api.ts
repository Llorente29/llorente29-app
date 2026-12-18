// src/modules/conta/crm/cobranza/api.ts
//
// CBV1 · Lo que la cobranza viva pide a la base (20261218T0030). Lee si una tarea es de cobranza y su lista, y (CBV2, 20261218T1030) apunta y lee las gestiones de cada cliente.
import { rpc, tabla } from '@/modules/conta/services/bd'
import { enlaceArchivo, subirArchivo } from '@/modules/conta/crm/tareas/api'
import type { GestionBase, ListaBase, TipoGestion } from '@/modules/conta/crm/cobranza/modelo'

export interface CobranzaMes { id: string; mes: string; responsable_id: string }

/** La fila de cobranza de una tarea, o null si la tarea no es de cobranza. */
export async function cobranzaDeTarea(tareaId: string): Promise<CobranzaMes | null> {
  const { data, error } = await tabla('conta_crm_cobranza_mes').select('id, mes, responsable_id').eq('tarea_id', tareaId).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as CobranzaMes | null) ?? null
}

export const listaCobranza = (tareaId: string) => rpc<ListaBase>('conta_crm_cobranza_lista', { p_tarea: tareaId })

/** CBV2 · El historial de gestiones de la tarea (todos los clientes), la más reciente primero. */
export const gestionesCobranza = (tareaId: string) => rpc<GestionBase[]>('conta_crm_cobranza_gestiones', { p_tarea: tareaId })

export interface NuevaGestion {
  tareaId: string
  partyId: string
  tipo: TipoGestion
  /** AAAA-MM-DD: solo en la promesa. */
  fecha?: string
  archivoId?: string
  nota?: string
}

/** CBV2 · Apunta una gestión. Solo es una marca del CRM: no apunta ningún cobro ni toca Recibos y cobros. */
export const apuntarGestion = (g: NuevaGestion) =>
  rpc<{ id: string; tipo: TipoGestion; cliente: string }>('conta_crm_cobranza_gestion_guardar', {
    p_tarea: g.tareaId, p_party: g.partyId, p_tipo: g.tipo, p_fecha: g.fecha ?? null, p_archivo: g.archivoId ?? null, p_nota: g.nota ?? null,
  })

/** CBV2 · Sube el justificante (imagen o PDF) a la tarea y apunta la gestión «justificante» con ese archivo. */
export async function subirJustificante(cuenta: string, g: { tareaId: string; partyId: string; archivo: File; nota?: string }) {
  const archivoId = await subirArchivo(cuenta, 'tarea', g.tareaId, g.archivo)
  return apuntarGestion({ tareaId: g.tareaId, partyId: g.partyId, tipo: 'justificante', archivoId, nota: g.nota })
}

export const enlaceJustificante = enlaceArchivo
