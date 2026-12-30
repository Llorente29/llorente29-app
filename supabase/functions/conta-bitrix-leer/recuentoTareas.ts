// supabase/functions/conta-bitrix-leer/recuentoTareas.ts
//
// BTAR (21/12/2026) · El recuento de las TAREAS de Bitrix24, antes de traerlas como tareas propias de Sumied (Julio, 21/12).
// Solo lee y devuelve SOLO números: ni títulos, ni textos, ni nombres. Se lee por tramos (> ID, de 50 en 50, una petición
// cada 500 ms) porque una función no puede estar más de unos minutos: quien llama repite con `desde` hasta `fin`.
//
// Lo que manda en la documentación de Bitrix24 (mirada el 21/12):
//   · tasks.task.list pide el permiso «task» del webhook, y solo un administrador ve todas las tareas.
//   · Desde tasks 25.700 los comentarios de una tarea son mensajes de su chat: task.commentitem.getlist ya no los da y
//     im.dialog.messages.get pide el permiso «im» y ser del chat. Por eso, además del contador de comentarios, se mira en
//     una muestra de tareas por cuál de los dos caminos se pueden leer.

import type { Pedir } from './lectura.ts'

export const METODOS_DEL_RECUENTO_DE_TAREAS = [
  'scope', 'profile', 'tasks.task.list', 'tasks.task.get', 'task.checklistitem.getlist', 'task.commentitem.getlist', 'im.dialog.messages.get',
] as const
/** BTAR · Los de traer una tarea con sus archivos (traerTarea.ts). También solo leen. */
export const METODOS_DE_ARCHIVOS = ['disk.attachedObject.get', 'disk.file.get'] as const
type Metodo = typeof METODOS_DEL_RECUENTO_DE_TAREAS[number] | typeof METODOS_DE_ARCHIVOS[number]

const ESPERA_MS = 500
const POR_PAGINA = 50
/** Tareas por tramo de las que se miran la lista de pasos y los comentarios. */
export const MUESTRA_POR_TRAMO = 5
/** No se piden título ni descripción: para contar no hacen falta (el recuento de certificados, abajo, sí los mira, y no salen). */
export const CAMPOS = ['ID', 'PARENT_ID', 'GROUP_ID', 'STATUS', 'CREATED_DATE', 'DEADLINE', 'RESPONSIBLE_ID', 'ACCOMPLICES', 'AUDITORS',
  'COMMENTS_COUNT', 'UF_CRM_TASK', 'UF_TASK_WEBDAV_FILES', 'TIME_SPENT_IN_LOGS', 'REPLICATE']

export interface Recuento {
  tareas: number
  porEstado: Record<string, number>
  porAnio: Record<string, number>
  abiertasPorAnio: Record<string, number>
  subtareas: number
  enProyecto: number
  conFecha: number
  conFicha: number
  /** Con alguna ficha enlazada que ya está copiada en Sumied. */
  conFichaEnSumied: number
  conArchivos: number
  archivos: number
  conComentarios: number
  comentarios: number
  conTiempo: number
  repetidas: number
  /** Su responsable no tiene usuario en Sumied. */
  sinResponsableEnSumied: number
  /** La muestra: cuántas se han mirado, sus pasos y por dónde se leen sus comentarios. */
  muestra: { tareas: number; conPasos: number; pasos: number; conChat: number; comentariosPorTarea: number; comentariosPorChat: number; sinPoderLeer: number }
}

export interface Permisos { permisos: string[]; administrador: boolean | null; faltan: string[] }
export interface Tramo extends Recuento { hasta: number; fin: boolean; total: number | null; peticiones: number }

type Fila = Record<string, unknown>
export const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : [])
export const numero = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const suma = (m: Record<string, number>, k: string) => { m[k] = (m[k] ?? 0) + 1 }

const ESTADOS: Record<string, string> = { 1: 'nueva', 2: 'pendiente', 3: 'en curso', 4: 'por revisar', 5: 'hecha', 6: 'aplazada', 7: 'rechazada' }

export const recuentoVacio = (): Recuento => ({
  tareas: 0, porEstado: {}, porAnio: {}, abiertasPorAnio: {}, subtareas: 0, enProyecto: 0, conFecha: 0, conFicha: 0, conFichaEnSumied: 0,
  conArchivos: 0, archivos: 0, conComentarios: 0, comentarios: 0, conTiempo: 0, repetidas: 0, sinResponsableEnSumied: 0,
  muestra: { tareas: 0, conPasos: 0, pasos: 0, conChat: 0, comentariosPorTarea: 0, comentariosPorChat: 0, sinPoderLeer: 0 },
})

