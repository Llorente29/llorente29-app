// src/modules/conta/crm/canal.ts
//
// CW2/CW4/CW5 · Lo que la pantalla pide al canal del CRM (WhatsApp y correo): el Gmail de la persona y los buzones
// compartidos de la cuenta con sus reglas (conectar y desconectar, por conta-crm-correo-gmail), y la bandeja
// (conversaciones, contestar, cambiar estado o responsable) y, CW5, clasificar lo que llega sin ficha y los bloqueados.
// Solo llamadas, sin estado. Todo pasa por la RLS de quien llama.
import { supabase } from '@/lib/supabase'
import { hayBase, rpc, tabla } from '@/modules/conta/services/bd'

export interface Buzon {
  id: string; user_id: string; correo: string | null; estado: 'sin_conectar' | 'conectada' | 'reconectar'
  motivo: string | null; sincro_at: string | null; sincro_error: string | null; conectado_at: string | null
  compartido: boolean | null; desconocidos: Desconocidos | null
}
/** Qué hacer cuando escribe alguien sin ficha (CW4/CW5). */
export type Desconocidos = 'ignorar' | 'clasificar' | 'prospecto'
export interface Regla { id: string; buzon_id: string; direccion: string; responsable_id: string | null; persona: string | null }
const BUZON = 'id, user_id, correo, estado, motivo, sincro_at, sincro_error, conectado_at, compartido, desconocidos'
export interface Conversacion {
  id: string; canal: 'whatsapp' | 'correo'; contacto: string; nombre: string | null; registro_id: string | null
  responsable: string | null; estado: 'sin_contestar' | 'contestada' | 'cerrada'
  ultima_entrada_at: string | null; ultima_salida_at: string | null; avisada_at: string | null
  /** CW5 · Sin ficha: el nombre del cliente que ya existe en el despacho, si lo es. */
  cliente_nombre: string | null
}
export interface Bloqueo { id: string; patron: string; creado_at: string }
export interface FichaCorta { id: string; titulo: string; correo: string | null }
export interface Mensaje {
  id: string; direccion: 'entrada' | 'salida'; texto: string | null; asunto: string | null; estado: string
  error: string | null; momento_at: string
}

export async function miBuzon(cuenta: string): Promise<Buzon | null> {
  hayBase()
  const { data: u } = await supabase!.auth.getUser()
  if (!u.user) return null
  const { data, error } = await tabla('conta_crm_canal_buzon')
    .select(BUZON)
    .eq('account_id', cuenta).eq('user_id', u.user.id).not('compartido', 'is', true).maybeSingle()
  if (error) throw new Error(`No se ha podido leer tu correo: ${error.message}`)
  return (data as Buzon | null) ?? null
}

async function correo(cuerpo: Record<string, unknown>): Promise<{ ok: boolean; texto: string; url?: string }> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke('conta-crm-correo-gmail', { body: cuerpo })
  if (error) throw new Error(`El correo del CRM no contesta: ${error.message}`)
  return data as { ok: boolean; texto: string; url?: string }
}

/** Empieza a conectar: devuelve la página de Google (la pantalla se va a ella) o la frase de por qué no. */
export async function conectarCorreo(cuenta: string): Promise<{ ok: boolean; texto: string; url?: string }> {
  return await correo({ accion: 'conectar', cuenta, origen: window.location.origin })
}

export async function desconectarCorreo(cuenta: string): Promise<{ ok: boolean; texto: string }> {
  return await correo({ accion: 'desconectar', cuenta })
}

/** CW4 · Los buzones compartidos de la cuenta (los ve toda la cuenta; los conecta un administrador del CRM). */
export async function buzonesCompartidos(cuenta: string): Promise<Buzon[]> {
  const { data, error } = await tabla('conta_crm_canal_buzon').select(BUZON)
    .eq('account_id', cuenta).eq('compartido', true).order('conectado_at', { ascending: true, nullsFirst: false })
  if (error) throw new Error(`No se han podido leer los buzones compartidos: ${error.message}`)
  return (data ?? []) as Buzon[]
}

export async function reglas(cuenta: string): Promise<Regla[]> {
  return await rpc<Regla[]>('conta_crm_canal_reglas', { p_cuenta: cuenta })
}

/** Conectar uno compartido nuevo o, con `buzon`, volver a conectar uno que ya existe. */
export async function conectarCompartido(cuenta: string, buzon?: string): Promise<{ ok: boolean; texto: string; url?: string }> {
  return await correo({ accion: 'conectar', cuenta, origen: window.location.origin, compartido: true, ...(buzon ? { buzon } : {}) })
}

export async function desconectarCompartido(cuenta: string, buzon: string): Promise<{ ok: boolean; texto: string }> {
  return await correo({ accion: 'desconectar', cuenta, buzon })
}

