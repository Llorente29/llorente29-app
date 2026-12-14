// src/modules/conta/crm/chat/api.ts
//
// CRM20 · Lo que el chat interno pide a la base (20261214T1415 y 1416). Los chats se escriben solo con sus funciones;
// los mensajes, leídos y archivos son los comunes de CRM05 (conta_crm_comentario con objeto 'chat'), así que se
// reutilizan las funciones de tareas/api.ts y aquí solo va lo propio.
// Regla 40: conta_crm_chat_*, conta_crm_comentario (account_id, objeto, objeto_id, texto, menciones, respuesta_a,
// datos) y conta_crm_tarea_crear se comprobaron contra las migraciones de esta rama y contra producción (14/12).
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { ChatFila, Enlace } from '@/modules/conta/crm/chat/modelo'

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
                               extra: { menciones?: string[]; respuestaA?: string | null; enlaces?: Enlace[] } = {}): Promise<string> {
  const { data, error } = await tabla('conta_crm_comentario')
    .insert({ account_id: cuenta, objeto: 'chat', objeto_id: chat, texto, menciones: extra.menciones ?? [],
              respuesta_a: extra.respuestaA ?? null, datos: extra.enlaces?.length ? { enlaces: extra.enlaces } : {} })
    .select('id').single()
  if (error) throw new Error(mensaje('No se pudo enviar el mensaje', error))
  return (data as { id: string }).id
}
