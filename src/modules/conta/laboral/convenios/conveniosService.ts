// src/modules/conta/laboral/convenios/conveniosService.ts
//
// ASP7 · Lee los convenios y llama a lo de NOM1c (lab_convenio_copiar, guardar, comparar, activar y quitar). La base decide
// quién puede; aquí solo se traduce lo que contesta.

import { supabase } from '@/lib/supabase'
import type { Equivalencia } from './equivalencias'
import { paraGuardar, type Comparacion, type Importe, type Paga, type Regla, type Version } from './convenios'

const CAMPOS = 'id,account_id,convenio_codigo,codigo_oficial,nombre,desde,desde_supuesto,hasta,estado,origen,boletin,enlace,nota'
const CAMPOS_IMPORTE = 'version_id,categoria,categoria_nombre,grupo_profesional,grupo_cotizacion,concepto_codigo,concepto_nombre,importe,unidad,cada_mes,meses,modo_pago,pagina,duda'

function db() {
  if (!supabase) throw new Error('Sin conexión con la base.')
  return supabase
}
const leido = (e: { message: string } | null) => { if (e) throw new Error(`No se han podido leer los convenios: ${e.message}`) }

/** Las del despacho y las de la biblioteca (sin cuenta). Las categorías se cuentan, no se traen. */
export async function leerVersiones(accountId: string): Promise<Version[]> {
  const { data, error } = await db().from('lab_convenio_version' as never).select(CAMPOS)
    .or(`account_id.eq.${accountId},account_id.is.null`).order('nombre').order('desde', { ascending: false })
  leido(error)
  const vs = (data ?? []) as unknown as Omit<Version, 'categorias'>[]
  return Promise.all(vs.map(async (v) => ({ ...v, categorias: await contarCategorias(v.id) })))
}

/** De mil en mil: un convenio de Cegid pasa de las mil filas que devuelve una lectura. */
export async function leerImportes(versionId: string): Promise<Importe[]> {
  const todo: Importe[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db().from('lab_convenio_importe' as never).select(CAMPOS_IMPORTE)
      .eq('version_id', versionId).order('categoria').order('concepto_codigo').range(desde, desde + 999)
    leido(error)
    const tramo = (data ?? []) as unknown as Importe[]
    todo.push(...tramo.map((i) => ({ ...i, importe: i.importe === null ? null : Number(i.importe) })))
    if (tramo.length < 1000) return todo
  }
}

async function contarCategorias(versionId: string): Promise<number> {
  const vistas = new Set<string>()
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db().from('lab_convenio_importe' as never).select('categoria')
      .eq('version_id', versionId).neq('categoria', '*').order('categoria').order('concepto_codigo').range(desde, desde + 999)
    leido(error)
    const tramo = (data ?? []) as unknown as { categoria: string }[]
    for (const f of tramo) vistas.add(f.categoria)
    if (tramo.length < 1000) return vistas.size
  }
}

export async function leerPagasYReglas(versionId: string): Promise<{ pagas: Paga[]; reglas: Regla[] }> {
  const [p, r] = await Promise.all([
    db().from('lab_convenio_paga' as never).select('orden,nombre,devengo_desde,devengo_hasta,dia_pago,dias,pagina,duda').eq('version_id', versionId).order('orden'),
    db().from('lab_convenio_regla' as never).select('clave,valor,articulo,pagina,texto,duda').eq('version_id', versionId).order('clave'),
  ])
  leido(p.error); leido(r.error)
  return { pagas: (p.data ?? []) as unknown as Paga[], reglas: (r.data ?? []) as unknown as Regla[] }
}

/** Las parejas que alguien ha decidido para un código de convenio. */
export async function leerEquivalencias(accountId: string, codigo: string): Promise<Equivalencia[]> {
  const { data, error } = await db().from('lab_convenio_equivalencia' as never).select('categoria,categoria_nueva')
    .eq('account_id', accountId).eq('convenio_codigo', codigo).order('categoria').limit(1000)
  leido(error)
  return (data ?? []) as unknown as Equivalencia[]
}

/** Los códigos con los que el despacho ya tiene puesta gente: al copiar de la biblioteca se elige uno. */
export async function leerCodigos(accountId: string): Promise<{ codigo: string; nombre: string }[]> {
  const { data, error } = await db().from('lab_convenio' as never).select('codigo,nombre').eq('account_id', accountId).order('codigo')
  leido(error)
  return (data ?? []) as unknown as { codigo: string; nombre: string }[]
}

async function llamar<T>(funcion: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(funcion as never, args as never)
  if (error) {
    if (error.code === '42501') throw new Error('No tienes permiso para cambiar convenios. Lo hace quien administra la cuenta o lleva Laboral de todas las empresas.')
    if (error.message.includes('NO_EXISTE')) throw new Error('Esa tabla ya no existe. Vuelve a la lista.')
    throw new Error(`No se ha podido: ${error.message}`)
  }
  return data as unknown as T
}

export interface Contestado { ok: boolean; id?: string; faltan?: { campo: string; mensaje: string }[]; confirmar?: boolean; dudas?: string[] }

export const copiar = (version: string, codigo: string | null, desde: string, subida: number) =>
  llamar<Contestado>('lab_convenio_copiar', { p_version: version, p_codigo: codigo, p_desde: desde, p_subida: subida || null })
/** La lista que se manda sustituye a la entera: van todos los importes, no solo el cambiado. */
export const guardarImportes = (version: string, importes: readonly Importe[]) =>
  llamar<Contestado>('lab_convenio_guardar', { p_version: version, p_datos: { importes: paraGuardar(importes) } })
/** Como con los importes, la lista sustituye a la entera. */
export const guardarReglas = (version: string, reglas: readonly Regla[]) => llamar<Contestado>('lab_convenio_guardar', { p_version: version, p_datos: { reglas } })
export const emparejar = (codigo: string, parejas: readonly { categoria: string; nueva: string | null; antes: string | null }[]) =>
  llamar<Contestado>('lab_convenio_emparejar', { p_convenio: codigo, p_parejas: parejas })
export const comparar = (version: string) => llamar<Comparacion>('lab_convenio_comparar', { p_version: version })
export const activar = (version: string, confirma: boolean) => llamar<Contestado>('lab_convenio_activar', { p_version: version, p_confirma: confirma })
export const quitar = (version: string) => llamar<Contestado & { vuelve?: string | null }>('lab_convenio_quitar', { p_version: version })
