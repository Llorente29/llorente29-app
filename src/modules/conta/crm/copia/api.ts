// src/modules/conta/crm/copia/api.ts
//
// CRM05 · Lo que «Estado de la copia» pide a la base (20261211T1915). Solo un administrador del CRM.
import { rpc } from '@/modules/conta/services/bd'
import { supabase } from '@/lib/supabase'
import type { EstadoCopia } from '@/modules/conta/crm/copia/modelo'

export const leerEstado = (cuenta: string) => rpc<EstadoCopia>('conta_crm_bitrix_estado', { p_cuenta: cuenta })
export const encender = (cuenta: string, encendida: boolean) =>
  rpc<{ frase: string }>('conta_crm_bitrix_encender', { p_cuenta: cuenta, p_encendida: encendida })
export const ponerseAlDia = (cuenta: string) => rpc<{ frase: string }>('conta_crm_bitrix_ahora', { p_cuenta: cuenta })

/** BTAR · El webhook aparte para leer las tareas (20261221T2200). La dirección no vuelve nunca a la pantalla. */
export interface EstadoClaveTareas { portal: string | null; clave: boolean; quien: string | null; cuando: string | null
  /** BTAR · Desde cuándo toda tarea nueva nace en los dos sitios; null, apagado. Sin la clave, la base todavía no lo sabe hacer. */
  todas_desde?: string | null; todas_quien?: string | null }
export const leerClaveTareas = (cuenta: string) => rpc<EstadoClaveTareas | null>('conta_crm_tareas_clave_estado', { p_account: cuenta })
export const ponerTareasEnLosDos = (cuenta: string, si: boolean) => rpc<{ frase: string }>('conta_crm_tareas_todas_poner', { p_account: cuenta, p_si: si })
export const quitarClaveTareas = (cuenta: string) => rpc<{ frase: string }>('conta_crm_tareas_clave_quitar', { p_account: cuenta })

/** BTAR · Quién lleva en Sumied las tareas de alguien de Bitrix24 sin usuario (20261226T1230). Allí no cambia nada. */
export interface TareasDeOtro {
  sin_usuario: { bitrix_id: string; nombre: string | null; activo: boolean | null; lleva: string | null; abiertas: number; sin_nadie: number }[]
  equipo: { id: string; nombre: string }[]
}
export const leerTareasDeOtro = (cuenta: string) => rpc<TareasDeOtro>('conta_crm_tareas_de_otro', { p_account: cuenta })
export const ponerQuienLleva = (cuenta: string, bitrix: string, persona: string | null) =>
  rpc<{ tareas: number; frase: string }>('conta_crm_tareas_lleva_poner', { p_account: cuenta, p_bitrix: bitrix, p_user: persona })

/** CHB6 · La clave de Bitrix24 de quien quiere sus mensajes directos en Sumied (20261229T1000). Cada uno ve solo la suya. */
export interface EstadoMisDirectos { portal: string | null; clave: boolean; ocupado: boolean; encendido: boolean; cuando: string | null; conversaciones: number; al_dia: number }
export const leerMisDirectos = (cuenta: string) => rpc<EstadoMisDirectos | null>('conta_bitrix_directos_mio', { p_cuenta: cuenta })
export const quitarClaveDirectos = (cuenta: string) => rpc<{ frase: string }>('conta_bitrix_directos_quitar', { p_cuenta: cuenta })

export const guardarClaveTareas = (cuenta: string, url: string) => guardarClave('clave_tareas', cuenta, url)
export const guardarClaveDirectos = (cuenta: string, url: string) => guardarClave('clave_directos', cuenta, url)

/** La comprueba en Bitrix24 y la guarda; si algo falta, el error dice qué. */
async function guardarClave(accion: 'clave_tareas' | 'clave_directos', cuenta: string, url: string): Promise<{ frase: string }> {
  const { data, error } = await supabase!.functions.invoke('conta-bitrix-leer', { body: { accion, cuenta, url: url.trim() } })
  if (!error) return data as { frase: string }
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as { error?: string } | null : null
  throw new Error(cuerpo?.error ?? `No se ha guardado: ${error.message}`)
}
