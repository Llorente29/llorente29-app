// src/modules/conta/crm/tareas/apiEspejo.ts
//
// ESPJ · Lo que la ficha de una tarea pide a la base sobre su copia con Bitrix24 (20261225T1230).
import { supabase } from '@/lib/supabase'
import { hayBase, mensaje, rpc } from '@/modules/conta/services/bd'
import type { Espejo } from '@/modules/conta/crm/tareas/espejo'

/** Null si la tarea no va en los dos sitios. Una base sin la tanda (staging desde una rama) no tiene la función: null. */
export async function verEspejo(tarea: string): Promise<Espejo | null> {
  hayBase()
  const cliente = supabase as unknown as {
    rpc: (n: string, a: Record<string, unknown>) => Promise<{ data: Espejo | null; error: { code?: string; message: string } | null }>
  }
  const { data, error } = await cliente.rpc('conta_crm_tarea_espejo_ver', { p_tarea: tarea })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return null
    throw new Error(mensaje('No se ha podido leer cómo va la copia con Bitrix24', error))
  }
  return data
}

export const ponerEspejo = (tarea: string, encendido: boolean) => rpc<boolean>('conta_crm_tarea_espejo_poner', { p_tarea: tarea, p_encendido: encendido })
