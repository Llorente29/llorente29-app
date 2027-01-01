// src/modules/conta/crm/tareas/api.ts
//
// CRM05 · Lo que las tareas y los comentarios internos piden a la base (20261211T2010). Todo con la RLS de quien
// llama: cada uno ve las tareas que puede ver y los comentarios de lo que ve. Los comentarios son los mismos para una
// tarea, una conversación de la bandeja y una ficha.
import { limpia } from '@/modules/conta/crm/web/canales'
import { supabase } from '@/lib/supabase'
import { hayBase, mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { conMotivoSiSuspendido } from '@/modules/conta/crm/suspension/pedirMotivo'
import { porCartera, type Conversacion, type Mensaje } from '@/modules/conta/crm/canal'
import {
  deLaVista, rutaArchivo, type ArchivoAdjunto, type Comentario, type EstadoTarea, type FiltroTareas, type NuevaTarea, type Objeto, type Repetir, type TareaFila, type Vista,
} from '@/modules/conta/crm/tareas/modelo'

export const BUCKET = 'conta-crm'

/** BCH · Las tareas de la cola de la bandeja. Una base sin la tanda (staging desde una rama) no tiene la función: vacía. */
async function idsColaBandeja(cuenta: string): Promise<string[]> {
  hayBase()
  const cliente = supabase as unknown as {
    rpc: (n: string, a: Record<string, unknown>) => Promise<{ data: string[] | null; error: { code?: string; message: string } | null }>
  }
  const { data, error } = await cliente.rpc('conta_crm_tareas_cola_bandeja', { p_cuenta: cuenta })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return []
    throw new Error(mensaje('No se ha podido leer la cola de la bandeja', error))
  }
  return data ?? []
}

/** BCH · El botón «Repartir la cola»: las de la cola cuyo cliente ya tiene quien lo lleve, a esa persona. Su frase dice cuántas. */
export async function repartirCola(cuenta: string): Promise<string> {
  hayBase()
  const cliente = supabase as unknown as {
    rpc: (n: string, a: Record<string, unknown>) => Promise<{ data: { texto: string } | null; error: { code?: string; message: string } | null }>
  }
  const { data, error } = await cliente.rpc('conta_crm_tareas_repartir_cola', { p_cuenta: cuenta })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error('La cola de la bandeja aún no está en esta base: no se ha repartido nada.')
    throw new Error(mensaje('No se ha podido repartir la cola de la bandeja', error))
  }
  return data?.texto ?? 'No se ha repartido nada.'
}

export const leerTareas = async (cuenta: string, vista: Vista, filtro: FiltroTareas = {}, limite = 500): Promise<TareaFila[]> => {
  // BCH · La cola de la bandeja: las sin responsable que la base ha mandado a la cola (conta_crm_tarea.cola = 'bandeja').
  if (vista === 'cola_bandeja') {
    const [filas, ids] = await Promise.all([
      rpc<TareaFila[]>('conta_crm_tareas', { p_cuenta: cuenta, p_vista: 'sin_asignar', p_filtro: filtro, p_limite: limite }),
      idsColaBandeja(cuenta),
    ])
    const enCola = new Set(ids ?? [])
    return (filas ?? []).filter((t) => enCola.has(t.id))
  }
  return rpc<TareaFila[]>('conta_crm_tareas', { p_cuenta: cuenta, p_vista: vista, p_filtro: filtro, p_limite: limite })
}

/** Las de una pestaña de «Tareas», contando también lo que es de alguien por su cartera (deLaVista), como «Hoy». */
export async function leerVista(cuenta: string, yo: string | null, vista: Vista, filtro: FiltroTareas, limite: number): Promise<TareaFila[]> {
  const [filas, sueltas, cartera] = await Promise.all([
    leerTareas(cuenta, vista, filtro, limite),
    vista === 'hago' ? leerTareas(cuenta, 'sin_asignar', filtro, limite) : Promise.resolve([]),
    porCartera(cuenta),
  ])
  return deLaVista(vista, filas ?? [], sueltas ?? [], cartera.tarea, yo)
}

