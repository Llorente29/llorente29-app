// src/modules/conta/crm/plantillas/api.ts
//
// T1 · Lo que la pantalla de plantillas pide a la base. SIN base nueva: lee y escribe `conta_crm_tarea_plantilla` con la RLS de
// quien llama (la leen todos los del despacho; la cambian administradores y encargados: crm05, `_cambiar`). Todo con
// `account_id` (regla 9). Para saber cuánto se usa cada una cuenta las tareas con su `plantilla_id` (columna de crm05).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { DeSerie } from '@/modules/conta/crm/plantillas/catalogo'
import {
  aTiempo, esDeCobranza, filaDeSerie, usoDe, type EstadoVersion, type Paso, type PlantillaConUso, type PlantillaTarea, type Publicacion, type TareaDePlantilla,
} from '@/modules/conta/crm/plantillas/modelo'
import type { BorradorRespuesta, Respuesta } from '@/modules/conta/crm/plantillas/respuestas'

const COLUMNAS = 'id, nombre, sector, titulo, detalle, prioridad, dias_vence, estimado_min, pide_aprobacion, etiquetas, listas, subtareas, creado_at, archivado_at, version_actual'

type Fila = Omit<PlantillaTarea, 'id' | 'sector' | 'creado_at' | 'archivado_at'>

/** Las tareas nacidas de una plantilla, de mil en mil: con más de cien plantillas, preguntar una a una serían cientos de consultas. */
async function leerTareasDePlantilla(cuenta: string): Promise<TareaDePlantilla[]> {
  const todas: TareaDePlantilla[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await tabla('conta_crm_tarea').select('id, plantilla_id, creado_at, vence_at, hecha_at, archivado_at').eq('account_id', cuenta)
      .not('plantilla_id', 'is', null).order('id').range(de, de + 999)
    if (error) throw new Error(mensaje('No se pudo contar el uso de las plantillas', error))
    todas.push(...((data ?? []) as unknown as TareaDePlantilla[]))
    if ((data ?? []).length < 1000) return todas
  }
}

export interface Biblioteca { plantillas: PlantillaConUso[]; plazos: { hechas: number; bien: number } }
/** Todas las plantillas de la cuenta (también las archivadas, aparte), con su uso. */
export async function leerBiblioteca(cuenta: string): Promise<Biblioteca> {
  const [{ data, error }, aj, ts] = await Promise.all([
    tabla('conta_crm_tarea_plantilla').select(COLUMNAS).eq('account_id', cuenta).order('nombre'),
    // La cobranza guarda su plantilla en su ajuste (CBV1); si no tiene, vale la que se llama «Cobranza fin de mes».
    tabla('conta_crm_cobranza_ajuste').select('plantilla_id').eq('account_id', cuenta).maybeSingle(),
    leerTareasDePlantilla(cuenta),
  ])
  if (error) throw new Error(mensaje('No se pudieron leer las plantillas', error))
  const ps = (data ?? []) as unknown as (PlantillaTarea & { version_actual: number | null })[]
  const ajuste = aj.error ? null : ((aj.data as { plantilla_id: string | null } | null)?.plantilla_id ?? null), usos = usoDe(ts)
  return { plantillas: ps.map((p) => ({ ...p, ...(usos.get(p.id) ?? { uso: 0, enCurso: 0, vencidas: 0, ultimoUso: null }), laUsaCobranza: esDeCobranza(p, ajuste) })), plazos: aTiempo(ts) }
}

/** Añade las de serie que falten. Si otra persona ha puesto alguna a la vez, esa se salta. Devuelve cuántas ha añadido. */
export async function anadirDeSerie(cuenta: string, serie: readonly DeSerie[]): Promise<number> {
  if (!serie.length) return 0
  const { data, error } = await tabla('conta_crm_tarea_plantilla')
    .upsert(serie.map((d) => ({ account_id: cuenta, ...filaDeSerie(d) })), { onConflict: 'account_id,nombre', ignoreDuplicates: true }).select('id')
  if (error) throw new Error(textoDeError(error, 'No se pudieron añadir las plantillas'))
  return data?.length ?? 0
}

const textoDeError = (e: { message: string; code?: string } | null, que: string): string =>
  e?.code === '23505' ? 'Ya hay una plantilla con ese nombre en tu despacho. Elige otro.'
    : e?.code === '42501' ? 'Solo administradores y encargados pueden cambiar las plantillas.' : mensaje(que, e)

export async function crearPlantilla(cuenta: string, fila: Fila): Promise<string> {
  const { data, error } = await tabla('conta_crm_tarea_plantilla').insert({ account_id: cuenta, ...fila }).select('id').single()
  if (error) throw new Error(textoDeError(error, 'No se pudo crear la plantilla'))
  return (data as { id: string }).id
}

