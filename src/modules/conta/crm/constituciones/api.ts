// src/modules/conta/crm/constituciones/api.ts
//
// CIR1 · Lo que lee y escribe el tablero de constituciones. Todo con el núcleo del CRM que ya está en la base (RLS de quien
// llama): crear el embudo (solo un administrador), abrir, mover y guardar. No hace falta base nueva.
import { rpc, tabla } from '@/modules/conta/services/bd'
import type { Paso } from '@/modules/conta/crm/modelo'
import { EMBUDO, EMBUDO_ANTERIOR, NOMBRE_EMBUDO, OBJETO, PASOS_BASE, type Constitucion, type DatosConstitucion } from './modelo'

async function filas<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T[]> {
  const { data, error } = await q
  if (error) throw new Error(`${que}: ${error.message}`)
  return (data ?? []) as T[]
}

const CAMPOS = 'id, titulo, paso_id, paso_desde, creado_at, actualizado_at, responsable_id, party_id, telefono, correo, datos'

export interface EmbudoLeido { id: string; pasos: Paso[] }

/** El embudo de CIRCE y el anterior de la cuenta, con sus pasos (null el que no exista). */
export async function leerEmbudos(cuenta: string): Promise<{ circe: EmbudoLeido | null; anterior: EmbudoLeido | null }> {
  const obj = await filas<{ id: string }>(tabla('conta_crm_objeto').select('id').eq('account_id', cuenta).eq('clave', OBJETO).limit(1), 'Los trámites')
  if (!obj[0]) return { circe: null, anterior: null }
  const emb = await filas<{ id: string; clave: string }>(tabla('conta_crm_embudo').select('id, clave').eq('account_id', cuenta).eq('objeto_id', obj[0].id)
    .in('clave', [EMBUDO, EMBUDO_ANTERIOR]).is('archivado_at', null), 'El embudo de constituciones')
  if (!emb.length) return { circe: null, anterior: null }
  const pasos = await filas<Paso>(tabla('conta_crm_paso').select('id, embudo_id, clave, nombre, orden, color, dias_max, cierre')
    .eq('account_id', cuenta).in('embudo_id', emb.map((e) => e.id)).is('archivado_at', null).order('orden'), 'Los pasos')
  const de = (clave: string) => {
    const e = emb.find((x) => x.clave === clave)
    return e ? { id: e.id, pasos: pasos.filter((s) => s.embudo_id === e.id) } : null
  }
  return { circe: de(EMBUDO), anterior: de(EMBUDO_ANTERIOR) }
}

export const leerConstituciones = (cuenta: string, embudo: string) =>
  filas<Constitucion>(tabla('conta_crm_registro').select(CAMPOS).eq('account_id', cuenta).eq('embudo_id', embudo)
    .is('archivado_at', null).order('creado_at').limit(1000), 'Las constituciones')

/** Crea el embudo en la cuenta. Se puede repetir: lo que ya existe no se pisa. */
export async function crearTablero(cuenta: string): Promise<void> {
  await rpc<string>('conta_crm_crear_objeto', { p_cuenta: cuenta, p_clave: OBJETO, p_nombre: 'Trámite', p_nombre_plural: 'Trámites', p_modulo: null, p_atributos: [], p_icono: 'briefcase' })
  await rpc<string>('conta_crm_crear_embudo', { p_cuenta: cuenta, p_objeto: OBJETO, p_clave: EMBUDO, p_nombre: NOMBRE_EMBUDO, p_pasos: PASOS_BASE })
}

export interface Nueva { titulo: string; telefono: string | null; correo: string | null; responsable_id: string | null; datos: DatosConstitucion }

export const abrir = (cuenta: string, n: Nueva) =>
  rpc<string>('conta_crm_crear_registro', { p_cuenta: cuenta, p_objeto: OBJETO, p_ficha: { ...n, embudo: EMBUDO }, p_origen: 'pantalla' })

/** Guarda sobre lo que se leyó: si otra persona la ha cambiado entretanto, no se pisa y se dice. */
export async function guardar(c: Pick<Constitucion, 'id' | 'actualizado_at'>, cambios: Partial<Pick<Constitucion, 'datos' | 'responsable_id' | 'party_id'>>): Promise<void> {
  const l = await filas<{ id: string }>(tabla('conta_crm_registro').update(cambios as never).eq('id', c.id).eq('actualizado_at', c.actualizado_at).select('id'), 'No se ha guardado')
  if (!l.length) throw new Error('No se ha guardado: otra persona acaba de cambiarla, o no tienes permiso. Ya ves la versión de ahora; repite el cambio.')
}
