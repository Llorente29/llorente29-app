// src/modules/conta/crm/whatsapp/api.ts
//
// WAPL · Lo que las pantallas piden de las plantillas de WhatsApp: a la base, y a Meta por conta-crm-wa-plantillas.
import { supabase } from '@/lib/supabase'
import { hayBase, rpc, tabla } from '@/modules/conta/services/bd'
import { normalizarTelefono } from '@/modules/conta/crm/modelo'
import type { Borrador, EstadoPlantilla, PlantillasWa } from './modelo'

/** A quién: una conversación que ya existe, una ficha de los embudos o un cliente del despacho con su teléfono. */
export type DestinoWa = { conversacion: string } | { registro: string } | { cuenta: string; party: string; telefono: string }

export const leerPlantillas = (cuenta: string) => rpc<PlantillasWa>('conta_crm_wa_plantillas', { p_cuenta: cuenta })
export const guardarPlantilla = (cuenta: string, b: Borrador) => rpc<string>('conta_crm_wa_plantilla_guardar', { p_cuenta: cuenta, p: b })
export const archivarPlantilla = (cuenta: string, id: string, archivar: boolean) =>
  rpc<void>('conta_crm_wa_plantilla_archivar', { p_cuenta: cuenta, p_plantilla: id, p_archivar: archivar })

/** Deja el mensaje en la cola: sale en unos segundos y, si Meta no lo admite, se ve en la conversación con el porqué. */
export const mandarPlantilla = (a: DestinoWa, plantilla: string, valores: Record<string, string>) =>
  rpc<{ conversacion: string; mensaje: string; contacto: string; texto: string }>('conta_crm_wa_escribir', { p: { ...a, plantilla, valores } })

async function conMeta(cuerpo: Record<string, unknown>): Promise<Record<string, unknown>> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke('conta-crm-wa-plantillas', { body: cuerpo })
  if (error) throw new Error('No se ha podido hablar con Meta. Vuelve a intentarlo en un momento.')
  const r = (data ?? {}) as Record<string, unknown>
  if (r.ok !== true) throw new Error(String(r.texto ?? 'Meta no ha contestado.'))
  return r
}
/** Lee en Meta en qué está cada plantilla. No cambia nada allí. */
export const ponerAlDia = async (cuenta: string) => Number((await conMeta({ accion: 'al_dia', cuenta })).plantillas ?? 0)
export const mandarARevisar = async (cuenta: string, plantilla: string) => (await conMeta({ accion: 'mandar', cuenta, plantilla })).estado as EstadoPlantilla

/** La conversación de WhatsApp de ese teléfono, si la hay. */
export async function conversacionDe(cuenta: string, telefono: string): Promise<{ id: string; ultima_entrada_at: string | null } | null> {
  const n = normalizarTelefono(telefono)?.replace(/\D/g, '')
  if (!n) return null
  const { data, error } = await tabla('conta_crm_canal_conversacion').select('id, ultima_entrada_at').eq('account_id', cuenta).eq('canal', 'whatsapp').eq('contacto', n).maybeSingle()
  if (error) throw new Error('No se ha podido mirar si ya habéis hablado por WhatsApp.')
  return data as { id: string; ultima_entrada_at: string | null } | null
}
