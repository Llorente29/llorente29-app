// src/modules/conta/crm/chat/api.ts
//
// CRM20 · Lo que el chat interno pide a la base (20261214T1415 y 1416). Los chats se escriben solo con sus funciones;
// los mensajes, leídos y archivos son los comunes de CRM05 (conta_crm_comentario con objeto 'chat'), así que se
// reutilizan las funciones de tareas/api.ts y aquí solo va lo propio.
// Regla 40: conta_crm_chat_*, conta_crm_comentario (account_id, objeto, objeto_id, texto, menciones, respuesta_a,
// datos) y conta_crm_tarea_crear se comprobaron contra las migraciones de esta rama y contra producción (14/12).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { ChatFila, Enlace, Guardado, HiloResumen, Programado, Votos } from '@/modules/conta/crm/chat/modelo'
import type { Comentario } from '@/modules/conta/crm/tareas/modelo'

export interface Espacio {
  gente: string[]
  tareas: { id: string; titulo: string; responsable_id: string | null; vence_at: string | null; estado: string; prioridad: number }[]
  archivos: { id: string; nombre: string; ruta: string; tipo_mime: string | null; bytes: number | null; subido_por: string | null; creado_at: string }[]
}

export interface Encontrado { chat_id: string; chat: string; comentario_id: string; autor_id: string | null; texto: string; creado_at: string }

export const prepararChats = (cuenta: string) => rpc<number>('conta_crm_chat_preparar', { p_cuenta: cuenta })
export const leerChats = (cuenta: string) => rpc<ChatFila[]>('conta_crm_chats', { p_cuenta: cuenta })
export const abrirDirecto = (cuenta: string, user: string) => rpc<string>('conta_crm_chat_directo', { p_cuenta: cuenta, p_user: user })
export const crearGrupo = (cuenta: string, datos: { nombre: string; descripcion?: string; gente: string[]; registro_id?: string | null; tarea_id?: string | null }) =>
  rpc<string>('conta_crm_chat_crear', { p_cuenta: cuenta, p_datos: datos })
export const cambiarChat = (chat: string, datos: { nombre?: string; descripcion?: string | null; anadir?: string[]; quitar?: string[]; archivar?: boolean }) =>
  rpc<string>('conta_crm_chat_cambiar', { p_chat: chat, p_datos: datos })
export const salirDelChat = (chat: string) => rpc<string>('conta_crm_chat_salir', { p_chat: chat })
export const preferencia = (chat: string, p: { fijado?: boolean; silenciado?: boolean }) =>
  rpc<{ fijado: boolean; silenciado: boolean }>('conta_crm_chat_pref', { p_chat: chat, p_fijado: p.fijado ?? null, p_silenciado: p.silenciado ?? null })
export const leerEspacio = (chat: string) => rpc<Espacio>('conta_crm_chat_espacio', { p_chat: chat })
export const buscarEnChats = (cuenta: string, texto: string) => rpc<Encontrado[]>('conta_crm_chat_buscar', { p_cuenta: cuenta, p_texto: texto })

/** Escribir en un chat: el texto, a quién menciona, a qué responde y las fichas o tareas que enlaza. */
export async function escribir(cuenta: string, chat: string, texto: string,
                               extra: { menciones?: string[]; respuestaA?: string | null; enlaces?: Enlace[]; datos?: Record<string, unknown> } = {}): Promise<string> {
  const { data, error } = await tabla('conta_crm_comentario')
    .insert({ account_id: cuenta, objeto: 'chat', objeto_id: chat, texto, menciones: extra.menciones ?? [],
              respuesta_a: extra.respuestaA ?? null, datos: { ...(extra.datos ?? {}), ...(extra.enlaces?.length ? { enlaces: extra.enlaces } : {}) } })
    .select('id').single()
  if (error) throw new Error(mensaje('No se pudo enviar el mensaje', error))
  return (data as { id: string }).id
}

// ── CRM21 · Fase 2 (20261214T1605 y 1606). Regla 40: los nombres de abajo se comprobaron contra las migraciones de esta
// rama (conta_crm_chat_guardar, _guardado_quitar, _guardado_hecho, _guardados, _programar, _programado_cambiar,
// _programado_cancelar, _programado_enviar_ya, _programados, _hilos, _hilo, _votar, _encuesta_cerrar, _encuestas).

export const guardar = (comentario: string, recordarAt: Date | null, nota?: string | null) =>
  rpc<string>('conta_crm_chat_guardar', { p_comentario: comentario, p_recordar_at: recordarAt?.toISOString() ?? null, p_nota: nota ?? null })
export const quitarGuardado = (comentario: string) => rpc<string>('conta_crm_chat_guardado_quitar', { p_comentario: comentario })
export const guardadoHecho = (comentario: string, hecho: boolean) => rpc<string>('conta_crm_chat_guardado_hecho', { p_comentario: comentario, p_hecho: hecho })
export const leerGuardados = (cuenta: string) => rpc<Guardado[]>('conta_crm_chat_guardados', { p_cuenta: cuenta })

export const programar = (chat: string, texto: string, enviarAt: Date,
                          extra: { menciones?: string[]; respuesta_a?: string | null; datos?: Record<string, unknown> } = {}) =>
  rpc<string>('conta_crm_chat_programar', { p_chat: chat, p_texto: texto, p_enviar_at: enviarAt.toISOString(), p_extra: extra })
export const cambiarProgramado = (id: string, cambios: { texto?: string; enviarAt?: Date }) =>
  rpc<string>('conta_crm_chat_programado_cambiar', { p_id: id, p_texto: cambios.texto ?? null, p_enviar_at: cambios.enviarAt?.toISOString() ?? null })
export const cancelarProgramado = (id: string, cancelar = true) => rpc<string>('conta_crm_chat_programado_cancelar', { p_id: id, p_cancelar: cancelar })
export const enviarYa = (id: string) => rpc<string>('conta_crm_chat_programado_enviar_ya', { p_id: id })
export const leerProgramados = (cuenta: string, chat?: string | null) =>
  rpc<Programado[]>('conta_crm_chat_programados', { p_cuenta: cuenta, p_chat: chat ?? null })

export const leerHilos = (chat: string) => rpc<HiloResumen[]>('conta_crm_chat_hilos', { p_chat: chat })
export const leerHilo = (raiz: string) => rpc<Comentario[]>('conta_crm_chat_hilo', { p_raiz: raiz })

export const votar = (comentario: string, opciones: number[]) => rpc<string>('conta_crm_chat_votar', { p_comentario: comentario, p_opciones: opciones })
export const cerrarEncuesta = (comentario: string, cerrar: boolean) => rpc<string>('conta_crm_chat_encuesta_cerrar', { p_comentario: comentario, p_cerrar: cerrar })
export const leerEncuestas = (chat: string) => rpc<Votos[]>('conta_crm_chat_encuestas', { p_chat: chat })
