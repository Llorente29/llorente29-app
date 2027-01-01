// src/modules/conta/crm/canal.ts
//
// CW2/CW4/CW5 · Lo que la pantalla pide al canal del CRM (WhatsApp y correo): el Gmail de la persona y los buzones
// compartidos de la cuenta con sus reglas (conectar y desconectar, por conta-crm-correo-gmail), y la bandeja
// (conversaciones, contestar, cambiar estado o responsable) y, CW5, clasificar lo que llega sin ficha y los bloqueados.
// Solo llamadas, sin estado. Todo pasa por la RLS de quien llama.
import { supabase } from '@/lib/supabase'
import { hayBase, rpc, tabla } from '@/modules/conta/services/bd'
import type { Leidos } from '@/modules/conta/crm/leidoModelo'
import type { Firma } from '@/modules/conta/crm/firmaModelo'
import { signosSueltos } from '@/modules/conta/crm/buscar/modelo'
import { limpia, type CanalConversacion } from '@/modules/conta/crm/web/canales'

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
  id: string; canal: CanalConversacion; contacto: string; nombre: string | null; registro_id: string | null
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
  /** CW6 · Por qué buzón entró o salió (null: WhatsApp o escrito a mano), si trae adjuntos y sus etiquetas. */
  buzon_id: string | null; adjuntos: boolean | null; etiquetas: string[] | null; nuestra: string | null; origen: string | null
}
/** CW6 · Una fila de la bandeja: la conversación con su último mensaje, su ficha y su paso. */
export interface FilaBandeja extends Conversacion {
  ultimo_at: string | null; ultimo_direccion: 'entrada' | 'salida' | null; ultimo_asunto: string | null; ultimo_texto: string | null
  adjuntos: boolean; etiquetas: string[]; mensajes: number
  ficha_titulo: string | null; ficha_correo: string | null; ficha_telefono: string | null; ficha_paso: string | null
  ficha_responsable: string | null; ficha_importe: number | null
  /** HOY3 · Sin responsable propio: quien lleva a su cliente en la cartera (no está escrito en la conversación). */
  cartera_responsable?: string | null
  /** CRM09 · Copiada de otro CRM ('bitrix24'): quién la lleva allí y su último mensaje copiado (bitrixWa, aparte). */
  externo_crm?: string | null; externo_responsable?: string | null; externo_hasta?: string | null
}
export interface Persona { user_id: string; nombre: string; correo: string }
export interface Adjunto { id: string; nombre: string; tipo: string; tamano: number; enLinea: string | null }
export interface CorreoAbierto {
  html: string | null; texto: string | null; adjuntos: Adjunto[]
  de: string | null; para: string | null; cc: string | null; fecha: string | null; asunto: string | null
}
export interface ReglaPropuesta {
  etiqueta: string; direccion: string; mensajes: number; de: number
  persona: string | null; persona_nombre: string | null; ya_hay_regla: boolean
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
  if (error) throw new Error(`El correo de Nexo no contesta: ${error.message}`)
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

/** BOR1 · Vuelve a pasar por Google pidiendo además el permiso de crear borradores (solo buzones compartidos). */
export async function permitirBorradores(cuenta: string, buzon: string): Promise<{ ok: boolean; texto: string; url?: string }> {
  return await correo({ accion: 'conectar', cuenta, origen: window.location.origin, compartido: true, buzon, borradores: true })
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
    .select('id, direccion, texto, asunto, estado, error, momento_at, buzon_id, adjuntos, etiquetas, nuestra, origen')
    .eq('conversacion_id', conversacion).order('momento_at', { ascending: false }).limit(100)
  if (error) throw new Error(`No se han podido leer los mensajes: ${error.message}`)
  return ((data ?? []) as Mensaje[]).reverse()
}

/** CHW1 · Quien escribe por el chat de la web: si sigue ahí, desde qué página, y si su correo es el de su ficha. */
export interface EstadoWeb { en_linea: boolean; visto_at: string; pagina: string | null; correo: string | null; telefono: string | null; por_correo: boolean }
export const estadoWeb = (id: string) => rpc<EstadoWeb | null>('conta_crm_chat_web_estado', { p_conversacion: id })
/** CHW1 · Lo contestado en el chat, también por correo: solo cuando lo pide quien contesta. */
export const webPorCorreo = (registro: string, texto: string) =>
  rpc<string>('conta_crm_mandar_mensaje', { p_registro: registro, p_canal: 'correo', p_plantilla: { asunto: 'Tu consulta en nuestra web' }, p_texto: texto })

export async function contestar(c: Conversacion, texto: string, copias?: { cc: string[]; cco: string[] }): Promise<string> {
  if (c.canal === 'web') return await rpc<string>('conta_crm_chat_web_responder', { p_conversacion: c.id, p_texto: texto })
  // WAPL · Un cliente del despacho sin ficha en los embudos: por su conversación.
  if (c.canal === 'whatsapp' && !c.registro_id && c.cliente_nombre) return (await rpc<{ mensaje: string }>('conta_crm_wa_escribir', { p: { conversacion: c.id, texto } })).mensaje
  if (!c.registro_id) throw new Error('Esta conversación aún no tiene ficha: no se puede contestar desde Nexo.')
  // CRM P4 · Con copias (CC o CCO), por la función que las deja en la cola junto con el correo.
  if (c.canal === 'correo' && copias && (copias.cc.length || copias.cco.length)) {
    return await rpc<string>('conta_crm_mandar_correo_copias', { p_registro: c.registro_id, p_texto: texto, p_cc: copias.cc, p_cco: copias.cco })
  }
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
  const t = signosSueltos(texto)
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

// ── CW6 · La bandeja buena ─────────────────────────────────────────────────────────────────────────────────────────

/** Las abiertas y las cerradas de los últimos 30 días, con su último mensaje y su ficha (con la RLS de quien llama). */
export async function bandeja(cuenta: string): Promise<FilaBandeja[]> {
  // La entera, en un solo JSON: la lista en filas la corta la API en 1.000 y se perdían mensajes sin contestar.
  const [filas, cartera] = await Promise.all([rpc<FilaBandeja[]>('conta_crm_canal_bandeja_entera', { p_cuenta: cuenta }), porCartera(cuenta)])
  return filas.map((c) => ({ ...limpia(c), cartera_responsable: cartera.mensaje.get(c.id) ?? null }))
}

/** HOY3 · De quién es, por su cartera, lo que no tiene responsable propio: la base lo dice, no reparte nada. */
export interface PorCartera { tarea: ReadonlyMap<string, string>; mensaje: ReadonlyMap<string, string> }
const enCamino = new Map<string, Promise<PorCartera>>()
export function porCartera(cuenta: string): Promise<PorCartera> {
  // La bandeja y las tareas se piden a la vez: una sola llamada para las dos.
  let p = enCamino.get(cuenta)
  if (!p) {
    p = rpc<{ clase: 'tarea' | 'mensaje'; id: string; user_id: string }[]>('conta_crm_pendientes_cartera', { p_cuenta: cuenta })
      .then((xs) => {
        const r = { tarea: new Map<string, string>(), mensaje: new Map<string, string>() }
        for (const x of xs ?? []) r[x.clase].set(x.id, x.user_id)
        return r
      })
      // Sin ella, las listas salen igual que antes (por responsable): mejor eso que quedarse sin mensajes ni tareas.
      .catch((e) => { console.warn('No se ha podido leer lo de cada cartera', e); return { tarea: new Map<string, string>(), mensaje: new Map<string, string>() } })
      .finally(() => enCamino.delete(cuenta))
    enCamino.set(cuenta, p)
  }
  return p
}

/** BCH · Las conversaciones de correo cuyo correo coincide con varios clientes: la base no elige; con cuántos coincide. */
export async function porRevisar(cuenta: string): Promise<Map<string, number>> {
  const filas = await rpc<{ conversacion_id: string; candidatos: number | null }[]>('conta_crm_canal_por_revisar', { p_cuenta: cuenta })
  return new Map((filas ?? []).map((f) => [f.conversacion_id, f.candidatos ?? 2]))
}

/** CRM P1 · Lo leído por quien mira en esta cuenta (la primera vez apunta desde cuándo cuenta). */
export async function leidos(cuenta: string): Promise<Leidos | null> {
  return await rpc<Leidos | null>('conta_crm_canal_leidos', { p_cuenta: cuenta })
}

/** CRM P1 · Marcar conversaciones como leídas (hasta su última entrada) o como no leídas. Devuelve cuántas ha marcado. */
export async function marcarLeido(cuenta: string, ids: string[], leida: boolean): Promise<number> {
  return await rpc<number>('conta_crm_canal_marcar_leido', { p_cuenta: cuenta, p_ids: ids, p_leida: leida })
}

/** CRM P2 · La firma del despacho, si puedo cambiarla y mi nombre y cargo (para {nombre} y {cargo}). */
export async function firma(cuenta: string): Promise<Firma | null> {
  return await rpc<Firma | null>('conta_crm_canal_firma_leer', { p_cuenta: cuenta })
}

/** CRM P2 · Guardar la firma del despacho (quien puede «Cambiar ajustes» del CRM). Devuelve el aviso. */
export async function guardarFirma(cuenta: string, texto: string, activa: boolean): Promise<string> {
  const r = await rpc<{ ok: boolean; texto: string }>('conta_crm_canal_firma_guardar', { p_cuenta: cuenta, p_texto: texto, p_activa: activa })
  return r.texto
}

/** Las personas de la cuenta, para asignar. */
export async function personas(cuenta: string): Promise<Persona[]> {
  return await rpc<Persona[]>('conta_crm_canal_personas', { p_cuenta: cuenta })
}

export async function yo(): Promise<string | null> {
  hayBase()
  const { data } = await supabase!.auth.getUser()
  return data.user?.id ?? null
}

/** El correo entero (html, texto y adjuntos), pedido a Gmail al abrirlo. No se guarda en Sumied. */
export async function leerCorreo(cuenta: string, mensaje: string): Promise<CorreoAbierto> {
  const r = await correo({ accion: 'leer', cuenta, mensaje }) as { ok: boolean; texto: string; correo?: CorreoAbierto }
  if (!r.ok || !r.correo) throw new Error(r.texto || 'No se ha podido abrir el correo.')
  return r.correo
}

/** Un adjunto, como Blob (para abrirlo o guardarlo). */
export async function adjunto(cuenta: string, mensaje: string, a: Adjunto): Promise<Blob> {
  const r = await correo({ accion: 'adjunto', cuenta, mensaje, adjunto: a.id }) as { ok: boolean; texto: string; datos?: string }
  if (!r.ok || !r.datos) throw new Error(r.texto || 'No se ha podido bajar el adjunto.')
  const bin = atob(r.datos.replace(/-/g, '+').replace(/_/g, '/'))
  return new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type: a.tipo })
}