/** TAR6 · El siguiente paso de cada tarea abierta que tiene alguno sin hacer. Una base sin la función deja la columna vacía. */
export async function siguientesPasos(cuenta: string): Promise<Record<string, string>> {
  hayBase()
  const cliente = supabase as unknown as {
    rpc: (n: string, a: Record<string, unknown>) => Promise<{ data: Record<string, string> | null; error: { code?: string; message: string } | null }>
  }
  const { data, error } = await cliente.rpc('conta_crm_tareas_siguiente_paso', { p_cuenta: cuenta })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return {}
    throw new Error(mensaje('No se ha podido leer el siguiente paso de las tareas', error))
  }
  return data ?? {}
}

/** SUS2: si la ficha es de un cliente suspendido y su empresa lo pide, avisa y pide el motivo antes (no bloquea). */
export const crearTarea = (cuenta: string, datos: NuevaTarea) =>
  conMotivoSiSuspendido({ cuenta, que: 'tarea', registro: datos.registro_id, detalle: datos.titulo ? `«${datos.titulo}»` : null },
    () => rpc<string>('conta_crm_tarea_crear', { p_cuenta: cuenta, p_datos: datos }))

export const crearDesdePlantilla = (plantilla: string, datos: Partial<NuevaTarea> = {}) =>
  rpc<string>('conta_crm_tarea_desde_plantilla', { p_plantilla: plantilla, p_datos: datos })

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

export const leerComentarios = async (objeto: Objeto, id: string, antes?: string) =>
  (await rpc<Comentario[]>('conta_crm_comentarios', { p_objeto: objeto, p_id: id, p_antes: antes ?? null, p_limite: 100 })).map(conAutorDeBitrix)
/** BTAR · Un mensaje traído de Bitrix24 de alguien sin usuario en Sumied: se dice el nombre que tenía allí, no «Sumied». */
export const conAutorDeBitrix = <C extends Pick<Comentario, 'autor' | 'autor_id' | 'datos'>>(c: C): C =>
  !c.autor_id && typeof c.datos?.bitrix_autor === 'string' && c.datos.bitrix_autor ? { ...c, autor: c.datos.bitrix_autor } : c

