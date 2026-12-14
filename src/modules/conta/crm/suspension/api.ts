// src/modules/conta/crm/suspension/api.ts
//
// SUS1 · Lo que la marca de cliente suspendido pregunta a la base. Todo por funciones de la base que miran la cuenta
// (regla 9) y el permiso: conta_clientes_suspendidos, conta_cliente_suspension_historial,
// conta_cliente_suspension_levantar, conta_enlace_pago_recibo (FP2a) y el ajuste de la empresa.
// Regla 40: los nombres de aquí son los de la migración 20261214T1912_sus1_cliente_suspendido.
import { rpc } from '@/modules/conta/services/bd'
import type { EventoSuspension, Suspendido } from '@/modules/conta/crm/suspension/modelo'

export function leerSuspendidos(cuenta: string): Promise<Suspendido[]> {
  return rpc<Suspendido[]>('conta_clientes_suspendidos', { p_cuenta: cuenta }).then((x) => x ?? [])
}

export function leerHistorial(cuenta: string, party: string): Promise<EventoSuspension[]> {
  return rpc<EventoSuspension[]>('conta_cliente_suspension_historial', { p_cuenta: cuenta, p_party: party }).then((x) => x ?? [])
}

export function levantarSuspension(id: string, motivo: string): Promise<{ suspension: string; cliente: string; avisadas: number }> {
  return rpc('conta_cliente_suspension_levantar', { p_suspension: id, p_motivo: motivo })
}

/** El token del enlace de pago del recibo por lo que debe; null si la empresa no tiene pasarela (TPV o Stripe). */
export function prepararEnlacePago(recibo: string, cent: number): Promise<string | null> {
  return rpc<string | null>('conta_enlace_pago_recibo', { p_recibo: recibo, p_importe_cent: cent })
}

export interface AjusteSuspension {
  avisar_responsables: boolean
  avisar_administradores: boolean
  departamentos: string[]
  personas: string[]
  canal_cobros: boolean
  levantan: string[]
  chat_id: string | null
  cambiado_at: string | null
  cambiado_nombre: string | null
  puedo_cambiar: boolean
  gente: { user_id: string; nombre: string; admin: boolean }[]
  departamentos_cuenta: { id: string; nombre: string }[]
}

export function leerAjusteSuspension(empresa: string): Promise<AjusteSuspension> {
  return rpc<AjusteSuspension>('conta_recobro_suspension_ajuste_leer', { p_company: empresa })
}

export function guardarAjusteSuspension(empresa: string, datos: Pick<AjusteSuspension,
  'avisar_responsables' | 'avisar_administradores' | 'departamentos' | 'personas' | 'canal_cobros' | 'levantan'>): Promise<AjusteSuspension> {
  return rpc<AjusteSuspension>('conta_recobro_suspension_ajuste_guardar', { p_company: empresa, p_datos: datos })
}
