// src/modules/conta/despacho/api.ts
//
// SEM1b · Lo que el semáforo de autónomos pide a la base (SEM1a, tablas y funciones conta_semaforo_*) y a la edge
// conta-erp10-semaforo. Se lee de las tablas (RLS por cuenta) y se escribe solo con las funciones.
import { supabase } from '@/lib/supabase'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { FilaAutonomo, Marca, ResultadoAnadir } from '@/modules/conta/despacho/semaforo'
import type { Item, Lote } from '@/modules/conta/despacho/altaBloque'

async function leer<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(mensaje(que, error as never))
  return (data ?? []) as T
}

/** PostgREST corta en 1.000 filas por petición: se lee de 1.000 en 1.000 hasta que una página viene corta (ordenada por clave). */
async function leerTodo<T>(pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T[]> {
  const todo: T[] = []
  for (let desde = 0; ; desde += 1000) {
    const p = await leer<T[]>(pagina(desde, desde + 999), que)
    todo.push(...p)
    if (p.length < 1000) return todo
  }
}

export const leerLista = (cuenta: string) => leerTodo<FilaAutonomo>(
  (d, h) => tabla('conta_semaforo_autonomo').select('codigo, nombre, nif, origen, tipo_contabilidad, lectura, leido_en, error, quitado_en, quitado_motivo, aplazado_en').eq('account_id', cuenta).order('codigo').range(d, h),
  'No se ha podido leer la lista del semáforo')

export const leerMarcas = (cuenta: string) => leerTodo<Marca>(
  (d, h) => tabla('conta_semaforo_marca').select('codigo, situacion, valor, nota, marcado_por, marcado_en').eq('account_id', cuenta).order('codigo').order('situacion').range(d, h),
  'No se han podido leer las marcas del semáforo')

export type Anterior = { situacion: string; valor: 'si' | 'no'; nota: string | null; marcado_por: string | null; marcado_en: string; cambiado_en: string }
export const leerHistorial = (cuenta: string, codigo: string) => leer<Anterior[]>(
  tabla('conta_semaforo_marca_historial').select('situacion, valor, nota, marcado_por, marcado_en, cambiado_en').eq('account_id', cuenta).eq('codigo', codigo)
    .order('cambiado_en', { ascending: false }),
  'No se ha podido leer el historial de marcas')

/** Las empresas del despacho con código: cuántas hay y cuáles ya están en Sumied (tienen company_id). */
export async function leerEmpresasConCodigo(cuenta: string): Promise<{ codigos: number; enSumied: string[]; sinServicios: string[] }> {
  const f = await leerTodo<{ codigo: string | null; company_id: string | null; obligaciones?: string | null; facturacion?: string | null }>(
    (d, h) => tabla('conta_despacho_empresa').select('codigo, company_id, obligaciones:erp10->>obligaciones, facturacion:erp10->>facturacion').eq('account_id', cuenta).order('id').range(d, h), 'No se ha podido leer la lista del despacho')
  const conCodigo = f.filter((x) => x.codigo && String(x.codigo).trim() !== '')
  return {
    codigos: conCodigo.length, enSumied: conCodigo.filter((x) => x.company_id).map((x) => String(x.codigo).replace(/^0+/, '')),
    sinServicios: conCodigo.filter((x) => x.obligaciones === 'false' && x.facturacion === 'false').map((x) => String(x.codigo).replace(/^0+/, '')),
  }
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
export const desdeLista = (despacho: string) => rpc<ResultadoAnadir>('conta_semaforo_desde_lista', { p_despacho: despacho })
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

// ── ALT7d · Alta en bloque (conta_alta_bloque*, ALT7a). Se lee de las tablas (RLS: administradores) y se escribe solo con las funciones.
export const leerLotes = (cuenta: string) => leer<Lote[]>(
  tabla('conta_alta_bloque').select('id, estado, n_items, ok_por_nombre, ok_en, ok_texto, frenado_causa, frenado_n, frenado_en, acabado_en, creado_en')
    .eq('account_id', cuenta).order('creado_en', { ascending: false }),
  'No se han podido leer los lotes del alta en bloque')

/** Facturas emitidas por el despacho que esperan a cada código. */
export const leerEsperando = async (cuenta: string): Promise<Record<string, number>> =>
  Object.fromEntries((await rpc<{ codigo: string; n: number }[]>('conta_alta_bloque_esperando', { p_despacho: cuenta })).map((x) => [x.codigo, x.n]))

export const aplazar = (cuenta: string, codigo: string, si: boolean) =>
  rpc<{ texto: string }>('conta_alta_bloque_aplazar', { p_despacho: cuenta, p_codigo: codigo, p_aplazar: si })

export const leerItemsDeLotes = (cuenta: string) => leer<Item[]>(
  tabla('conta_alta_bloque_item').select('id, lote_id, codigo, orden, regimen, estado, pasos, causa, causa_texto, company_id, cuadre_estado, cuadre_diferencias, en_salida_en')
    .eq('account_id', cuenta).order('orden', { ascending: true }),
  'No se han podido leer los autónomos del alta en bloque')

export type Pdf = { total: number; resueltos: number; sinPdf: number }
/** PDF traídos de ERP10 por empresa (conta_estimacion_erp10_pdf): recuentos exactos, sin bajar filas. «sin_pdf» no es fallo. */
export async function leerPdfPorEmpresa(cuenta: string, empresas: string[]): Promise<Record<string, Pdf>> {
  const cuenta1 = async (company: string, estados?: string[]) => {
    let q = tabla('conta_estimacion_erp10_pdf').select('id', { count: 'exact', head: true }).eq('account_id', cuenta).eq('company_id', company)
    if (estados) q = q.in('estado', estados)
    const { count, error } = await q
    if (error) throw new Error(mensaje('No se han podido contar los PDF', error as never))
    return count ?? 0
  }
  const filas = await Promise.all(empresas.map(async (c) => {
    const [total, guardados, sinPdf] = await Promise.all([cuenta1(c), cuenta1(c, ['guardado']), cuenta1(c, ['sin_pdf'])])
    return [c, { total, resueltos: guardados + sinPdf, sinPdf }] as const
  }))
  return Object.fromEntries(filas)
}

export type ResultadoLote = { lote_id: string; n: number; texto: string }
export const crearLote = (despacho: string, items: { codigo: string; regimen: string }[], texto: string) =>
  rpc<ResultadoLote>('conta_alta_bloque_crear', { p_despacho: despacho, p_items: items, p_texto: texto })
export const anularLote = (lote: string) => rpc<{ texto?: string }>('conta_alta_bloque_anular', { p_lote: lote })
export const seguirLote = (lote: string) => rpc<{ texto?: string }>('conta_alta_bloque_seguir', { p_lote: lote })
/** COM1 · Volver a traer las compras de un alta que no quedó completa: vuelve a la cola del alta. */
export const repetirItem = (item: string) => rpc<{ texto?: string }>('conta_alta_bloque_repetir', { p_item: item })
export const encenderItem = (item: string) => rpc<{ texto?: string }>('conta_alta_bloque_encender', { p_item: item })

/** Para «Ajustes › Salida a ERP10»: ¿esta empresa está en prueba por un alta en bloque? Devuelve el día del OK (dd/mm) o null. */
export async function enPruebaDeEmpresa(cuenta: string, company: string): Promise<string | null> {
  const s = await leer<{ en_prueba_item: string | null }[]>(
    tabla('conta_erp10_salida_empresa').select('en_prueba_item').eq('account_id', cuenta).eq('company_id', company).limit(1), 'No se ha podido leer si está en prueba')
  const item = s[0]?.en_prueba_item
  if (!item) return null
  const it = await leer<{ lote_id: string }[]>(tabla('conta_alta_bloque_item').select('lote_id').eq('id', item).limit(1), 'No se ha podido leer su lote')
  if (!it[0]) return null
  const l = await leer<{ ok_en: string }[]>(tabla('conta_alta_bloque').select('ok_en').eq('id', it[0].lote_id).limit(1), 'No se ha podido leer su lote')
  if (!l[0]) return null
  return new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Madrid' }).format(new Date(l[0].ok_en))
}
