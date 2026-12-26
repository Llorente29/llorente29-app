// src/modules/conta/crm/tareas/ia/apiIa.ts
//
// CRMI1 · Lo que las tareas piden a la IA. Regla 40: la función conta-crm-tarea-ia y la tabla conta_crm_tarea_ia, contra
// supabase/functions y 20261226T2030_fpf90x_crmi1_ia_tareas.sql. Solo se llama al pulsar: abrir una tarea no cuesta nada.
import { supabase } from '@/lib/supabase'
import { hayBase } from '@/modules/conta/services/bd'
import type { FraseTarea, PropuestaPasos, ResumenTarea, TareaDictada } from '../../../../../../supabase/functions/_shared/crm/tareaIa.ts'

export type { FraseTarea, PropuestaPasos, ResumenTarea, TareaDictada }
export interface ResumenGuardado { resultado: ResumenTarea; mensajes: number; creado_at: string }

async function pedir<T>(body: Record<string, unknown>): Promise<{ propuesta: T; mensajes: number; creado_at: string }> {
  hayBase()
  const porDefecto = 'La IA no ha contestado. Vuelve a probar.'
  const { data, error } = await supabase!.functions.invoke('conta-crm-tarea-ia', { body })
  if (error) {
    let texto = porDefecto
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.texto) texto = j.texto } catch { /* el texto de siempre */ }
    throw new Error(texto)
  }
  const d = data as { ok?: boolean; texto?: string; propuesta: T; mensajes: number; creado_at: string } | null
  if (!d || d.ok === false) throw new Error(d?.texto ?? porDefecto)
  return d
}

export const proponerPasos = async (cuenta: string, tarea: string) => (await pedir<PropuestaPasos>({ cuenta, que: 'pasos', tarea })).propuesta
export const sacarTareas = async (cuenta: string, texto: string) => (await pedir<{ tareas: TareaDictada[] }>({ cuenta, que: 'dictado', texto })).propuesta.tareas
export async function resumirTarea(cuenta: string, tarea: string): Promise<ResumenGuardado> {
  const r = await pedir<ResumenTarea>({ cuenta, que: 'resumen', tarea })
  return { resultado: r.propuesta, mensajes: r.mensajes, creado_at: r.creado_at }
}

/** Mi último resumen de esta tarea, sin llamar a la IA. */
export async function leerResumen(tarea: string): Promise<ResumenGuardado | null> {
  hayBase()
  const { data, error } = await supabase!.from('conta_crm_tarea_ia' as never).select('resultado, mensajes, creado_at').eq('tarea_id', tarea).eq('que', 'resumen')
    .order('creado_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error(`No se ha podido leer el resumen: ${error.message}`)
  return data as ResumenGuardado | null
}
