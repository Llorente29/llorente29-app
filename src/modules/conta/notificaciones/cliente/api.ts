// src/modules/conta/notificaciones/cliente/api.ts
//
// CAR1 y VER1 · Lo que leen y escriben la carta en sencillo y «¿Es de verdad?» (20261230T2320_lxwlr8_fir1_firmas_carta_sospecha).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { Propuesta, Senal } from './sospecha'

export interface Carta { propuesta: string; texto: string; cambiada_at: string; revisada_at: string | null }
export interface Sospecha {
  id: string; party_id: string | null; notificacion_id: string | null; recibido_el: string; remitente: string | null; texto: string
  senales: Senal[]; propuesta: Propuesta; decision: 'falsa' | 'verdadera' | null; creado_at: string
}

export async function leerCarta(notificacion: string): Promise<Carta | null> {
  const { data, error } = await tabla('conta_cyn_carta').select('propuesta, texto, cambiada_at, revisada_at').eq('notificacion_id', notificacion).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer la carta', error))
  return data as unknown as Carta | null
}
export const guardarCarta = (notificacion: string, propuesta: string, texto: string, revisada: boolean) =>
  rpc<string>('conta_cyn_carta_guardar', { p_notificacion: notificacion, p_propuesta: propuesta, p_texto: texto, p_revisada: revisada })

export const ULTIMAS = 100
/** Las últimas dudas apuntadas, y cuántas hay en total. */
export async function leerSospechas(cuenta: string): Promise<{ filas: Sospecha[]; total: number }> {
  const { data, error, count } = await tabla('conta_cyn_sospecha').select('id, party_id, notificacion_id, recibido_el, remitente, texto, senales, propuesta, decision, creado_at', { count: 'exact' })
    .eq('account_id', cuenta).order('creado_at', { ascending: false }).limit(ULTIMAS)
  if (error) throw new Error(mensaje('No se han podido leer las comprobaciones', error))
  const filas = (data ?? []) as unknown as Sospecha[]
  return { filas, total: count ?? filas.length }
}
export const apuntarSospecha = (cuenta: string, datos: Record<string, unknown>) => rpc<string>('conta_cyn_sospecha_apuntar', { p_cuenta: cuenta, p_datos: datos })
export async function borrarSospecha(id: string): Promise<string> {
  const { error } = await tabla('conta_cyn_sospecha').delete().eq('id', id)
  if (error) throw new Error(mensaje('No se ha podido borrar', error))
  return 'Comprobación borrada.'
}
export const decidir = (id: string, decision: 'falsa' | 'verdadera') => rpc<string>('conta_cyn_sospecha_decidir', { p_sospecha: id, p_decision: decision })
