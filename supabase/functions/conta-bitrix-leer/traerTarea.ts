// supabase/functions/conta-bitrix-leer/traerTarea.ts
//
// BTAR (22/12/2026) · Una tarea de Bitrix24, leída entera para que conta_crm_tarea_traer la cree como tarea propia de Sumied:
// datos, pasos, gente, conversación (los mensajes de su chat) y archivos. De Bitrix24 SOLO SE LEE.
//
// Lo que manda en la documentación de Bitrix24 (mirada el 22/12): los comentarios son los mensajes del chat de la tarea
// (im.dialog.messages.get, de 50 en 50 hacia atrás con LAST_ID); un archivo de la tarea es un «objeto adjunto»
// (disk.attachedObject.get → OBJECT_ID) y su descarga la da disk.file.get en DOWNLOAD_URL. Esa dirección abre el archivo:
// no se escribe en ningún registro.

import { cliente, enlacesDe, lista, numero } from './recuentoTareas.ts'
import type { Pedir } from './lectura.ts'

type Fila = Record<string, unknown>
const texto = (v: unknown) => (v === null || v === undefined ? '' : String(v))

const CAMPOS_TAREA = ['ID', 'TITLE', 'DESCRIPTION', 'STATUS', 'PRIORITY', 'CREATED_DATE', 'DEADLINE', 'START_DATE_PLAN', 'CLOSED_DATE', 'CLOSED_BY',
  'CREATED_BY', 'RESPONSIBLE_ID', 'ACCOMPLICES', 'AUDITORS', 'UF_CRM_TASK', 'UF_TASK_WEBDAV_FILES', 'CHAT_ID', 'TIME_SPENT_IN_LOGS', 'PARENT_ID']
const MENSAJES_MAX = 2000
/** El tope del almacén privado del CRM (conta-crm). */
export const BYTES_MAX = 26_214_400

/** Los trámites que se abren en su embudo al traer la tarea. Los pasos, los del catálogo (M01, constitución de sociedad). */
export const EMBUDOS = {
  constitucion: {
    nombre: 'Constitución de sociedad', titulo: 'Constitución de',
    pasos: [
      { clave: 'denominacion', nombre: 'Denominación' }, { clave: 'capital', nombre: 'Cuenta y capital' }, { clave: 'estatutos', nombre: 'Estatutos' },
      { clave: 'notaria', nombre: 'Notaría' }, { clave: 'nif_provisional', nombre: 'NIF provisional' }, { clave: 'itp_ajd', nombre: 'ITP-AJD' },
      { clave: 'registro', nombre: 'Registro Mercantil' }, { clave: 'nif_definitivo', nombre: 'NIF definitivo' }, { clave: 'alta_censal', nombre: 'Alta censal' },
      { clave: 'terminada', nombre: 'Terminada', cierre: 'ganado' }, { clave: 'cancelada', nombre: 'Cancelada', cierre: 'perdido' },
    ],
  },
} as const

export interface ArchivoDeTarea { id: string; mensaje: string | null; autor: string | null }
export interface TareaLeida { tarea: Fila; archivos: ArchivoDeTarea[]; mensajesCortados: boolean; tiempo: number }

/** El texto de Bitrix24 (BBCode) en texto llano: los nombres y los enlaces se quedan, las marcas se van. */
export function sinMarcas(v: unknown): string {
  return texto(v)
    .replace(/\r\n?/g, '\n')
    .replace(/\[br\s*\/?\]/gi, '\n')
    .replace(/\[(?:disk file id|icon|attach|img size)[^\]]*\]/gi, '')
    .replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_t, u: string, t: string) => (!t.trim() || t.trim() === u.trim() ? u : `${t} (${u})`))
    .replace(/\[\*\]/g, '\n• ')
    .replace(/\[\/?(?:b|i|u|s|url|img|user|chat|context|call|send|put|quote|code|list|table|tr|td|th|p|size|color|font|left|right|center|justify|timestamp|cut|spoiler)(?:[= ][^\]]*)?\]/gi, '')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Los pasos en el orden en que se ven, con el nombre de su lista. Lo que cuelga de la raíz (PARENT_ID 0) es la lista. */
