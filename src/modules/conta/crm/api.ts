// src/modules/conta/crm/api.ts
//
// CRM03 · Lo que el cliente pide a la base del CRM (20261210T1830, T1832 y T1955). Solo llamadas, sin estado: los
// hooks de React Query están en useCrm.ts. Todo pasa por la RLS de quien llama (sus permisos de CRM), y las
// funciones que escriben dejan su rastro en el historial con el origen que se les pasa.
import { rpc, tabla } from '@/modules/conta/services/bd'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import { conMotivoSiSuspendido } from '@/modules/conta/crm/suspension/pedirMotivo'
import type { Actividad, Ficha, Paso, Regla } from '@/modules/conta/crm/modelo'

export interface Objeto { id: string; clave: string; nombre: string; nombre_plural: string; plantilla: string | null }
export interface Embudo { id: string; objeto_id: string; clave: string; nombre: string }
export interface Atributo { id: string; objeto_id: string; clave: string; nombre: string; tipo: string; opciones: Record<string, unknown> }
export interface Plantilla { clave: string; nombre: string; descripcion: string | null }
export interface Ejecucion {
  id: string; regla_id: string; registro_id: string; estado: 'pendiente' | 'esperando' | 'hecha' | 'revisar' | 'cancelada'
  paso: number; despertar_at: string; intentos: number; error: string | null
  rastro: { paso: number; tipo: string; ok: boolean; nota: string; at: string }[]; creado_at: string
}
export interface Ajuste { account_id: string; pausadas: boolean; mensajes_encendido: boolean; tope_mensajes_hora: number }
export interface Prueba {
  ficha: { id: string; titulo: string; paso: string | null }
  cumple: boolean
  condiciones: { campo: string; op: string; valor?: unknown; tiene: unknown; cumple: boolean }[]
  acciones: { tipo: string; haria: string }[]
}

async function filas<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T[]> {
  const { data, error } = await q
  if (error) throw new Error(`${que}: ${error.message}`)
  return (data ?? []) as T[]
}

export const leerPlantillas = () =>
  filas<Plantilla>(tabla('conta_crm_plantilla').select('clave, nombre, descripcion').order('orden'), 'Las plantillas')

// CRM26 · «cliente» es el tipo de ficha de los campos propios del cliente (sin embudo): no es de los del motor ni de los informes.
export const leerObjetos = (cuenta: string) =>
  filas<Objeto>(tabla('conta_crm_objeto').select('id, clave, nombre, nombre_plural, plantilla')
    .eq('account_id', cuenta).is('archivado_at', null).neq('clave', 'cliente').order('orden'), 'Los tipos de ficha')

export const leerEmbudos = (cuenta: string, objeto: string) =>
  filas<Embudo>(tabla('conta_crm_embudo').select('id, objeto_id, clave, nombre')
    .eq('account_id', cuenta).eq('objeto_id', objeto).is('archivado_at', null).order('orden'), 'Los embudos')

export const leerPasos = (cuenta: string, embudo: string) =>
  filas<Paso>(tabla('conta_crm_paso').select('id, embudo_id, clave, nombre, orden, color, dias_max, cierre')
    .eq('account_id', cuenta).eq('embudo_id', embudo).is('archivado_at', null).order('orden'), 'Los pasos')

export const leerAtributos = (cuenta: string, objeto: string) =>
  filas<Atributo>(tabla('conta_crm_atributo').select('id, objeto_id, clave, nombre, tipo, opciones')
    .eq('account_id', cuenta).eq('objeto_id', objeto).is('archivado_at', null).order('orden'), 'Los campos')

/** Las tarjetas vivas de un embudo (el índice conta_crm_registro_embudo_idx: 20 ms con 5.000 en la base). */
export const leerFichasDelEmbudo = (cuenta: string, embudo: string) =>
  // Por páginas: 4 embudos pasan de 1.000 fichas (el mayor, 3.074) y la base corta en 1.000 sin avisar.
  leerTodas<Ficha>((a, z) => tabla('conta_crm_registro')
    .select('id, objeto_id, embudo_id, paso_id, titulo, responsable_id, telefono, correo, importe, datos, paso_desde, ultima_actividad_at')
    .eq('account_id', cuenta).eq('embudo_id', embudo).is('archivado_at', null)
    .order('paso_desde', { ascending: false }).order('id').range(a, z), 'Las fichas')

