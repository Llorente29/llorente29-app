// src/modules/conta/crm/cobros/api.ts
//
// C7a · Lo que lee y escribe el tablero de Cobros. Las tarjetas y sus pasos son del núcleo del CRM (RLS de quien llama);
// el ajuste por empresa se cambia con conta_crm_cobro_ajuste_guardar (solo administradores).
import { rpc, tabla } from '@/modules/conta/services/bd'
import type { PasoCobro, TareaDeTarjeta, TarjetaCobro } from './modelo'

export interface AjusteCobros {
  encendido: boolean; tarea_para: string | null; tarea_para_nombre: string | null; tarea_dias: number
  cambiado_at: string | null; cambiado_nombre: string | null; puede_cambiar: boolean; traidas?: number
}

async function filas<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T[]> {
  const { data, error } = await q
  if (error) throw new Error(`${que}: ${error.message}`)
  return (data ?? []) as T[]
}

/** El embudo «Cobros» de la cuenta con sus pasos (null si ninguna empresa lo ha encendido aún). */
export async function leerEmbudoCobros(cuenta: string): Promise<{ embudoId: string; pasos: PasoCobro[] } | null> {
  const obj = await filas<{ id: string }>(tabla('conta_crm_objeto').select('id').eq('account_id', cuenta).eq('clave', 'cobro').limit(1), 'El objeto Cobro')
  if (!obj[0]) return null
  const emb = await filas<{ id: string }>(tabla('conta_crm_embudo').select('id').eq('objeto_id', obj[0].id).eq('clave', 'cobros').limit(1), 'El embudo Cobros')
  if (!emb[0]) return null
  const pasos = await filas<PasoCobro>(tabla('conta_crm_paso').select('id, clave, nombre, orden, color, dias_max, cierre')
    .eq('embudo_id', emb[0].id).is('archivado_at', null).order('orden'), 'Los pasos de Cobros')
  return { embudoId: emb[0].id, pasos }
}

/** Las tarjetas de una empresa, todas sus notas (el mes se elige en pantalla). De mil en mil: la API no da más de una vez. */
export async function leerTarjetas(cuenta: string, embudoId: string, empresa: string): Promise<TarjetaCobro[]> {
  const r: TarjetaCobro[] = []
  for (let desde = 0; ; desde += 1000) {
    const trozo = await filas<TarjetaCobro>(tabla('conta_crm_registro').select('id, titulo, importe, paso_id, paso_desde, responsable_id, party_id, datos')
      .eq('account_id', cuenta).eq('embudo_id', embudoId).eq('externo_crm', 'sumied_cobros').eq('datos->>company_id', empresa)
      .is('archivado_at', null).order('id').range(desde, desde + 999), 'Las tarjetas de Cobros')
    r.push(...trozo)
    if (trozo.length < 1000) return r
  }
}

/** Las tareas abiertas del devuelto de esas tarjetas (la madre, no sus pasos). */
export async function leerTareas(cuenta: string, registros: string[]): Promise<TareaDeTarjeta[]> {
  if (registros.length === 0) return []
  const r: TareaDeTarjeta[] = []
  for (let i = 0; i < registros.length; i += 200) {
    r.push(...await filas<TareaDeTarjeta>(tabla('conta_crm_tarea').select('registro_id, responsable_id, vence_at')
      .eq('account_id', cuenta).in('registro_id', registros.slice(i, i + 200)).contains('etiquetas', ['cobro_devuelto'])
      .is('padre_id', null).not('estado', 'in', '("hecha","cancelada")'), 'Las tareas de Cobros'))
  }
  return r
}

export const leerAjuste = (empresa: string) => rpc<AjusteCobros>('conta_crm_cobro_ajuste_leer', { p_company: empresa })

export const guardarAjuste = (empresa: string, a: { encendido: boolean; tarea_para: string | null; tarea_dias: number }) =>
  rpc<AjusteCobros>('conta_crm_cobro_ajuste_guardar', { p_company: empresa, p_datos: a })
