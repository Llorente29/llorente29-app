// src/modules/conta/laboral/envios/enviosService.ts
//
// A1 · Lee y mueve los envíos laborales. Mandar y consultar los hace el servidor (conta-laboral-envio): desde aquí no sale nada a ningún organismo.
// null: esta cuenta o esta persona no tiene la bandeja (o la base aún no la tiene).

import { supabase } from '@/lib/supabase'
import type { Detalle, Escenario, Lista } from './envios'

const FALLOS: readonly (readonly [string, string])[] = [
  ['NO_AUTORIZADO', 'No tienes permiso para este envío.'],
  ['ENVIO_CAMBIADO', 'Este envío ha cambiado mientras lo mirabas. Ya está al día: vuelve a mirarlo.'],
  ['ENVIO_PUERTA_CERRADA', 'Los envíos de este trámite están cerrados para esta empresa. No se ha confirmado.'],
  ['ENVIO_SALIENDO', 'Todavía está saliendo. Espera unos minutos.'],
  ['ENVIO_SIN_MOTIVO', 'Escribe el motivo.'],
]
const frase = (m: string) => FALLOS.find(([k]) => m.includes(k))?.[1] ?? `No se ha podido guardar: ${m}`

function base() {
  if (!supabase) throw new Error('Sin conexión con la base.')
  return supabase
}
const rpc = async (f: string, args: Record<string, unknown>) => (await base().rpc(f as never, args as never)) as unknown as { data: unknown; error: { code?: string; message: string } | null }
async function hacer<T = unknown>(f: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(f, args)
  if (error) throw new Error(frase(error.message))
  return data as T
}

export async function leerEnvios(pruebas: boolean): Promise<Lista | null> {
  const { data, error } = await rpc('lab_envios', { p_pruebas: pruebas })
  if (error) {
    if (error.code === '42501' || error.code === 'PGRST202') return null
    throw new Error(`No se han podido leer los envíos: ${error.message}`)
  }
  return data as Lista
}
export const leerEnvio = (id: string) => hacer<Detalle>('lab_envio_ver', { p_id: id })
export const confirmarEnvio = (id: string, huella: string) => hacer('lab_envio_confirmar', { p_id: id, p_huella: huella })
export const anularEnvio = (id: string, motivo: string) => hacer('lab_envio_anular', { p_id: id, p_motivo: motivo })
export const aclararEnvio = (id: string, consta: boolean, nota: string) => hacer('lab_envio_aclarar', { p_id: id, p_consta: consta, p_nota: nota })
export const probarEnvio = (empresa: string, tramite: string, escenario: Escenario) =>
  hacer<{ id: string }>('lab_envio_probar', { p_company: empresa, p_tramite: tramite, p_escenario: escenario })

/** Mandar, o preguntar en qué quedó. Lo que devuelve es lo que se dice en pantalla. */
export async function pedirAlServidor(accion: 'enviar' | 'consultar', envio: string): Promise<{ ok: boolean; mensaje: string }> {
  const { data, error } = await base().functions.invoke('conta-laboral-envio', { body: { accion, envio } })
  if (!error) return data as { ok: boolean; mensaje: string }
  const r = (error as { context?: unknown }).context
  const cuerpo = r instanceof Response ? ((await r.json().catch(() => null)) as { mensaje?: string } | null) : null
  return { ok: false, mensaje: cuerpo?.mensaje ?? 'No ha contestado el servidor. Mira en qué ha quedado el envío antes de repetir.' }
}