export async function comentar(cuenta: string, objeto: Objeto, id: string, texto: string,
                               extra: { menciones?: string[]; equipos?: string[]; respuestaA?: string; datos?: Record<string, unknown> } = {}): Promise<string> {
  const { data, error } = await tabla('conta_crm_comentario')
    .insert({ account_id: cuenta, objeto, objeto_id: id, texto, menciones: extra.menciones ?? [],
              menciona_equipos: extra.equipos ?? [], respuesta_a: extra.respuestaA ?? null, datos: extra.datos ?? {} })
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

// ── Lo que cuelga de una tarea (entrega 2: el panel) ───────────────────────────────────────────────────────────────

export interface TareaEntera {
  id: string; account_id: string; titulo: string; detalle: string | null; estado: EstadoTarea | null; prioridad: number
  vence_at: string | null; empieza_at: string | null; responsable_id: string | null; creada_por: string | null
  registro_id: string | null; conversacion_id: string | null; padre_id: string | null; etiquetas: string[]
  estimado_min: number | null; pide_aprobacion: boolean; esperando_motivo: string | null; esperando_hasta: string | null
  hecha_at: string | null; archivado_at: string | null; creado_at: string; repetir?: Repetir | null
  // TAUTO · Si se creó sola: de qué mensaje, por qué motivo y la frase del cliente.
  origen?: 'manual' | 'automatica' | null; origen_mensaje_id?: string | null; auto_motivo?: string | null
  auto_cita?: string | null; auto_descartada_at?: string | null; auto_mensajes?: string[] | null
}
// TAUTO · El mensaje del que nace una tarea creada sola, su conversación y lo que se habló después en ella (con la RLS de
// quien mira), para que el chat de la tarea empiece con él.
export interface HiloOrigen { conversacion: Conversacion; origen: Mensaje; despues: Mensaje[] }
const MENSAJE = 'id, direccion, texto, asunto, estado, error, momento_at, buzon_id, adjuntos, etiquetas, nuestra, origen, conversacion_id'
const CONVERSACION = 'id, canal, contacto, nombre, registro_id, responsable, estado, ultima_entrada_at, ultima_salida_at, avisada_at, cliente_nombre'

export async function leerHiloOrigen(mensajeId: string): Promise<HiloOrigen | null> {
  const origen = await leer<(Mensaje & { conversacion_id: string }) | null>(
    tabla('conta_crm_canal_mensaje').select(MENSAJE).eq('id', mensajeId).maybeSingle(), 'el mensaje de origen')
  if (!origen) return null
  const [conversacion, todos] = await Promise.all([
    leer<Conversacion | null>(tabla('conta_crm_canal_conversacion').select(CONVERSACION).eq('id', origen.conversacion_id).maybeSingle(), 'la conversación'),
    leer<Mensaje[]>(tabla('conta_crm_canal_mensaje').select(MENSAJE).eq('conversacion_id', origen.conversacion_id)
      .gte('momento_at', origen.momento_at).order('momento_at', { ascending: true }).limit(100), 'el hilo'),
  ])
  if (!conversacion) return null
  return { conversacion: limpia(conversacion), origen, despues: (todos ?? []).filter((m) => m.id !== origen.id) }
}

// TAUTO · A quién saldría ahora una respuesta por correo a la ficha: lo decide la base con la misma función que el envío
// (_conta_crm_correo_respuesta, regla 30), sin la RLS de quien mira. `puedes`: falso si esa conversación la lleva otra
// persona y tu rol no te deja escribir en ella (el envío lo pararía). `contacto` nulo: la ficha no tiene a quién.
export interface DestinoRespuesta { conversacion_id: string | null; contacto: string | null; asunto: string; en_hilo: boolean; puedes: boolean }
export async function leerDestinoRespuesta(registro: string): Promise<DestinoRespuesta | null> {
  const filas = await rpc<DestinoRespuesta[]>('conta_crm_respuesta_destino', { p_registro: registro })
  return filas?.[0] ?? null
}
// El envío de «Responder al cliente»: solo sale si la conversación sigue siendo la que se confirmó (si no, lo dice).
export const contestarCorreo = (registro: string, texto: string, conversacionConfirmada: string | null) =>
  rpc<string>('conta_crm_contestar_correo', { p_registro: registro, p_texto: texto, p_conversacion_esperada: conversacionConfirmada })
// Lo que de verdad ha quedado en la cola tras mandarlo (solo lo mío): el «Enviado a …» sale de aquí, no de la confirmación.
export interface SalidaEnviada { contacto: string; asunto: string | null; en_hilo: boolean }
export async function leerSalida(mensaje: string): Promise<SalidaEnviada | null> {
  const filas = await rpc<SalidaEnviada[]>('conta_crm_mensaje_salida', { p_mensaje: mensaje })
  return filas?.[0] ?? null
}
// Los dos botones de quien la recibe: contestan con el texto que se enseña (regla 8).
export const descartarAutomatica = (tarea: string) => rpc<string>('conta_crm_tarea_auto_descartar', { p_tarea: tarea })
export const reasignarTarea = (tarea: string, persona: string | null) => rpc<string>('conta_crm_tarea_reasignar', { p_tarea: tarea, p_user: persona })
export interface Punto {
  id: string; lista: string; orden: number; texto: string; responsable_id: string | null; vence_at: string | null; hecho_at: string | null
  // TAR1: el paso como dato (antes iban dentro de `texto`).
  donde_texto: string | null; donde_ruta: string | null; rojo_si: string | null; quien_texto: string | null; a_clientes: boolean
}
export interface PersonaTarea { user_id: string; papel: 'colaborador' | 'observador' }
export interface Dependencia { depende_de: string; titulo: string; estado: EstadoTarea }

async function leer<T>(consulta: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T> {
  const { data, error } = await consulta
  if (error) throw new Error(mensaje(`No se pudo leer ${que}`, error))
  return data as T
}

export const leerTarea = (id: string) =>
  leer<TareaEntera | null>(tabla('conta_crm_tarea').select('*').eq('id', id).maybeSingle(), 'la tarea')

/** TAR2 · El nombre de la ficha (cliente) a la que pertenece la tarea, con la RLS de quien mira. */
export async function leerTituloFicha(registro: string): Promise<string | null> {
  const f = await leer<{ titulo: string | null } | null>(tabla('conta_crm_registro').select('titulo').eq('id', registro).maybeSingle(), 'el cliente')
  return f?.titulo ?? null
}

export const leerPuntos = (tarea: string) =>
  leer<Punto[]>(tabla('conta_crm_tarea_punto').select('id, lista, orden, texto, responsable_id, vence_at, hecho_at, donde_texto, donde_ruta, rojo_si, quien_texto, a_clientes')
    .eq('tarea_id', tarea).order('lista').order('orden').order('creado_at'), 'la lista de verificación')

/** Sin `lista`, va a la de fábrica («Lista de verificación»). */
export async function ponerPunto(cuenta: string, tarea: string, texto: string, orden: number, lista?: string): Promise<void> {
  const { error } = await tabla('conta_crm_tarea_punto').insert({ account_id: cuenta, tarea_id: tarea, texto, orden, ...(lista ? { lista } : {}) })
  if (error) throw new Error(mensaje('No se pudo añadir el punto', error))
}

export async function cambiarPunto(id: string, cambios: Partial<Pick<Punto, 'texto' | 'hecho_at' | 'responsable_id' | 'vence_at' | 'donde_texto' | 'donde_ruta' | 'rojo_si' | 'quien_texto' | 'a_clientes'>>): Promise<void> {
  const { data, error } = await tabla('conta_crm_tarea_punto').update(cambios).eq('id', id).select('id')
  if (error) throw new Error(mensaje('No se pudo cambiar el punto', error))
  if (!data?.length) throw new Error('No puedes cambiar esta lista.')
}

/** TAR2 · Marca un paso hecho (o lo reabre). La línea de sistema y el aviso los deja la base (disparador de conta_crm_tarea_punto). */
export const marcarPaso = (id: string, hecho: boolean) => cambiarPunto(id, { hecho_at: hecho ? new Date().toISOString() : null })

export async function quitarPunto(id: string): Promise<void> {
  const { error } = await tabla('conta_crm_tarea_punto').delete().eq('id', id)
  if (error) throw new Error(mensaje('No se pudo quitar el punto', error))
}

export const leerPersonas = (tarea: string) =>
  leer<PersonaTarea[]>(tabla('conta_crm_tarea_persona').select('user_id, papel').eq('tarea_id', tarea), 'quién está en la tarea')

export async function ponerPersona(cuenta: string, tarea: string, user: string, papel: PersonaTarea['papel']): Promise<void> {
  const { error } = await tabla('conta_crm_tarea_persona')
    .upsert({ account_id: cuenta, tarea_id: tarea, user_id: user, papel }, { onConflict: 'tarea_id,user_id' })
  if (error) throw new Error(mensaje('No se pudo añadir a esa persona', error))
}

export async function quitarPersona(tarea: string, user: string): Promise<void> {
  const { error } = await tabla('conta_crm_tarea_persona').delete().eq('tarea_id', tarea).eq('user_id', user)
  if (error) throw new Error(mensaje('No se pudo quitar a esa persona', error))
}

export async function leerDependencias(tarea: string): Promise<Dependencia[]> {
  const filas = await leer<{ depende_de: string }[]>(tabla('conta_crm_tarea_dependencia').select('depende_de').eq('tarea_id', tarea), 'de qué depende')
  if (!filas.length) return []
  const tareas = await leer<{ id: string; titulo: string; estado: EstadoTarea | null; hecha_at: string | null; archivado_at: string | null }[]>(
    tabla('conta_crm_tarea').select('id, titulo, estado, hecha_at, archivado_at').in('id', filas.map((f) => f.depende_de)), 'de qué depende')
  return filas.map((f) => {
    const t = tareas.find((x) => x.id === f.depende_de)
    const estado: EstadoTarea = t?.estado ?? (t?.hecha_at ? 'hecha' : t?.archivado_at ? 'cancelada' : 'pendiente')
    return { depende_de: f.depende_de, titulo: t?.titulo ?? 'Una tarea que no ves', estado }
  })
}

/** GAN1 · Todas las esperas entre tareas que esta persona puede ver, de mil en mil (lo más que da la base de una vez). */
export async function leerLazos(cuenta: string): Promise<{ tarea_id: string; depende_de: string }[]> {
  const todas: { tarea_id: string; depende_de: string }[] = []
  for (let desde = 0; ; desde += 1000) {
    const filas = await leer<{ tarea_id: string; depende_de: string }[]>(
      tabla('conta_crm_tarea_dependencia').select('tarea_id, depende_de').eq('account_id', cuenta).order('tarea_id').order('depende_de').range(desde, desde + 999), 'qué tareas se esperan')
    todas.push(...filas)
    if (filas.length < 1000) return todas
  }
}

export async function ponerDependencia(cuenta: string, tarea: string, dependeDe: string): Promise<void> {
  const { error } = await tabla('conta_crm_tarea_dependencia').insert({ account_id: cuenta, tarea_id: tarea, depende_de: dependeDe })
  if (error) throw new Error(mensaje('No se pudo poner la dependencia', error))
}

export async function quitarDependencia(tarea: string, dependeDe: string): Promise<void> {
  const { error } = await tabla('conta_crm_tarea_dependencia').delete().eq('tarea_id', tarea).eq('depende_de', dependeDe)
  if (error) throw new Error(mensaje('No se pudo quitar la dependencia', error))
}

export const leerArchivos = (objeto: Objeto, id: string) =>
  leer<(ArchivoAdjunto & { comentario_id: string | null; subido_por: string | null; creado_at: string })[]>(
    tabla('conta_crm_archivo').select('id, nombre, ruta, tipo_mime, bytes, comentario_id, subido_por, creado_at')
      .eq('objeto', objeto).eq('objeto_id', id).is('borrado_at', null).order('creado_at', { ascending: false }), 'los archivos')

/** Mi cronómetro en marcha (uno por persona), si lo hay. */
export async function miCronometro(yo: string): Promise<{ tarea_id: string; inicio_at: string } | null> {
  const filas = await leer<{ tarea_id: string; inicio_at: string }[]>(
    tabla('conta_crm_tarea_tiempo').select('tarea_id, inicio_at').eq('user_id', yo).is('fin_at', null).limit(1), 'el cronómetro')
  return filas[0] ?? null
}

/** Los minutos ya apuntados en una tarea, de todos, sin contar los cronómetros en marcha. */
export async function leerMinutos(tarea: string): Promise<number> {
  const ts = await leer<{ inicio_at: string; fin_at: string | null; minutos: number | null }[]>(
    tabla('conta_crm_tarea_tiempo').select('inicio_at, fin_at, minutos').eq('tarea_id', tarea), 'el tiempo de la tarea')
  return ts.reduce((s, x) => s + (x.minutos ?? (x.fin_at ? Math.max(0, Math.round((Date.parse(x.fin_at) - Date.parse(x.inicio_at)) / 60_000)) : 0)), 0)
}

export const leerPlantillas = (cuenta: string) =>
  leer<{ id: string; nombre: string; sector: string | null; etiquetas: string[] }[]>(
    tabla('conta_crm_tarea_plantilla').select('id, nombre, sector, etiquetas').eq('account_id', cuenta).is('archivado_at', null).order('nombre'), 'las plantillas')

// ── TAR4 · El recordatorio de una tarea: cada persona ve y cambia solo los suyos ──
export interface Recordatorio { id: string; at: string }

/** Los míos que aún no han sonado, el primero antes. */
export const leerRecordatorios = (tarea: string) =>
  leer<Recordatorio[]>(tabla('conta_crm_tarea_recordatorio').select('id, at').eq('tarea_id', tarea).is('enviado_at', null).order('at'), 'tus recordatorios')

/** Deja uno solo, a esa hora; null los quita. Primero se pone el nuevo: si falla, el de antes sigue. */
export async function ponerRecordatorio(cuenta: string, tarea: string, at: string | null, antes: Recordatorio[]): Promise<void> {
  if (at) {
    const { error } = await tabla('conta_crm_tarea_recordatorio').insert({ account_id: cuenta, tarea_id: tarea, at })
    if (error) throw new Error(mensaje('No se ha podido poner el recordatorio', error))
  }
  if (!antes.length) return
  const { error } = await tabla('conta_crm_tarea_recordatorio').delete().in('id', antes.map((r) => r.id))
  if (error) throw new Error(mensaje('No se ha podido quitar el recordatorio de antes', error))
}