export function pasosDe(items: Fila[]): Fila[] {
  const hijos = new Map<number, Fila[]>()
  for (const i of items) { const p = numero(i.PARENT_ID); hijos.set(p, [...(hijos.get(p) ?? []), i]) }
  for (const l of hijos.values()) l.sort((a, b) => numero(a.SORT_INDEX) - numero(b.SORT_INDEX) || numero(a.ID) - numero(b.ID))
  const salida: Fila[] = []
  const vistos = new Set<number>()
  const bajar = (padre: number, nombre: string) => {
    for (const i of hijos.get(padre) ?? []) {
      const id = numero(i.ID)
      if (vistos.has(id)) continue
      vistos.add(id)
      const hecho = i.IS_COMPLETE === 'Y' || i.IS_COMPLETE === true
      salida.push({ lista: nombre, texto: sinMarcas(i.TITLE), hecho, hecho_at: hecho ? texto(i.TOGGLED_DATE) || null : null, hecho_por: hecho ? texto(i.TOGGLED_BY) || null : null })
      bajar(id, nombre)
    }
  }
  for (const raiz of hijos.get(0) ?? []) {
    const t = sinMarcas(raiz.TITLE)
    bajar(numero(raiz.ID), !t || /^BX_CHECKLIST/i.test(t) ? 'Pasos' : t)
  }
  return salida.filter((p) => p.texto)
}

/** Los mensajes del chat, del más viejo al más nuevo, y sus archivos. Los borrados y los vacíos no entran. */
export function mensajesDe(mensajes: Fila[], nombres: ReadonlyMap<string, string>): { mensajes: Fila[]; archivos: ArchivoDeTarea[] } {
  const salida: Fila[] = []
  const archivos: ArchivoDeTarea[] = []
  for (const m of [...mensajes].sort((a, b) => numero(a.id) - numero(b.id))) {
    const p = (m.params && !Array.isArray(m.params) ? m.params : {}) as Fila
    if (p.IS_DELETED === 'Y') continue
    const autor = numero(m.author_id) > 0 ? texto(m.author_id) : null
    const ficheros = lista(p.FILE_ID).map(texto).filter(Boolean)
    const t = sinMarcas(m.text) || (ficheros.length ? 'Archivo adjunto' : '')
    if (!t) continue
    const id = texto(m.id)
    salida.push({ id, autor, nombre: autor ? nombres.get(autor) ?? null : null, texto: t, at: texto(m.date), sistema: !autor, respuesta_a: texto(p.REPLY_ID) || null })
    for (const f of ficheros) archivos.push({ id: f, mensaje: id, autor })
  }
  return { mensajes: salida, archivos }
}

/** Los comentarios de antes de los chats de tarea (task.commentitem.getlist). Su id lleva «c» para no confundirse con un mensaje. */
export function comentariosDe(comentarios: Fila[]): { mensajes: Fila[]; archivos: ArchivoDeTarea[] } {
  const salida: Fila[] = []
  const archivos: ArchivoDeTarea[] = []
  for (const m of [...comentarios].sort((a, b) => numero(a.ID) - numero(b.ID))) {
    const autor = numero(m.AUTHOR_ID) > 0 ? texto(m.AUTHOR_ID) : null
    const ficheros = (lista(m.ATTACHED_OBJECTS) as Fila[]).map((a) => texto(a.FILE_ID)).filter(Boolean)
    const t = sinMarcas(m.POST_MESSAGE) || (ficheros.length ? 'Archivo adjunto' : '')
    if (!t) continue
    const id = `c${texto(m.ID)}`
    salida.push({ id, autor, nombre: texto(m.AUTHOR_NAME) || null, texto: t, at: texto(m.POST_DATE), sistema: !autor, respuesta_a: null })
    for (const f of ficheros) archivos.push({ id: f, mensaje: id, autor })
  }
  return { mensajes: salida, archivos }
}