/**
 * La ficha de un enlace de tarea (UF_CRM_TASK), con el nombre que tiene en la copia (conta_crm_registro.externo_id):
 * CO_12 → company:12, C_3 → contact:3, D_4 → deal:4, L_5 → lead:5 y T8a_6 (tipo en hexadecimal) → t138:6.
 */
export function fichaDeEnlace(v: unknown): string | null {
  const m = /^(CO|C|D|L|T[0-9a-f]+)_([0-9]+)$/i.exec(String(v ?? '').trim())
  if (!m) return null
  const t = m[1].toUpperCase()
  const fijo: Record<string, string> = { CO: 'company', C: 'contact', D: 'deal', L: 'lead' }
  return `${fijo[t] ?? `t${parseInt(t.slice(1), 16)}`}:${m[2]}`
}

export const enlacesDe = (t: Fila): string[] => [...new Set(lista(t.ufCrmTask).map(fichaDeEnlace).filter((x): x is string => !!x))]

/** Suma unas tareas al recuento. `fichas` y `usuarios`: lo que ya hay en Sumied, por su id de Bitrix24. */
export function sumarTareas(r: Recuento, tareas: Fila[], fichas: ReadonlySet<string>, usuarios: ReadonlySet<string>): void {
  for (const t of tareas) {
    const estado = ESTADOS[String(t.status)] ?? 'otro'
    const anio = /^(\d{4})/.exec(String(t.createdDate ?? ''))?.[1] ?? 'sin fecha'
    r.tareas++
    suma(r.porEstado, estado)
    suma(r.porAnio, anio)
    if (estado !== 'hecha' && estado !== 'rechazada') suma(r.abiertasPorAnio, anio)
    if (numero(t.parentId) > 0) r.subtareas++
    if (numero(t.groupId) > 0) r.enProyecto++
    if (t.deadline) r.conFecha++
    if (lista(t.ufCrmTask).filter(Boolean).length) r.conFicha++
    if (enlacesDe(t).some((e) => fichas.has(e))) r.conFichaEnSumied++
    const archivos = lista(t.ufTaskWebdavFiles).filter(Boolean).length
    if (archivos) { r.conArchivos++; r.archivos += archivos }
    const comentarios = numero(t.commentsCount)
    if (comentarios > 0) { r.conComentarios++; r.comentarios += comentarios }
    if (numero(t.timeSpentInLogs) > 0) r.conTiempo++
    if (t.replicate === 'Y' || t.replicate === true) r.repetidas++
    if (!usuarios.has(String(t.responsibleId ?? ''))) r.sinResponsableEnSumied++
  }
}

/** Unas pocas, repartidas por igual en el tramo (no las primeras, que son las más viejas). */
export function repartidas<T>(filas: T[], cuantas: number): T[] {
  if (filas.length <= cuantas) return filas
  return Array.from({ length: cuantas }, (_, i) => filas[Math.floor(((i + 0.5) * filas.length) / cuantas)])
}

type Respuesta = { result?: unknown; total?: unknown; error?: string; error_description?: string } | null