export async function ajustarBuzon(buzon: string, desconocidos: Desconocidos): Promise<string> {
  return (await rpc<{ ok: boolean; texto: string }>('conta_crm_canal_buzon_ajustar', { p_buzon: buzon, p_desconocidos: desconocidos })).texto
}

/** «Lo que llegue a `direccion` es de `persona` (su correo de Sumied), y se contesta desde `direccion`». */
export async function guardarRegla(buzon: string, direccion: string, persona: string | null): Promise<string> {
  return (await rpc<{ ok: boolean; texto: string }>('conta_crm_canal_regla_guardar', { p_buzon: buzon, p_direccion: direccion, p_persona: persona })).texto
}

export async function borrarRegla(regla: string): Promise<string> {
  return (await rpc<{ ok: boolean; texto: string }>('conta_crm_canal_regla_borrar', { p_regla: regla })).texto
}

export async function conversaciones(cuenta: string): Promise<Conversacion[]> {
  const { data, error } = await tabla('conta_crm_canal_conversacion')
    .select('id, canal, contacto, nombre, registro_id, responsable, estado, ultima_entrada_at, ultima_salida_at, avisada_at, cliente_nombre')
    .eq('account_id', cuenta).neq('estado', 'cerrada')
    .order('ultima_entrada_at', { ascending: false, nullsFirst: false }).limit(200)
  if (error) throw new Error(`No se ha podido leer la bandeja: ${error.message}`)
  return (data ?? []) as Conversacion[]
}

export async function mensajes(conversacion: string): Promise<Mensaje[]> {
  const { data, error } = await tabla('conta_crm_canal_mensaje')
    .select('id, direccion, texto, asunto, estado, error, momento_at')
    .eq('conversacion_id', conversacion).order('momento_at', { ascending: false }).limit(30)
  if (error) throw new Error(`No se han podido leer los mensajes: ${error.message}`)
  return ((data ?? []) as Mensaje[]).reverse()
}

export async function contestar(c: Conversacion, texto: string): Promise<string> {
  if (!c.registro_id) throw new Error('Esta conversación aún no tiene ficha: no se puede contestar desde el CRM.')
  return await rpc<string>('conta_crm_mandar_mensaje', { p_registro: c.registro_id, p_canal: c.canal, p_plantilla: null, p_texto: texto })
}

export async function cambiarConversacion(id: string, cambios: { responsable?: string; estado?: Conversacion['estado'] }): Promise<string> {
  const r = await rpc<{ ok: boolean; texto: string }>('conta_crm_conversacion_cambiar', {
    p_conversacion: id, p_responsable: cambios.responsable ?? null, p_estado: cambios.estado ?? null,
  })
  return r.texto
}

/** CW5 · Qué es una conversación sin ficha: crear prospecto, es de una ficha, o ignorar al remitente o a su dominio. */
export async function clasificar(conversacion: string, accion: 'prospecto' | 'ficha' | 'ignorar' | 'ignorar_dominio', registro?: string): Promise<string> {
  return (await rpc<{ ok: boolean; texto: string }>('conta_crm_canal_clasificar', {
    p_conversacion: conversacion, p_accion: accion, p_registro: registro ?? null,
  })).texto
}

/** CW5 · Fichas vivas por nombre o correo, para «es de esta ficha». */
export async function buscarFichas(cuenta: string, texto: string): Promise<FichaCorta[]> {
  const t = texto.trim().replace(/[%,()]/g, ' ')
  if (t.length < 2) return []
  const { data, error } = await tabla('conta_crm_registro').select('id, titulo, correo')
    .eq('account_id', cuenta).is('archivado_at', null).or(`titulo.ilike.%${t}%,correo.ilike.%${t}%`)
    .order('ultima_actividad_at', { ascending: false }).limit(8)
  if (error) throw new Error(`No se han podido buscar fichas: ${error.message}`)
  return (data ?? []) as FichaCorta[]
}

/** CW5 · Los remitentes y dominios que el despacho ha dejado fuera. */
export async function bloqueos(cuenta: string): Promise<Bloqueo[]> {
  const { data, error } = await tabla('conta_crm_canal_correo_bloqueo').select('id, patron, creado_at')
    .eq('account_id', cuenta).order('creado_at', { ascending: false })
  if (error) throw new Error(`No se han podido leer los bloqueados: ${error.message}`)
  return (data ?? []) as Bloqueo[]
}

export async function borrarBloqueo(id: string): Promise<string> {
  return (await rpc<{ ok: boolean; texto: string }>('conta_crm_canal_bloqueo_borrar', { p_bloqueo: id })).texto
}
