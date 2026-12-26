// src/modules/conta/crm/tareas/apiEspejo.ts
//
// ESPJ · Lo que la ficha de una tarea pide a la base sobre su copia con Bitrix24 (20261225T1230).
import { supabase } from '@/lib/supabase'
import { hayBase, mensaje, rpc } from '@/modules/conta/services/bd'
import type { Espejo, EspejoPendiente } from '@/modules/conta/crm/tareas/espejo'

/** Lo que dice esa función, o null si la base (staging desde una rama) todavía no la tiene. */
async function siEsta<T>(nombre: string, args: Record<string, unknown>, fallo: string): Promise<T | null> {
  hayBase()
  const cliente = supabase as unknown as {
    rpc: (n: string, a: Record<string, unknown>) => Promise<{ data: T | null; error: { code?: string; message: string } | null }>
  }
  const { data, error } = await cliente.rpc(nombre, args)
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return null
    throw new Error(mensaje(fallo, error))
  }
  return data
}

/** Null si la tarea no va en los dos sitios. */
export const verEspejo = (tarea: string) => siEsta<Espejo>('conta_crm_tarea_espejo_ver', { p_tarea: tarea }, 'No se ha podido leer cómo va la copia con Bitrix24')

/** BTAR · De una sin copia, por qué no la tiene. Null si no le toca. */
export const verPendiente = (tarea: string) => siEsta<EspejoPendiente>('conta_crm_tarea_espejo_falta', { p_tarea: tarea }, 'No se ha podido mirar si va también a Bitrix24')

/** BTAR · Si en este despacho toda tarea nueva nace en los dos sitios. */
export const nacenEnLosDos = async (cuenta: string) => (await siEsta<boolean>('conta_crm_tareas_todas', { p_cuenta: cuenta }, 'No se ha podido mirar si las tareas van también a Bitrix24')) === true

export const ponerSoloSumied = (tarea: string, si: boolean) => rpc<boolean>('conta_crm_tarea_solo_sumied', { p_tarea: tarea, p_si: si })

export const ponerEspejo = (tarea: string, encendido: boolean) => rpc<boolean>('conta_crm_tarea_espejo_poner', { p_tarea: tarea, p_encendido: encendido })