export function cliente(pedir: Pedir, url: string, esperar: (ms: number) => Promise<void>) {
  const c = {
    peticiones: 0,
    async pedir(metodo: Metodo, cuerpo: Record<string, unknown> = {}, intento = 0): Promise<Respuesta> {
      if (c.peticiones > 0) await esperar(ESPERA_MS)
      c.peticiones++
      const r = await pedir(`${url.trim().replace(/\/?$/, '/')}${metodo}.json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
      const d = await r.json().catch(() => null) as Respuesta
      if ((r.status === 503 || d?.error === 'QUERY_LIMIT_EXCEEDED') && intento < 3) { await esperar(2000); return c.pedir(metodo, cuerpo, intento + 1) }
      if (!r.ok && !d?.error) return { error: `HTTP ${r.status}` }
      return d
    },
    async bien(metodo: Metodo, cuerpo: Record<string, unknown> = {}): Promise<NonNullable<Respuesta>> {
      const d = await c.pedir(metodo, cuerpo)
      if (!d || d.error) throw new Error(`Bitrix24 ha contestado a ${metodo}: ${d?.error ?? 'nada'}${d?.error_description ? ` (${d.error_description})` : ''}.`)
      return d
    },
  }
  return c
}

/** Qué permisos tiene la dirección del webhook, y cuáles faltan para traer las tareas con sus comentarios y archivos. */
export async function permisosDeTareas(pedir: Pedir, url: string, esperar: (ms: number) => Promise<void>): Promise<Permisos> {
  const c = cliente(pedir, url, esperar)
  const permisos = lista((await c.bien('scope')).result).map(String).sort()
  const perfil = await c.pedir('profile')
  const admin = (perfil?.result as { ADMIN?: unknown } | undefined)?.ADMIN
  return { permisos, administrador: typeof admin === 'boolean' ? admin : null, faltan: ['task', 'im', 'disk'].filter((p) => !permisos.includes(p)) }
}

/** Cómo llama Bitrix24 a cada permiso en la pantalla del webhook. */
const EN_BITRIX: Record<string, string> = { task: 'Tareas (task)', im: 'Chat y notificaciones (im)', disk: 'Drive (disk)' }

/** BTAR · Lo que falta para guardar el webhook de tareas, en palabras; null si vale. */
export function porQueNoVale(p: Permisos): string | null {
  const partes: string[] = []
  if (p.faltan.length) partes.push(`Le falta marcar: ${p.faltan.map((f) => EN_BITRIX[f] ?? f).join(', ')}.`)
  if (p.administrador !== true) partes.push('Lo tiene que crear un administrador de Bitrix24: el de otra persona solo ve sus tareas.')
  return partes.length ? `No se ha guardado. ${partes.join(' ')}` : null
}

/** CHB6 · Lo mismo para la clave de los directos: solo chat y archivos, y no hace falta ser administrador. */
export function porQueNoValeParaDirectos(p: Pick<Permisos, 'permisos'>): string | null {
  const faltan = ['im', 'disk'].filter((x) => !p.permisos.includes(x))
  return faltan.length ? `No se ha guardado. Le falta marcar: ${faltan.map((f) => EN_BITRIX[f]).join(', ')}.` : null
}

export async function contarTramo(pedir: Pedir, url: string, o: {
  desde: number
  esperar: (ms: number) => Promise<void>
  /** De las fichas que se le dan, las que ya están copiadas en Sumied. */
  fichasEnSumied: (ids: string[]) => Promise<ReadonlySet<string>>
  usuarios: ReadonlySet<string>
  conChat: boolean
  hayTiempo: () => boolean
}): Promise<Tramo> {
  const c = cliente(pedir, url, o.esperar)
  const r = recuentoVacio()
  const leidas: Fila[] = []
  let hasta = o.desde
  let fin: boolean
  let total: number | null = null
  do {
    const d = await c.bien('tasks.task.list', { order: { ID: 'asc' }, filter: { '>ID': hasta }, select: CAMPOS, start: 0 })
    const tareas = lista((d.result as { tasks?: unknown } | undefined)?.tasks) as Fila[]
    total ??= d.total === undefined ? null : numero(d.total)
    const ultima = tareas.reduce((m, t) => Math.max(m, numero(t.id)), hasta)
    // Sin avanzar, el filtro no se ha aplicado: mejor parar que contar lo mismo sin fin.
    if (tareas.length && ultima <= hasta) throw new Error('Bitrix24 repite las mismas tareas: el recuento se para.')
    sumarTareas(r, tareas, await o.fichasEnSumied([...new Set(tareas.flatMap(enlacesDe))]), o.usuarios)
    leidas.push(...tareas)
    hasta = ultima
    fin = tareas.length < POR_PAGINA
  } while (!fin && o.hayTiempo())

  const conComentarios = leidas.filter((t) => numero(t.commentsCount) > 0)
  const mirar = repartidas(conComentarios.length >= MUESTRA_POR_TRAMO ? conComentarios : leidas, MUESTRA_POR_TRAMO)
  for (const t of mirar) {
    const id = numero(t.id)
    const m = r.muestra
    m.tareas++
    const pasos = lista((await c.pedir('task.checklistitem.getlist', { TASKID: id }))?.result) as Fila[]
    // Lo que cuelga de la raíz (PARENT_ID 0) es el nombre de la lista, no un paso.
    const deVerdad = pasos.filter((p) => numero(p.PARENT_ID) > 0).length
    if (deVerdad) { m.conPasos++; m.pasos += deVerdad }
    const get = await c.pedir('tasks.task.get', { taskId: id, select: ['ID', 'CHAT_ID'] })
    const chat = numero((get?.result as { task?: Fila } | undefined)?.task?.chatId)
    if (chat) m.conChat++
    const porTarea = await c.pedir('task.commentitem.getlist', { TASKID: id })
    if (!porTarea?.error && lista(porTarea?.result).length) { m.comentariosPorTarea++; continue }
    const porChat = chat && o.conChat ? await c.pedir('im.dialog.messages.get', { DIALOG_ID: `chat${chat}`, LIMIT: 1 }) : null
    if (porChat && !porChat.error && lista((porChat.result as { messages?: unknown } | undefined)?.messages).length) m.comentariosPorChat++
    else if (numero(t.commentsCount) > 0) m.sinPoderLeer++
  }
  return { ...r, hasta, fin, total, peticiones: c.peticiones }
}

// ── NOT3 (24/12) · Las tareas que hablan de certificados (Julio, 24/12: «en Bitrix hay tareas relativas a qué certificados tenemos»). El
// título y la descripción se miran AQUÍ dentro y no salen: fuera, solo cuántas hay de cada clase, para saber si se pueden pasar a Sumied.

/** De qué certificado hablan y qué dato traen. Se cuentan sin acentos ni mayúsculas. */
const PISTAS: Record<string, RegExp> = {
  digital: /digital|electronic|fnmt/, renovar: /renov/, caduca: /caduc|venc|valid[eo]/, representante: /representante|administrador/, persona_fisica: /persona fisica|autonom|ciudadano/,
  sello: /sello/, instalar: /instal/, clave: /clave|contrasen|password|\bpin\b/, fecha: /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b20\d{2}-\d{2}-\d{2}\b/, nif: /\b([a-z]\d{7}[a-z0-9]|\d{8}[a-z])\b/,
  otro_papel: /retencion|corriente|titularidad|empadron|residencia fiscal|ingresos/,
}
export interface RecuentoCertificados {
  tareas: number; abiertas: number; hechas: number; conFicha: number; conFichaEnSumied: number; fichasDistintas: number; conArchivos: number; conFecha: number; repetidas: number
  porAnio: Record<string, number>; porProyecto: Record<string, number>; titulo: Record<string, number>; descripcion: Record<string, number>
}
const llanoDe = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function sumarCertificados(tareas: Fila[], fichas: ReadonlySet<string>): RecuentoCertificados {
  const r: RecuentoCertificados = { tareas: 0, abiertas: 0, hechas: 0, conFicha: 0, conFichaEnSumied: 0, fichasDistintas: 0, conArchivos: 0, conFecha: 0, repetidas: 0,
    porAnio: {}, porProyecto: {}, titulo: {}, descripcion: {} }
  const distintas = new Set<string>()
  for (const t of tareas) {
    const estado = ESTADOS[String(t.status)] ?? 'otro', enlaces = enlacesDe(t)
    r.tareas++
    if (estado === 'hecha') r.hechas++
    else if (estado !== 'rechazada') r.abiertas++
    if (enlaces.length) r.conFicha++
    if (enlaces.some((e) => fichas.has(e))) r.conFichaEnSumied++
    for (const e of enlaces) distintas.add(e)
    if (lista(t.ufTaskWebdavFiles).filter(Boolean).length) r.conArchivos++
    if (t.deadline) r.conFecha++
    if (t.replicate === 'Y' || t.replicate === true) r.repetidas++
    suma(r.porAnio, /^(\d{4})/.exec(String(t.createdDate ?? ''))?.[1] ?? 'sin fecha')
    suma(r.porProyecto, numero(t.groupId) > 0 ? String(numero(t.groupId)) : 'ninguno')
    for (const [k, re] of Object.entries(PISTAS)) {
      if (re.test(llanoDe(t.title))) suma(r.titulo, k)
      if (re.test(llanoDe(t.description))) suma(r.descripcion, k)
    }
  }
  r.fichasDistintas = distintas.size
  return r
}

/** Las lee todas de una vez (un filtro por el título: son pocas) y devuelve solo números. */
export async function contarCertificados(pedir: Pedir, url: string, o: {
  esperar: (ms: number) => Promise<void>; fichasEnSumied: (ids: string[]) => Promise<ReadonlySet<string>>; hayTiempo: () => boolean
}): Promise<RecuentoCertificados & { fin: boolean; peticiones: number }> {
  const c = cliente(pedir, url, o.esperar)
  const leidas: Fila[] = []
  let hasta = 0, fin: boolean
  do {
    const d = await c.bien('tasks.task.list', { order: { ID: 'asc' }, filter: { '>ID': hasta, '%TITLE': 'certificado' }, select: [...CAMPOS, 'TITLE', 'DESCRIPTION'], start: 0 })
    const tareas = lista((d.result as { tasks?: unknown } | undefined)?.tasks) as Fila[]
    const ultima = tareas.reduce((m, t) => Math.max(m, numero(t.id)), hasta)
    if (tareas.length && ultima <= hasta) throw new Error('Bitrix24 repite las mismas tareas: el recuento se para.')
    leidas.push(...tareas)
    hasta = ultima
    fin = tareas.length < POR_PAGINA
  } while (!fin && o.hayTiempo())
  return { ...sumarCertificados(leidas, await o.fichasEnSumied([...new Set(leidas.flatMap(enlacesDe))])), fin, peticiones: c.peticiones }
}
