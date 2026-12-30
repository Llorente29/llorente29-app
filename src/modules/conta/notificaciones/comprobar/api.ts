// src/modules/conta/notificaciones/comprobar/api.ts
//
// CMP1 · Lo que la comprobación pide a la base (20261230T2345_sthssp_cmp1_comprobar). Solo lee, menos lo que corrige una persona y la tarea que
// ella deja apuntada: suya, solo en Sumied y sin avisar a nadie.
import { supabase } from '@/lib/supabase'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { crearTarea } from '@/modules/conta/crm/tareas/api'
import { alasSeis, type Aplazamientos, type Comprobacion, type DatosCarta } from './modelo'

export const leerComprobacion = (id: string) => rpc<Comprobacion>('conta_cyn_comprobar', { p_notificacion: id })
export const guardarDatos = (id: string, datos: DatosCarta | null) => rpc<string>('conta_cyn_comprobar_guardar', { p_notificacion: id, p_datos: datos })
export const leerAplazamientos = (cuenta: string) => rpc<Aplazamientos>('conta_cyn_aplazamientos', { p_cuenta: cuenta })

/** Deja la tarea a nombre de quien la pide. Si ya hay una abierta igual de ese cliente, no la repite. */
export async function apuntarTarea(cuenta: string, party: string | null, titulo: string, detalle: string, puntos: string[], dia: string): Promise<string> {
  const { data: sesion } = await supabase!.auth.getSession()
  const yo = sesion.session?.user.id
  if (!yo) throw new Error('Hay que entrar para apuntar una tarea.')
  const nombre = titulo.slice(0, 200)
  let q = tabla('conta_crm_tarea').select('id').eq('account_id', cuenta).eq('titulo', nombre).is('hecha_at', null).is('archivado_at', null).neq('estado', 'cancelada')
  q = party ? q.eq('party_id', party) : q.is('party_id', null)
  const { data, error } = await q.limit(1)
  if (error) throw new Error(mensaje('No se ha podido mirar si ya estaba la tarea', error))
  if (data?.length) return `Ya estaba apuntada: «${nombre}».`
  const id = await crearTarea(cuenta, { titulo: nombre, detalle, puntos, responsable_id: yo, vence_at: alasSeis(dia), prioridad: 3, etiquetas: ['notificación'], solo_sumied: true })
  if (party) {
    const { error: e } = await tabla('conta_crm_tarea').update({ party_id: party }).eq('id', id)
    if (e) throw new Error(mensaje('La tarea está creada, pero no se ha podido poner en la ficha del cliente', e))
  }
  return `Apuntada en tus tareas, solo en Sumied: «${nombre}».`
}