/** De las etiquetas de un buzón compartido, la dirección de cada una y la persona de Sumied con ese correo. */
export async function reglasPropuestas(cuenta: string, buzon: string): Promise<{ etiquetas: number; propuestas: ReglaPropuesta[] }> {
  const r = await correo({ accion: 'reglas_propuestas', cuenta, buzon }) as { ok: boolean; texto: string; etiquetas?: number; propuestas?: ReglaPropuesta[] }
  if (!r.ok) throw new Error(r.texto || 'No se han podido leer las etiquetas.')
  return { etiquetas: r.etiquetas ?? 0, propuestas: r.propuestas ?? [] }
}

// ── CW7 · El WhatsApp del despacho (alta guiada de Meta) ──────────────────────────────────────────────────────────

export interface NumeroWa {
  id: string; phone_number_id: string; numero_visible: string | null; estado: 'prueba' | 'conectado' | 'apagado'
  coexistencia: boolean | null; conectado_at: string | null; permiso_caduca_at: string | null; historial_pedido_at: string | null; aviso: string | null
}

/** Los números de WhatsApp del despacho (los ve toda la cuenta; los conecta un administrador del CRM). */
export async function numerosWa(cuenta: string): Promise<NumeroWa[]> {
  hayBase()
  const { data, error } = await tabla('conta_crm_canal_wa')
    // Con «*»: hasta que la 0955 está en la base, las columnas nuevas faltan y la pantalla sigue (sin ellas).
    .select('*')
    .eq('account_id', cuenta).order('creado_at')
  if (error) throw new Error(`No se ha podido leer el WhatsApp del despacho: ${error.message}`)
  return (data ?? []) as NumeroWa[]
}