export const leerHistorial = (registro: string) =>
  filas<Actividad>(tabla('conta_crm_actividad').select('id, registro_id, tipo, datos, origen, autor_id, regla_id, at')
    .eq('registro_id', registro).order('at', { ascending: false }).limit(200), 'El historial')

export const leerEjecuciones = (registro: string) =>
  filas<Ejecucion>(tabla('conta_crm_ejecucion').select('id, regla_id, registro_id, estado, paso, despertar_at, intentos, error, rastro, creado_at')
    .eq('registro_id', registro).order('creado_at', { ascending: false }).limit(50), 'Las automatizaciones de la ficha')

export const leerReglas = (cuenta: string, objeto: string) =>
  filas<Regla>(tabla('conta_crm_regla').select('id, objeto_id, nombre, activa, disparador, condiciones, acciones')
    .eq('account_id', cuenta).eq('objeto_id', objeto).is('archivado_at', null).order('creado_at'), 'Las automatizaciones')

export async function leerAjuste(cuenta: string): Promise<Ajuste | null> {
  const l = await filas<Ajuste>(tabla('conta_crm_ajuste').select('account_id, pausadas, mensajes_encendido, tope_mensajes_hora')
    .eq('account_id', cuenta), 'Los ajustes de Nexo')
  return l[0] ?? null
}

export const aplicarPlantilla = (cuenta: string, plantilla: string) =>
  rpc<{ plantilla: string; objetos: { objeto: string; id: string }[] }>('conta_crm_aplicar_plantilla', { p_cuenta: cuenta, p_plantilla: plantilla })

export const crearFicha = (cuenta: string, objeto: string, ficha: { titulo: string; telefono?: string; correo?: string; importe?: number }) =>
  rpc<string>('conta_crm_crear_registro', { p_cuenta: cuenta, p_objeto: objeto, p_ficha: ficha, p_origen: 'pantalla' })

/** SUS2: si la ficha es de un cliente suspendido y su empresa lo pide, avisa y pide el motivo antes (no bloquea). */
export const moverFicha = (cuenta: string, registro: string, paso: string, nombrePaso?: string) =>
  conMotivoSiSuspendido({ cuenta, que: 'etapa', registro, detalle: nombrePaso ? `a «${nombrePaso}»` : null },
    () => rpc<void>('conta_crm_mover', { p_registro: registro, p_paso: paso, p_origen: 'pantalla' }))

export const apuntarNota = (cuenta: string, registro: string, texto: string) =>
  rpc<string>('conta_crm_registrar_actividad', { p_cuenta: cuenta, p_registro: registro, p_tipo: 'nota', p_datos: { texto }, p_origen: 'pantalla' })

export const archivarFicha = (registro: string) => rpc<void>('conta_crm_archivar', { p_registro: registro, p_origen: 'pantalla' })

export const probarRegla = (registro: string, regla: { id: string } | Pick<Regla, 'disparador' | 'condiciones' | 'acciones'>) =>
  rpc<Prueba>('conta_crm_probar_regla', { p_registro: registro, p_regla: regla })

export const reintentar = (ejecucion: string) => rpc<void>('conta_crm_reintentar', { p_ejecucion: ejecucion })

export async function guardarRegla(cuenta: string, r: Pick<Regla, 'objeto_id' | 'nombre' | 'disparador' | 'condiciones' | 'acciones'>): Promise<void> {
  const { error } = await tabla('conta_crm_regla').insert({ account_id: cuenta, ...r } as never)
  if (error) throw new Error(`No se ha guardado la automatización: ${error.message}`)
}

export async function encenderRegla(id: string, activa: boolean): Promise<void> {
  const { error } = await tabla('conta_crm_regla').update({ activa } as never).eq('id', id)
  if (error) throw new Error(`No se ha cambiado la automatización: ${error.message}`)
}

export async function pausarTodas(cuenta: string, pausadas: boolean): Promise<void> {
  const { error } = await tabla('conta_crm_ajuste').upsert({ account_id: cuenta, pausadas } as never, { onConflict: 'account_id' })
  if (error) throw new Error(`No se ha cambiado la pausa: ${error.message}`)
}

/** EMB8 · Los mensajes automáticos al cliente, de toda la cuenta: apagados de serie. */
export async function encenderMensajes(cuenta: string, mensajes_encendido: boolean): Promise<void> {
  const { error } = await tabla('conta_crm_ajuste').upsert({ account_id: cuenta, mensajes_encendido } as never, { onConflict: 'account_id' })
  if (error) throw new Error(`No se han cambiado los mensajes automáticos: ${error.message}`)
}