const ESTADO: Record<string, string> = { 1: 'pendiente', 2: 'pendiente', 3: 'en_curso', 4: 'revision', 5: 'hecha', 6: 'esperando', 7: 'cancelada' }

export async function leerTarea(pedir: Pedir, url: string, esperar: (ms: number) => Promise<void>, id: number): Promise<TareaLeida> {
  const c = cliente(pedir, url, esperar)
  const t = ((await c.bien('tasks.task.get', { taskId: id, select: CAMPOS_TAREA })).result as { task?: Fila } | undefined)?.task
  if (!t || !texto(t.id)) throw new Error('Esa tarea no está en Bitrix24, o el webhook no la ve.')
  const items = lista((await c.bien('task.checklistitem.getlist', { TASKID: id })).result) as Fila[]

  const crudos: Fila[] = []
  const nombres = new Map<string, string>()
  const chat = numero(t.chatId)
  let mensajesCortados = false
  for (let ultimo = 0; chat;) {
    const r = (await c.bien('im.dialog.messages.get', { DIALOG_ID: `chat${chat}`, LIMIT: 50, ...(ultimo ? { LAST_ID: ultimo } : {}) })).result as { messages?: unknown; users?: unknown } | undefined
    const tramo = lista(r?.messages) as Fila[]
    for (const u of lista(r?.users) as Fila[]) nombres.set(texto(u.id), texto(u.name))
    const antes = crudos.length
    const vistos = new Set(crudos.map((m) => numero(m.id)))
    crudos.push(...tramo.filter((m) => !vistos.has(numero(m.id))))
    if (crudos.length === antes) break
    if (crudos.length >= MENSAJES_MAX) { mensajesCortados = true; break }
    ultimo = Math.min(...crudos.map((m) => numero(m.id)))
  }
  let { mensajes, archivos } = mensajesDe(crudos, nombres)
  // En las tareas viejas la conversación no pasó al chat: sigue en sus comentarios (la mitad de la muestra del recuento, 22/12).
  if (!mensajes.some((m) => !m.sistema)) {
    const viejos = lista((await c.pedir('task.commentitem.getlist', { TASKID: id, ORDER: { ID: 'asc' } }))?.result) as Fila[]
    const r = comentariosDe(viejos)
    mensajes = [...mensajes, ...r.mensajes].sort((a, b) => Date.parse(texto(a.at)) - Date.parse(texto(b.at)))
    archivos = [...archivos, ...r.archivos]
  }

  // Los adjuntos de la tarea y los de sus pasos, delante; el mismo archivo no entra dos veces.
  const propios: ArchivoDeTarea[] = []
  for (const a of lista(t.ufTaskWebdavFiles).filter(Boolean)) {
    const o = (await c.pedir('disk.attachedObject.get', { id: numero(a) }))?.result as Fila | undefined
    propios.push({ id: texto(o?.OBJECT_ID) || `adjunto-${texto(a)}`, mensaje: null, autor: texto(o?.CREATED_BY) || null })
  }
  for (const i of items) for (const a of lista(i.ATTACHMENTS) as Fila[]) if (a.FILE_ID) propios.push({ id: texto(a.FILE_ID), mensaje: null, autor: texto(i.CREATED_BY) || null })
  const unicos = new Map<string, ArchivoDeTarea>()
  for (const a of [...propios, ...archivos]) if (!unicos.has(a.id)) unicos.set(a.id, a)

  const estado = ESTADO[texto(t.status)] ?? 'pendiente'
  const gente = [...lista(t.accomplices).map((x) => ({ id: texto(x), papel: 'colaborador' })), ...lista(t.auditors).map((x) => ({ id: texto(x), papel: 'observador' }))]
  return {
    archivos: [...unicos.values()], mensajesCortados, tiempo: numero(t.timeSpentInLogs),
    tarea: {
      externo_id: texto(t.id), padre: numero(t.parentId) > 0 ? texto(t.parentId) : null, titulo: sinMarcas(t.title) || `Tarea ${id}`, detalle: sinMarcas(t.description), estado,
      prioridad: texto(t.priority) === '2' ? 3 : 0, creado_at: texto(t.createdDate) || null, vence_at: texto(t.deadline) || null,
      empieza_at: texto(t.startDatePlan) || null, hecha_at: estado === 'hecha' ? texto(t.closedDate) || null : null, cierra: texto(t.closedBy) || null,
      creador: texto(t.createdBy) || null, responsable: texto(t.responsibleId) || null,
      responsable_nombre: texto((t.responsible as Fila | undefined)?.name) || null,
      gente, fichas: enlacesDe(t), url: `${new URL(url).origin}/company/personal/user/${texto(t.responsibleId) || '0'}/tasks/task/view/${id}/`,
      puntos: pasosDe(items), mensajes,
    },
  }
}