async function alta(cuerpo: Record<string, unknown>): Promise<Record<string, unknown>> {
  hayBase()
  const { data, error } = await supabase!.functions.invoke('conta-crm-wa-alta', { body: cuerpo })
  if (error) throw new Error(`El alta de WhatsApp no contesta: ${error.message}`)
  return (data ?? {}) as Record<string, unknown>
}

/** El id de la app de Meta y del ajuste del registro integrado (no son secretos). */
export async function datosAltaWa(): Promise<{ appId: string; ajusteId: string; graph: string }> {
  const r = await alta({ accion: 'datos' })
  if (r.ok !== true) throw new Error(String(r.texto ?? 'No se ha podido preparar el alta de WhatsApp.'))
  return { appId: String(r.appId), ajusteId: String(r.ajusteId), graph: String(r.graph) }
}

/** Termina el alta con lo que devolvió la ventana de Meta. Contesta en palabras lo que ha pasado (regla 8). */
export async function conectarWa(cuenta: string, a: { codigo: string; wabaId: string; phoneNumberId: string; businessId: string | null; coexistencia: boolean }): Promise<string> {
  const r = await alta({ accion: 'conectar', cuenta, ...a })
  if (r.ok !== true) throw new Error(String(r.texto ?? 'No se ha podido conectar el WhatsApp.'))
  const numero = r.numero ? String(r.numero) : 'El número'
  return r.coexistencia
    ? `${numero} conectado. Sigue funcionando en tu móvil; lo que escribas desde allí y los chats de los últimos 6 meses irán apareciendo en la bandeja.${r.historial ? ` ${String(r.historial)}` : ''}`
    : `${numero} conectado a Sumied. Ya puedes recibir y contestar desde la bandeja.`
}

