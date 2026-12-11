// src/modules/conta/crm/tareas/api.ts
//
// CRM05 · Lo que las tareas y los comentarios internos piden a la base (20261211T2010). Todo con la RLS de quien
// llama: cada uno ve las tareas que puede ver y los comentarios de lo que ve. Los comentarios son los mismos para una
// tarea, una conversación de la bandeja y una ficha.
import { supabase } from '@/lib/supabase'
import { hayBase, mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import {
  rutaArchivo, type Comentario, type EstadoTarea, type FiltroTareas, type NuevaTarea, type Objeto, type TareaFila, type Vista,
} from '@/modules/conta/crm/tareas/modelo'

export const BUCKET = 'conta-crm'

export const leerTareas = (cuenta: string, vista: Vista, filtro: FiltroTareas = {}, limite = 500) =>
  rpc<TareaFila[]>('conta_crm_tareas', { p_cuenta: cuenta, p_vista: vista, p_filtro: filtro, p_limite: limite })

export const crearTarea = (cuenta: string, datos: NuevaTarea) =>
  rpc<string>('conta_crm_tarea_crear', { p_cuenta: cuenta, p_datos: datos })

export const crearDesdePlantilla = (plantilla: string, datos: Partial<NuevaTarea> = {}) =>
  rpc<string>('conta_crm_tarea_desde_plantilla', { p_plantilla: plantilla, p_datos: datos })

export const ponerPlantillasDeSerie = (cuenta: string, sector: string) =>
  rpc<number>('conta_crm_tarea_plantillas_de_serie', { p_cuenta: cuenta, p_sector: sector })

/** Cambiar campos de una tarea (estado, fecha, responsable…). Los disparadores dejan la línea en su chat. */
export async function cambiarTarea(id: string, cambios: Partial<{
  titulo: string; detalle: string | null; estado: EstadoTarea; prioridad: number; vence_at: string | null; empieza_at: string | null
  responsable_id: string | null; etiquetas: string[]; estimado_min: number | null; pide_aprobacion: boolean
  esperando_motivo: string | null; esperando_hasta: string | null; repetir: unknown; orden: number | null
}>): Promise<void> {
  const { data, error } = await tabla('conta_crm_tarea').update(cambios).eq('id', id).select('id')
  if (error) throw new Error(mensaje('No se pudo cambiar la tarea', error))
  if (!data?.length) throw new Error('No puedes cambiar esta tarea.')
}

export const revisarTarea = (id: string, acepta: boolean, comentario?: string) =>
  rpc<EstadoTarea>('conta_crm_tarea_revisar', { p_tarea: id, p_acepta: acepta, p_comentario: comentario ?? null })

export const cronometro = (tarea: string | null, accion: 'empezar' | 'parar') =>
  rpc<number | null>('conta_crm_tarea_cronometro', { p_tarea: tarea, p_accion: accion })

// ── Comentarios internos (tarea, conversación o ficha) ─────────────────────────────────────────────────────────────

export const leerComentarios = (objeto: Objeto, id: string, antes?: string) =>
  rpc<Comentario[]>('conta_crm_comentarios', { p_objeto: objeto, p_id: id, p_antes: antes ?? null, p_limite: 100 })

export async function comentar(cuenta: string, objeto: Objeto, id: string, texto: string,
                               extra: { menciones?: string[]; equipos?: string[]; respuestaA?: string } = {}): Promise<string> {
  const { data, error } = await tabla('conta_crm_comentario')
    .insert({ account_id: cuenta, objeto, objeto_id: id, texto, menciones: extra.menciones ?? [],
              menciona_equipos: extra.equipos ?? [], respuesta_a: extra.respuestaA ?? null })
    .select('id').single()
  if (error) throw new Error(mensaje('No se pudo enviar el comentario', error))
  return (data as { id: string }).id
}

export async function editarComentario(id: string, texto: string): Promise<void> {
  const { error } = await tabla('conta_crm_comentario').update({ texto }).eq('id', id)
  if (error) throw new Error(mensaje('No se pudo editar el comentario', error))
}

export async function borrarComentario(id: string): Promise<void> {
  const { error } = await tabla('conta_crm_comentario').update({ borrado_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(mensaje('No se pudo borrar el comentario', error))
}

export const reaccionar = (comentario: string, emoji: string) =>
  rpc<Record<string, string[]>>('conta_crm_reaccionar', { p_comentario: comentario, p_emoji: emoji })

export const marcarLeido = (objeto: Objeto, id: string) => rpc<void>('conta_crm_marcar_leido', { p_objeto: objeto, p_id: id })

export const sinLeer = (objeto: Objeto, ids: string[]) =>
  rpc<{ objeto_id: string; sin_leer: number }[]>('conta_crm_sin_leer', { p_objeto: objeto, p_ids: ids })

export const notasDeFicha = (registro: string) =>
  rpc<{ id: string; objeto: Objeto; objeto_id: string; autor_id: string | null; autor: string; texto: string; creado_at: string; archivos: number }[]>(
    'conta_crm_notas_de_ficha', { p_registro: registro, p_limite: 200 })

// ── Archivos (bucket privado conta-crm) ────────────────────────────────────────────────────────────────────────────

/** Sube un archivo y lo apunta en conta_crm_archivo (de la cosa, y del comentario si va en uno). */
export async function subirArchivo(cuenta: string, objeto: Objeto, id: string, archivo: File, comentario?: string): Promise<string> {
  hayBase()
  const ruta = rutaArchivo(cuenta, objeto, id, archivo.name, crypto.randomUUID())
  const { error: e1 } = await supabase!.storage.from(BUCKET).upload(ruta, archivo, { contentType: archivo.type || undefined })
  if (e1) throw new Error(`No se pudo subir «${archivo.name}»: ${e1.message}`)
  const { data, error } = await tabla('conta_crm_archivo')
    .insert({ account_id: cuenta, objeto, objeto_id: id, comentario_id: comentario ?? null, ruta, nombre: archivo.name,
              tipo_mime: archivo.type || null, bytes: archivo.size })
    .select('id').single()
  if (error) throw new Error(mensaje(`No se pudo apuntar «${archivo.name}»`, error))
  return (data as { id: string }).id
}

/** Un enlace de descarga de 10 minutos. */
export async function enlaceArchivo(ruta: string, nombre?: string): Promise<string> {
  hayBase()
  const { data, error } = await supabase!.storage.from(BUCKET).createSignedUrl(ruta, 600, nombre ? { download: nombre } : undefined)
  if (error || !data) throw new Error(`No se pudo abrir el archivo: ${error?.message ?? 'sin enlace'}`)
  return data.signedUrl
}

export async function borrarArchivo(id: string): Promise<void> {
  const { error } = await tabla('conta_crm_archivo').update({ borrado_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(mensaje('No se pudo quitar el archivo', error))
}