/** De quién es la clave: la copia espejo escribe con su nombre y tiene que contarle entre la gente. */
export async function duenoDeLaClave(pedir: Pedir, url: string, esperar: (ms: number) => Promise<void>): Promise<string> {
  const id = texto(((await cliente(pedir, url, esperar).bien('profile')).result as Fila | undefined)?.ID)
  if (!/^\d+$/.test(id)) throw new Error('Bitrix24 no ha dicho de quién es la clave de tareas.')
  return id
}

/** Los números de las tareas sin terminar, de la más vieja a la más nueva (la madre entra antes que su subtarea). */
export async function tareasSinTerminar(pedir: Pedir, url: string, esperar: (ms: number) => Promise<void>, hayTiempo: () => boolean, ver: (t: Fila) => void = () => {}): Promise<number[]> {
  const c = cliente(pedir, url, esperar)
  const ids: number[] = []
  for (let hasta = 0; ;) {
    if (!hayTiempo()) throw new Error('No ha dado tiempo a leer la lista de tareas.')
    const d = await c.bien('tasks.task.list', { order: { ID: 'asc' }, filter: { '>ID': hasta, '!STATUS': [5, 7] }, select: ['ID', 'STATUS', 'DEADLINE', 'RESPONSIBLE_ID', 'ACTIVITY_DATE'], start: 0 })
    const tareas = lista((d.result as { tasks?: unknown } | undefined)?.tasks) as Fila[]
    const ultima = tareas.reduce((m, t) => Math.max(m, numero(t.id)), hasta)
    if (tareas.length && ultima <= hasta) throw new Error('Bitrix24 repite las mismas tareas: la lista se para.')
    // Por si el filtro no se aplicara: el estado se mira también aquí.
    for (const t of tareas) if (!['5', '7'].includes(texto(t.status))) { ids.push(numero(t.id)); ver(t) }
    hasta = ultima
    if (tareas.length < 50) return ids
  }
}