export async function apagarWa(cuenta: string, canalId: string): Promise<string> {
  await rpc('conta_crm_canal_wa_apagar', { p_cuenta: cuenta, p_canal: canalId })
  return 'WhatsApp desconectado de Sumied. Los mensajes que ya había se quedan en la bandeja.'
}

// ── CW8 · El número inteligente (colas, reglas, firma, reparto y avisos) ──────────────────────────────────────────

export type TipoReglaWa = 'cliente_conocido' | 'palabras' | 'fuera_horario' | 'siempre'
export interface HorarioWa { dias: number[]; desde: string; hasta: string; zona?: string }
export interface AjusteWa {
  encendido: boolean; firma: boolean; horario: HorarioWa; fuera_horario_texto: string | null; menu_texto: string | null
  aviso_persona_min: number | null; aviso_encargado_min: number | null
}
export interface ColaWa {
  id?: string; clave?: string; nombre: string; reparto: 'turnos' | 'menos_carga'; encargado: string | null
  personas: { user_id: string; puede: 'escribir' | 'leer' }[]
}
export interface ReglaWa { tipo: TipoReglaWa; palabras: string[]; cola: string | null }
export interface InteligenteWa {
  puede_cambiar: boolean; ajuste: AjusteWa | null; colas: ColaWa[]
  reglas: { id: string; tipo: TipoReglaWa; palabras: string[]; cola_id: string | null }[]
  personas: { user_id: string; nombre: string }[]
}

/** Los ajustes del número inteligente del despacho (los ve toda la cuenta; los cambia un administrador del CRM). */
export async function inteligenteWa(cuenta: string): Promise<InteligenteWa> {
  return await rpc<InteligenteWa>('conta_crm_canal_wa_inteligente', { p_cuenta: cuenta })
}

/** Guarda todo de una vez (ajustes, colas y reglas en su orden). Contesta en palabras lo guardado. */
export async function guardarInteligenteWa(cuenta: string, datos: AjusteWa & { colas: ColaWa[]; reglas: ReglaWa[] }): Promise<string> {
  return (await rpc<{ ok: boolean; texto: string }>('conta_crm_canal_wa_inteligente_guardar', { p_cuenta: cuenta, p_datos: datos })).texto
}

/** Pasar una conversación a otra cola (le toca a quien diga el reparto) o a una persona, con una nota interna. */
export async function pasarConversacion(id: string, a: { cola?: string | null; persona?: string | null; nota?: string }): Promise<string> {
  return (await rpc<{ ok: boolean; texto: string }>('conta_crm_conversacion_pasar', {
    p_conversacion: id, p_cola: a.cola ?? null, p_persona: a.persona ?? null, p_nota: a.nota?.trim() || null,
  })).texto
}

export interface RepartoConv { id: string; cola_id: string | null; asignado_motivo: string | null }
/** La cola y el porqué de cada conversación de WhatsApp abierta (para filtrar por cola y decir por qué la lleva quien la lleva). */
export async function repartoWa(cuenta: string): Promise<RepartoConv[]> {
  const { data, error } = await tabla('conta_crm_canal_conversacion').select('id, cola_id, asignado_motivo')
    .eq('account_id', cuenta).eq('canal', 'whatsapp').not('asignado_motivo', 'is', null).limit(5000)
  if (error) throw new Error(`No se ha podido leer el reparto del WhatsApp: ${error.message}`)
  return (data ?? []) as RepartoConv[]
}

export interface ExternoConv { id: string; externo_crm: string; externo_responsable: string | null; externo_hasta: string | null }
/**
 * CRM09 · Las conversaciones copiadas de Bitrix24, con quién las lleva allí: la bandeja no las cuenta como «Sin
 * contestar» ni como «Sin asignar» si allí tienen responsable (se contestan en Bitrix24).
 */
export async function externasWa(cuenta: string): Promise<ExternoConv[]> {
  const { data, error } = await tabla('conta_crm_canal_conversacion').select('id, externo_crm, externo_responsable, externo_hasta')
    .eq('account_id', cuenta).eq('canal', 'whatsapp').not('externo_crm', 'is', null).limit(5000)
  if (error) throw new Error(`No se ha podido leer qué conversaciones vienen de Bitrix24: ${error.message}`)
  return (data ?? []) as ExternoConv[]
}

/** Las conversaciones con lo que se sabe de las que aún se llevan fuera (quién, y su último mensaje copiado). */
export function conExternas(lista: readonly FilaBandeja[], externas: readonly ExternoConv[]): FilaBandeja[] {
  const ext = new Map(externas.map((e) => [e.id, e]))
  return lista.map((c) => { const e = ext.get(c.id); return e ? { ...c, ...e, id: c.id } : c })
}
