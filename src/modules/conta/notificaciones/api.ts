// src/modules/conta/notificaciones/api.ts
//
// NOT1 · Lo que el buzón pide a la base (20261224T2030_4ujgub_not1_buzon y 20261224T2040_4ujgub_msn1_msnotifica). Cada acción devuelve lo que
// ha hecho, en palabras, y la pantalla lo enseña (regla 8). Los documentos van al bucket privado conta-crm.
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { subirArchivo } from '@/modules/conta/crm/tareas/api'
import { MAX_DOCUMENTO, type Buzon } from './modelo'

/** Hace algo y enseña lo que ha hecho, o por qué no. Dice si ha ido bien. */
export type Hacer = (f: () => Promise<string>) => Promise<boolean>

export interface Documento { id: string; nombre: string; ruta: string; bytes: number | null; creado_at: string }
export interface AjusteBuzon { plazo_aviso_dias: number[]; correo_un_dia: boolean; responsable_id: string | null }
export interface MsNotifica { puede: boolean; encendida_desde: string | null; recibidas: number; ultima_at: string | null }
export interface DatosNueva {
  party_id: string; organismo: string; via: string; tipo: string; asunto: string; referencia: string; puesta_el: string
  responsable_id: string; abierta_el?: string; plazo_hasta?: string
}

export const leerBuzon = (cuenta: string, todo: boolean) => rpc<Buzon>('conta_cyn_buzon', { p_cuenta: cuenta, p_todo: todo })
export const apuntar = (cuenta: string, datos: DatosNueva) => rpc<{ id: string; texto: string }>('conta_cyn_apuntar', { p_cuenta: cuenta, p_datos: datos })
export const plazoDesde = (cuenta: string, tipo: string, desde: string) =>
  rpc<{ dias: number; habiles: boolean; hasta: string | null }>('conta_cyn_plazo_desde', { p_cuenta: cuenta, p_tipo: tipo, p_desde: desde })
/** Hasta cuándo, contando las palabras de la carta desde el día en que se abrió: lo que hay que hacer y, aparte, lo que hay para recurrir. */
export const plazoDeLaCarta = (texto: string, desde: string) => rpc<{ que: 'obligacion' | 'recurso'; hasta?: string; recurso?: string } | null>('conta_cyn_plazo_carta', { p_texto: texto, p_desde: desde })
export const ponerPlazo = (id: string, hasta: string | null, origen: 'leido' | 'tabla' | 'persona', abierta: string | null) =>
  rpc<string>('conta_cyn_poner_plazo', { p_notificacion: id, p_plazo_hasta: hasta, p_plazo_origen: origen, p_abierta_el: abierta })
export const asignar = (id: string, v: { party?: string; responsable?: string }) =>
  rpc<string>('conta_cyn_asignar', { p_notificacion: id, p_party: v.party ?? null, p_responsable: v.responsable ?? null })
export const archivar = (id: string, si: boolean) => rpc<string>('conta_cyn_archivar', { p_notificacion: id, p_archivar: si })
export const contestar = (id: string) => rpc<string>('conta_cyn_contestar', { p_notificacion: id })

export async function leerDocumentos(id: string): Promise<Documento[]> {
  const { data, error } = await tabla('conta_crm_archivo').select('id, nombre, ruta, bytes, creado_at')
    .eq('objeto', 'notificacion').eq('objeto_id', id).is('borrado_at', null).order('creado_at')
  if (error) throw new Error(mensaje('No se han podido leer los documentos', error))
  return (data ?? []) as unknown as Documento[]
}

/** Sube los documentos y dice cuántos. Uno demasiado grande no deja a medias a los demás: se dice antes de subir ninguno. */
export async function colgar(cuenta: string, id: string, archivos: readonly File[]): Promise<string> {
  const grande = archivos.find((a) => a.size > MAX_DOCUMENTO)
  if (grande) throw new Error(`«${grande.name}» pasa de 25 MB: no se ha subido ningún documento.`)
  for (const a of archivos) await subirArchivo(cuenta, 'notificacion', id, a)
  return archivos.length === 1 ? `Guardado «${archivos[0].name}».` : `Guardados ${archivos.length} documentos.`
}

export async function leerAjuste(cuenta: string): Promise<AjusteBuzon> {
  const { data, error } = await tabla('conta_cyn_ajuste').select('plazo_aviso_dias, correo_un_dia, responsable_id').eq('account_id', cuenta).maybeSingle()
  if (error) throw new Error(mensaje('No se han podido leer los ajustes', error))
  return (data as unknown as AjusteBuzon | null) ?? { plazo_aviso_dias: [5, 2, 1], correo_un_dia: true, responsable_id: null }
}
export async function guardarAjuste(cuenta: string, a: AjusteBuzon): Promise<void> {
  const { error } = await tabla('conta_cyn_ajuste').upsert({ account_id: cuenta, ...a, updated_at: new Date().toISOString() })
  if (error) throw new Error(mensaje('No se ha podido guardar', error))
}

/** COR1 · La recogida del correo de contacto@: si está, cómo fue la última pasada y qué no se ha podido leer. */
export interface RecogidaCorreo {
  puede: boolean; conectado: boolean; activa: boolean; pasada_at: string | null; fallo: string | null; traidas: number; mirados: number
  sin_leer: { asunto: string | null; enviado_at: string | null }[]
}
export const leerRecogida = (cuenta: string) => rpc<RecogidaCorreo>('conta_cyn_correo_estado', { p_cuenta: cuenta })
export const encenderRecogida = (cuenta: string, activa: boolean) => rpc<boolean>('conta_cyn_correo_encender', { p_cuenta: cuenta, p_activa: activa })

export const leerMsNotifica = (cuenta: string) => rpc<MsNotifica>('conta_msnotifica_estado', { p_cuenta: cuenta })
export const crearDireccion = (cuenta: string) => rpc<string>('conta_msnotifica_direccion_crear', { p_cuenta: cuenta })
export const apagarMsNotifica = (cuenta: string) => rpc<boolean>('conta_msnotifica_apagar', { p_cuenta: cuenta })
