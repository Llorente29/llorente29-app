// src/modules/conta/avisos/campana.ts
//
// AVI1 · La campana de Sumied: los avisos de cada persona (conta_crm_aviso). Lo que no toca la base va aparte para probarlo
// (tests/unit/modules/conta/avisos/campana.test.ts). Se lee con «*» a propósito: una base sin la tanda no tiene `url`.
import { mensaje, tabla } from '@/modules/conta/services/bd'

export interface Aviso {
  id: string; texto: string; creado_at: string; leido_at: string | null
  objeto: string | null; objeto_id: string | null; url?: string | null
}

/** Cuántos trae cada «Ver más». */
export const TANDA = 30
/** La cifra roja solo cuenta los de los últimos días (interrumpe, regla 7); la lista los enseña todos. */
export const DIAS_DE_LA_CIFRA = 7

/** La pantalla que abre un aviso: la suya o, en los de antes, la que dice su objeto. */
export function destino(a: Pick<Aviso, 'url' | 'objeto' | 'objeto_id'>): string {
  // EMB1 · Una ficha se abre en Embudos si es de un embudo; si no lo es, esa pantalla lleva a la de siempre.
  const ficha = a.url?.match(/^\/conta\/crm\?ficha=([\w-]+)$/)?.[1]
  if (ficha) return `/conta/crm/embudos?ficha=${ficha}`
  if (a.url && a.url.startsWith('/') && !a.url.startsWith('//')) return a.url
  if (a.objeto_id) {
    if (a.objeto === 'tarea') return `/conta/crm/tareas?tarea=${a.objeto_id}`
    if (a.objeto === 'chat') return `/conta/crm/chat?chat=${a.objeto_id}`
    if (a.objeto === 'conversacion') return `/conta/crm?conversacion=${a.objeto_id}`
    if (a.objeto === 'registro') return `/conta/crm/embudos?ficha=${a.objeto_id}`
  }
  return '/conta/crm/hoy'
}

export function cuando(iso: string, ahora: Date): string {
  const min = Math.floor((ahora.getTime() - new Date(iso).getTime()) / 60_000)
  if (min < 1) return 'ahora mismo'
  if (min < 60) return `hace ${min} min`
  if (min < 24 * 60) return `hace ${Math.floor(min / 60)} h`
  return new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export const cifra = (n: number): string => (n > 99 ? '99+' : String(n))

export async function leerAvisos(cuenta: string, yo: string, limite: number): Promise<Aviso[]> {
  const { data, error } = await tabla('conta_crm_aviso').select('*').eq('account_id', cuenta).eq('user_id', yo)
    .order('creado_at', { ascending: false }).limit(limite)
  if (error) throw new Error(mensaje('No se han podido leer tus avisos', error))
  return (data ?? []) as unknown as Aviso[]
}

export async function contarSinLeer(cuenta: string, yo: string, ahora: Date): Promise<number> {
  const desde = new Date(ahora.getTime() - DIAS_DE_LA_CIFRA * 86_400_000).toISOString()
  const { count, error } = await tabla('conta_crm_aviso').select('id', { count: 'exact', head: true })
    .eq('account_id', cuenta).eq('user_id', yo).is('leido_at', null).gte('creado_at', desde)
  if (error) throw new Error(mensaje('No se han podido contar tus avisos', error))
  return count ?? 0
}

/** Marca como leído uno (`id`) o todos los de la persona. */
export async function marcarLeidos(cuenta: string, yo: string, id: string | null): Promise<void> {
  let q = tabla('conta_crm_aviso').update({ leido_at: new Date().toISOString() } as never).eq('account_id', cuenta).eq('user_id', yo).is('leido_at', null)
  if (id) q = q.eq('id', id)
  const { error } = await q
  if (error) throw new Error(mensaje('No se ha podido marcar como leído', error))
}
