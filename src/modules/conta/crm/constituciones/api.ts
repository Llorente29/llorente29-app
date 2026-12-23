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

/**
 * «Deshacer» un cambio de paso: vuelve al de antes con los días que llevaba allí (al mover, la base pone el contador a cero).
 * Sin pedir otra vez el motivo de un cliente suspendido: ya se escribió al moverla.
 */
export async function devolverAlPaso(id: string, paso: string, desde: string): Promise<void> {
  await rpc<void>('conta_crm_mover', { p_registro: id, p_paso: paso, p_origen: 'pantalla' })
  const l = await filas<{ id: string }>(tabla('conta_crm_registro').update({ paso_desde: desde } as never).eq('id', id).select('id'), 'Vuelve a su paso, pero los días empiezan a contar hoy')
  if (!l.length) throw new Error('Vuelve a su paso, pero los días empiezan a contar hoy.')
}

/** Quién lleva una tarjeta de cualquier embudo (en las de Cobros es lo único que se cambia a mano). */
export async function ponerResponsable(id: string, quien: string | null): Promise<void> {
  const l = await filas<{ id: string }>(tabla('conta_crm_registro').update({ responsable_id: quien } as never).eq('id', id).select('id'), 'No se ha cambiado quién la lleva')
  if (!l.length) throw new Error('No puedes cambiar quién la lleva.')
}

/** En qué embudo está una tarjeta (para abrirla desde un aviso): su clave y, si es de Cobros, su empresa. Null si no la ves. */
export async function dondeEsta(cuenta: string, id: string): Promise<{ embudo: string | null; embudoId?: string; empresa: string | null } | null> {
  const r = await filas<{ embudo_id: string | null; datos: { company_id?: string } | null }>(
    tabla('conta_crm_registro').select('embudo_id, datos').eq('account_id', cuenta).eq('id', id).limit(1), 'La tarjeta')
  if (!r[0]) return null
  if (!r[0].embudo_id) return { embudo: null, empresa: null }
  const e = await filas<{ clave: string }>(tabla('conta_crm_embudo').select('clave').eq('account_id', cuenta).eq('id', r[0].embudo_id).limit(1), 'Su embudo')
  return { embudo: e[0]?.clave ?? null, embudoId: r[0].embudo_id, empresa: r[0].datos?.company_id ?? null }
}
