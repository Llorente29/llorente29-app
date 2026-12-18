// src/modules/conta/crm/plantillas/api.ts
//
// T1 · Lo que la pantalla de plantillas pide a la base. SIN base nueva: lee y escribe `conta_crm_tarea_plantilla` con la RLS de
// quien llama (la leen todos los del despacho; la cambian administradores y encargados: crm05, `_cambiar`). Todo con
// `account_id` (regla 9). Para saber cuánto se usa cada una cuenta las tareas con su `plantilla_id` (columna de crm05).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { esDeCobranza, type EstadoVersion, type Paso, type PlantillaConUso, type PlantillaTarea, type Publicacion } from '@/modules/conta/crm/plantillas/modelo'

const COLUMNAS = 'id, nombre, sector, titulo, detalle, prioridad, dias_vence, estimado_min, pide_aprobacion, etiquetas, listas, subtareas, creado_at, archivado_at, version_actual'

type Fila = Omit<PlantillaTarea, 'id' | 'sector' | 'creado_at' | 'archivado_at'>

/** Todas las plantillas de la cuenta (también las archivadas, aparte), con su uso. */
export async function leerBiblioteca(cuenta: string): Promise<PlantillaConUso[]> {
  const { data, error } = await tabla('conta_crm_tarea_plantilla').select(COLUMNAS).eq('account_id', cuenta).order('nombre')
  if (error) throw new Error(mensaje('No se pudieron leer las plantillas', error))
  const ps = (data ?? []) as unknown as (PlantillaTarea & { version_actual: number | null })[]
  // La cobranza guarda su plantilla en su ajuste (CBV1); si no tiene, vale la que se llama «Cobranza fin de mes».
  const aj = await tabla('conta_crm_cobranza_ajuste').select('plantilla_id').eq('account_id', cuenta).maybeSingle()
  const ajuste = aj.error ? null : ((aj.data as { plantilla_id: string | null } | null)?.plantilla_id ?? null)
  const usos = await Promise.all(ps.map(async (p) => {
    const [n, ult, curso] = await Promise.all([
      tabla('conta_crm_tarea').select('id', { count: 'exact', head: true }).eq('account_id', cuenta).eq('plantilla_id', p.id),
      tabla('conta_crm_tarea').select('creado_at').eq('account_id', cuenta).eq('plantilla_id', p.id).order('creado_at', { ascending: false }).limit(1),
      // En curso: ni hecha (hecha_at) ni cancelada (archivado_at), como las cuadra conta_crm_tarea_b_estado (crm05).
      tabla('conta_crm_tarea').select('id', { count: 'exact', head: true }).eq('account_id', cuenta).eq('plantilla_id', p.id).is('hecha_at', null).is('archivado_at', null),
    ])
    if (n.error) throw new Error(mensaje('No se pudo contar el uso de las plantillas', n.error))
    if (curso.error) throw new Error(mensaje('No se pudo contar lo que está en curso', curso.error))
    return { uso: n.count ?? 0, enCurso: curso.count ?? 0, ultimoUso: ((ult.data ?? []) as unknown as { creado_at: string }[])[0]?.creado_at ?? null }
  }))
  return ps.map((p, i) => ({ ...p, ...usos[i], laUsaCobranza: esDeCobranza(p, ajuste) }))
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
