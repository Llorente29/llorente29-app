// src/modules/conta/despacho/api.ts
//
// SEM1b · Lo que el semáforo de autónomos pide a la base (SEM1a, tablas y funciones conta_semaforo_*) y a la edge
// conta-erp10-semaforo. Se lee de las tablas (RLS por cuenta) y se escribe solo con las funciones.
import { supabase } from '@/lib/supabase'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { FilaAutonomo, Marca } from '@/modules/conta/despacho/semaforo'

async function leer<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(mensaje(que, error as never))
  return (data ?? []) as T
}

export const leerLista = (cuenta: string) => leer<FilaAutonomo[]>(
  tabla('conta_semaforo_autonomo').select('codigo, nombre, nif, origen, tipo_contabilidad, lectura, leido_en, error, quitado_en, quitado_motivo').eq('account_id', cuenta),
  'No se ha podido leer la lista del semáforo')

export const leerMarcas = (cuenta: string) => leer<Marca[]>(
  tabla('conta_semaforo_marca').select('codigo, situacion, valor, nota, marcado_por, marcado_en').eq('account_id', cuenta),
  'No se han podido leer las marcas del semáforo')

export type Anterior = { situacion: string; valor: 'si' | 'no'; nota: string | null; marcado_por: string | null; marcado_en: string; cambiado_en: string }
export const leerHistorial = (cuenta: string, codigo: string) => leer<Anterior[]>(
  tabla('conta_semaforo_marca_historial').select('situacion, valor, nota, marcado_por, marcado_en, cambiado_en').eq('account_id', cuenta).eq('codigo', codigo)
    .order('cambiado_en', { ascending: false }),
  'No se ha podido leer el historial de marcas')

/** Las empresas del despacho con código: cuántas hay y cuáles ya están en Sumied (tienen company_id). */
export async function leerEmpresasConCodigo(cuenta: string): Promise<{ codigos: number; enSumied: string[] }> {
  const f = await leer<{ codigo: string | null; company_id: string | null }[]>(
    tabla('conta_despacho_empresa').select('codigo, company_id').eq('account_id', cuenta), 'No se ha podido leer la lista del despacho')
  const conCodigo = f.filter((x) => x.codigo && String(x.codigo).trim() !== '')
  return { codigos: conCodigo.length, enSumied: conCodigo.filter((x) => x.company_id).map((x) => String(x.codigo).replace(/^0+/, '')) }
}

export async function leerNombres(cuenta: string): Promise<Record<string, string>> {
  const f = await leer<{ user_id: string; display_name: string | null }[]>(
    tabla('user_profiles').select('user_id, display_name').eq('account_id', cuenta), 'No se han podido leer las personas')
  return Object.fromEntries(f.filter((x) => x.display_name).map((x) => [x.user_id, x.display_name as string]))
}

/** ¿Tiene el despacho la conexión de ERP10 (conector «erp10», de la cuenta)? */
export async function hayConexionErp10(cuenta: string): Promise<boolean> {
  const f = await leer<unknown[]>(
    tabla('account_connector').select('id, connector!inner(code)').eq('account_id', cuenta).eq('scope', 'account').eq('connector.code', 'erp10').limit(1),
    'No se ha podido comprobar la conexión con ERP10')
  return f.length > 0
}

export const anadir = (despacho: string, codigos: string[]) =>
  rpc<{ anadidos: number; ya_estaban: number; no_validos: string[] }>('conta_semaforo_anadir', { p_despacho: despacho, p_codigos: codigos })
export const desdeLista = (despacho: string) =>
  rpc<{ anadidos: number; ya_estaban: number; no_validos: string[] }>('conta_semaforo_desde_lista', { p_despacho: despacho })
export const marcar = (despacho: string, codigo: string, marcas: Record<string, { valor: 'si' | 'no'; nota?: string }>) =>
  rpc<{ marcadas: number; sin_cambio: number }>('conta_semaforo_marcar', { p_despacho: despacho, p_codigo: codigo, p_marcas: marcas })
export const quitar = (despacho: string, codigo: string) => rpc<unknown>('conta_semaforo_quitar', { p_despacho: despacho, p_codigo: codigo })

export type ResultadoLectura = { codigo: string; bien: boolean; texto: string }
/** «Leer de ERP10»: la edge, de 2 en 2 (su tope). Nunca lanza: si falla del todo, dice por qué y qué hacer. */
export async function leerDeErp10(despacho: string, codigos: string[]): Promise<{ resultados: ResultadoLectura[]; sinConexion: boolean; error: string | null }> {
  if (!supabase) return { resultados: [], sinConexion: false, error: 'Sin conexión con la base.' }
  const { data, error } = await supabase.functions.invoke('conta-erp10-semaforo', { body: { accion: 'leer', despacho, codigos } })
  if (!error && data && Array.isArray((data as { resultados?: unknown }).resultados)) {
    return { resultados: (data as { resultados: ResultadoLectura[] }).resultados, sinConexion: false, error: null }
  }
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const c = await ctx.clone().json().catch(() => null) as { error?: string; resultados?: ResultadoLectura[] } | null
    const sinConexion = ctx.status === 409 && /Conecta ERP10/i.test(c?.error ?? '')
    return { resultados: c?.resultados ?? [], sinConexion, error: c?.error ?? `La lectura de ERP10 ha contestado ${ctx.status}. Inténtalo otra vez en un momento.` }
  }
  return { resultados: [], sinConexion: false, error: `No se ha podido hablar con la lectura de ERP10${error ? ` (${error.message})` : ''}.` }
}