/** BTAR · De las sin terminar, cuántas llevan mucho vencidas, cuántas nadie ha tocado y cuántas saldrían sin responsable. Solo números. */
export function contarAbiertas(ahora: number, usuarios: ReadonlySet<string>) {
  const n: Record<string, number> = { sin_terminar: 0, sin_fecha: 0, en_plazo: 0, vencidas_hasta_6_meses: 0, vencidas_mas_de_6_meses: 0, vencidas_mas_de_1_ano: 0, sin_tocar_en_6_meses: 0,
    sin_responsable_en_sumied: 0, vencidas_mas_de_6_meses_sin_responsable: 0 }
  const mas = (k: string) => { n[k] = (n[k] ?? 0) + 1 }
  const MES = 30.4375 * 86_400_000
  const viejas: number[] = []
  return { numeros: n, viejas, ver: (t: Fila) => {
    mas('sin_terminar')
    const vence = Date.parse(texto(t.deadline)); const actividad = Date.parse(texto(t.activityDate))
    const vieja = vence < ahora - 6 * MES
    mas(!Number.isFinite(vence) ? 'sin_fecha' : vence >= ahora ? 'en_plazo' : vieja ? 'vencidas_mas_de_6_meses' : 'vencidas_hasta_6_meses')
    if (vieja) viejas.push(numero(t.id))
    if (vence < ahora - 12 * MES) mas('vencidas_mas_de_1_ano')
    if (actividad < ahora - 6 * MES) mas('sin_tocar_en_6_meses')
    const quien = texto(t.responsibleId)
    if (usuarios.has(quien)) return
    mas('sin_responsable_en_sumied'); mas(`sin_usuario_bitrix_${numero(quien)}`)
    if (vieja) mas('vencidas_mas_de_6_meses_sin_responsable')
  } }
}

/** El embudo del trámite. El cliente es lo que va antes de la primera coma del título («NOMBRE, CONSTITUCIÓN DE…»). */
export function embudoDe(titulo: string, clave: string, paso: string, pasoDesde: string | null): Fila {
  const e = Object.hasOwn(EMBUDOS, clave) ? EMBUDOS[clave as keyof typeof EMBUDOS] : null
  if (!e) throw new Error(`No hay un embudo «${clave}». Los que hay: ${Object.keys(EMBUDOS).join(', ')}.`)
  if (!e.pasos.some((p) => p.clave === paso)) throw new Error(`Ese embudo no tiene el paso «${paso}». Los que tiene: ${e.pasos.map((p) => p.clave).join(', ')}.`)
  const corte = titulo.indexOf(',')
  const nombre = corte > 0 ? titulo.slice(0, corte).trim() : ''
  if (!nombre) throw new Error('El título no dice el cliente: tiene que ir delante de la primera coma.')
  return { clave, nombre: e.nombre, pasos: e.pasos, paso, paso_desde: pasoDesde, cliente: nombre, titulo: `${e.titulo} ${nombre}` }
}

export interface Bajable { nombre: string; bytes: number; url: string }

/** Dónde se baja un archivo; null si Bitrix24 no lo deja leer. Solo del propio portal y por https. */
export async function dondeSeBaja(pedir: Pedir, url: string, esperar: (ms: number) => Promise<void>, id: string): Promise<Bajable | null> {
  if (!/^\d+$/.test(id)) return null
  await esperar(500)
  const f = (await cliente(pedir, url, esperar).pedir('disk.file.get', { id: Number(id) }))?.result as Fila | undefined
  if (!f?.DOWNLOAD_URL) return null
  let u: URL
  try { u = new URL(texto(f.DOWNLOAD_URL), url) } catch { return null }
  if (u.protocol !== 'https:' || u.host !== new URL(url).host) return null
  return { nombre: texto(f.NAME) || `archivo-${id}`, bytes: numero(f.SIZE), url: u.href }
}

const TIPOS: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', heic: 'image/heic', txt: 'text/plain', csv: 'text/csv', zip: 'application/zip',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', mp3: 'audio/mpeg', ogg: 'audio/ogg', mp4: 'video/mp4', xml: 'application/xml',
}
/** Por la extensión, nunca lo que diga la respuesta: así un archivo de fuera no se abre como página web. */
export const tipoDe = (nombre: string) => TIPOS[/\.([a-z0-9]+)$/i.exec(nombre)?.[1].toLowerCase() ?? ''] ?? 'application/octet-stream'

/** La ruta en el almacén, siempre la misma para el mismo archivo: si se repite la traída, no se duplica. */
export const rutaDe = (cuenta: string, tarea: string, id: string, nombre: string) => {
  const limpio = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-100)
  return `${cuenta}/tarea/${tarea}/b24-${id}-${limpio}`
}