export async function guardarPlantilla(cuenta: string, id: string, fila: Fila): Promise<void> {
  const { data, error } = await tabla('conta_crm_tarea_plantilla').update(fila).eq('account_id', cuenta).eq('id', id).select('id')
  if (error) throw new Error(textoDeError(error, 'No se pudo guardar la plantilla'))
  if (!data?.length) throw new Error('Solo administradores y encargados pueden cambiar las plantillas.')
}

/** Archivar no borra: la plantilla deja de salir en «Desde una plantilla» y se puede restaurar. */
export async function archivarPlantilla(cuenta: string, id: string, archivar: boolean): Promise<void> {
  const { data, error } = await tabla('conta_crm_tarea_plantilla').update({ archivado_at: archivar ? new Date().toISOString() : null })
    .eq('account_id', cuenta).eq('id', id).select('id')
  if (error) throw new Error(textoDeError(error, archivar ? 'No se pudo archivar la plantilla' : 'No se pudo restaurar la plantilla'))
  if (!data?.length) throw new Error('Solo administradores y encargados pueden cambiar las plantillas.')
}

// ── T2 · Versiones (supabase/migrations/20261218T2330_crmt2_plantillas_versiones.sql) ──────────────────────────────
// Las tres funciones comprueban la cuenta (42501) y publican/pasan solo administradores y encargados (J8).
const sinPrefijo = (nombre: string, e: unknown): Error => new Error(String((e as Error)?.message ?? e).replace(`${nombre}: `, ''))

export async function estadoVersion(cuenta: string, id: string): Promise<EstadoVersion> {
  try { return await rpc<EstadoVersion>('conta_crm_plantilla_estado', { p_cuenta: cuenta, p_tipo: 'tarea', p_id: id }) }
  catch (e) { throw sinPrefijo('conta_crm_plantilla_estado', e) }
}

export async function publicar(cuenta: string, id: string, cambios: string): Promise<Publicacion> {
  try { return await rpc<Publicacion>('conta_crm_plantilla_publicar', { p_cuenta: cuenta, p_tipo: 'tarea', p_id: id, p_cambios: cambios.trim() || null }) }
  catch (e) { throw sinPrefijo('conta_crm_plantilla_publicar', e) }
}

/** J5: sin confirmar, la vista previa (no cambia nada); confirmando, las pasa. */
export async function pasarALaNueva(cuenta: string, versionId: string, confirmar: boolean): Promise<Paso> {
  try { return await rpc<Paso>('conta_crm_plantilla_pasar', { p_cuenta: cuenta, p_version: versionId, p_confirmar: confirmar }) }
  catch (e) { throw sinPrefijo('conta_crm_plantilla_pasar', e) }
}

// ── CRMP1 · Las respuestas (supabase/migrations/20261226T1830_fpf90x_crmp1_respuestas.sql) ─────────────────────────────
const errorRespuesta = (e: { message: string; code?: string } | null, que: string): string =>
  e?.code === '23505' ? 'Ya hay una respuesta con ese nombre. Elige otro.' : e?.code === '42501' ? 'Solo administradores y encargados pueden cambiar las respuestas.' : mensaje(que, e)

export async function leerRespuestas(cuenta: string): Promise<Respuesta[]> {
  const { data, error } = await tabla('conta_crm_respuesta').select('id, nombre, area, texto, cambiado_at').eq('account_id', cuenta).is('archivado_at', null).order('area').order('nombre')
  if (error) throw new Error(mensaje('No se pudieron leer las respuestas', error))
  return (data ?? []) as unknown as Respuesta[]
}
export async function guardarRespuesta(cuenta: string, b: BorradorRespuesta): Promise<void> {
  const fila = { nombre: b.nombre.trim(), area: b.area.trim() || null, texto: b.texto.trim() }
  const { data, error } = b.id
    ? await tabla('conta_crm_respuesta').update({ ...fila, cambiado_at: new Date().toISOString() }).eq('account_id', cuenta).eq('id', b.id).select('id')
    : await tabla('conta_crm_respuesta').insert({ account_id: cuenta, ...fila }).select('id')
  if (error) throw new Error(errorRespuesta(error, 'No se pudo guardar la respuesta'))
  if (!data?.length) throw new Error('Solo administradores y encargados pueden cambiar las respuestas.')
}
export async function quitarRespuesta(cuenta: string, id: string): Promise<void> {
  const { data, error } = await tabla('conta_crm_respuesta').update({ archivado_at: new Date().toISOString() }).eq('account_id', cuenta).eq('id', id).select('id')
  if (error) throw new Error(errorRespuesta(error, 'No se pudo quitar la respuesta'))
  if (!data?.length) throw new Error('Solo administradores y encargados pueden cambiar las respuestas.')
}
export async function anadirRespuestas(cuenta: string, rs: readonly { nombre: string; area: string; texto: string }[]): Promise<number> {
  const { data, error } = await tabla('conta_crm_respuesta').insert(rs.map((r) => ({ account_id: cuenta, ...r }))).select('id')
  if (error) throw new Error(errorRespuesta(error, 'No se pudieron añadir las respuestas'))
  return data?.length ?? 0
}
