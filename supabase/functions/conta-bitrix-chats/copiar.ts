// supabase/functions/conta-bitrix-chats/copiar.ts
//
// CHB1 (28/12/2026) · Los chats de grupo de Bitrix24, copiados al chat de Sumied. Lo que no toca ni la base ni la red de verdad
// (tests/unit/modules/conta/gestoria/chatsDeBitrix.test.ts).
//   · DE BITRIX24 SOLO SE LEE. La lista de métodos está cerrada y ninguno escribe, avisa ni marca como leído.
//   · Los grupos se piden sin directos (SKIP_DIALOG), se descartan si vinieran, y solo se abre un «chat<número>».
//   · CHB2 (29/12): los directos, solo los del dueño de la conexión y solo si está encendido para esa persona. Sin `directosDe`, el
//     lector no abre ninguno.
//   · Tampoco los de tareas (los trae la copia de tareas) ni los canales abiertos, que son clientes.

import type { Pedir } from '../conta-bitrix-leer/lectura.ts'
import { BYTES_MAX, mensajesDe } from '../conta-bitrix-leer/traerTarea.ts'

export type Fila = Record<string, unknown>
const texto = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const numero = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const lista = (v: unknown): Fila[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []) as Fila[]

export const LEEN = ['im.recent.list', 'im.dialog.get', 'im.dialog.users.list', 'im.dialog.messages.get', 'disk.file.get'] as const
export type Metodo = typeof LEEN[number]
export type Leer = (metodo: Metodo, cuerpo: Fila) => Promise<unknown>

export function lector(pedir: Pedir, url: string, esperar: (ms: number) => Promise<void>, directosDe: string | null = null): Leer {
  let primera = true
  const una = async (metodo: Metodo, cuerpo: Fila, intento: number): Promise<unknown> => {
    if (!LEEN.includes(metodo)) throw new Error('Ese método no está en la lista: de Bitrix24 solo se lee.')
    const d0 = cuerpo.DIALOG_ID === undefined ? null : texto(cuerpo.DIALOG_ID)
    const suyo = directosDe !== null && d0 !== null && /^[1-9]\d*$/.test(d0) && d0 !== directosDe
    if (d0 !== null && !suyo && !/^chat[1-9]\d*$/.test(d0)) throw new Error('Solo se abre un chat de grupo, nunca un directo.')
    if (metodo === 'im.recent.list' && cuerpo.SKIP_DIALOG !== 'Y' && directosDe === null) throw new Error('Los directos no se piden.')
    if (!primera) await esperar(500)
    primera = false
    const r = await pedir(`${url.trim().replace(/\/?$/, '/')}${metodo}.json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
    const d = await r.json().catch(() => null) as { result?: unknown; error?: string } | null
    if ((r.status === 503 || r.status === 429 || d?.error === 'QUERY_LIMIT_EXCEEDED') && intento < 3) { await esperar(2000); return una(metodo, cuerpo, intento + 1) }
    // Del error solo sale su código: nunca la dirección, que es la llave.
    if (!r.ok || !d || d.error) throw new Error(`Bitrix24 ha contestado a ${metodo}: ${texto(d?.error || `HTTP ${r.status}`).replace(/[^A-Za-z0-9_ ]/g, '').slice(0, 60)}`)
    return d.result
  }
  return (metodo, cuerpo) => una(metodo, cuerpo, 0)
}

export interface ChatVisto { con?: string; id: number; titulo: string; clase: string; ultimo: number; at: string | null }

/** Por qué no se copia un chat de la lista; null si se copia. */
export function porQueNo(item: Fila): 'directo' | 'de_tarea' | 'canal_abierto' | 'otro' | null {
  const c = (item.chat && typeof item.chat === 'object' ? item.chat : {}) as Fila
  const clase = texto(c.message_type)
  if (item.type === 'user' || clase === 'P' || texto(c.type) === 'private' || !/^chat[1-9]\d*$/.test(texto(item.id))) return 'directo'
  const entidad = texto(c.entity_type).toUpperCase()
  if (entidad.startsWith('TASKS') || texto(c.type) === 'tasks') return 'de_tarea'
  if (clase === 'L' || ['LINES', 'LIVECHAT'].includes(entidad) || ['lines', 'livechat'].includes(texto(c.type))) return 'canal_abierto'
  // Los de grupo (C), abiertos (O), canales de la empresa (N, J) y colaboraciones (B, E). Los comentarios, el sistema y la IA, no.
  return ['C', 'O', 'N', 'J', 'B', 'E'].includes(clase) || (clase === '' && ['chat', 'open', 'general'].includes(texto(c.type))) ? null : 'otro'
}

export interface Lista { chats: ChatVisto[]; fuera: Record<string, number>; entera: boolean }

/** La lista de chats, de lo último a lo más viejo. `entera`: hasta el final; si no, solo la primera página (lo que se ha movido). */
export async function listar(leer: Leer, entera: boolean, hayTiempo: () => boolean = () => true): Promise<Lista> {
  const chats = new Map<number, ChatVisto>()
  const fuera: Record<string, number> = {}
  const vistos = new Set<string>()
  for (let desde = 0; ; desde += 200) {
    const r = await leer('im.recent.list', { SKIP_DIALOG: 'Y', SKIP_OPENLINES: 'Y', LIMIT: 200, OFFSET: desde }) as { items?: unknown; hasMore?: unknown } | null
    const items = lista(r?.items)
    let nuevos = 0
    for (const i of items) {
      const clave = texto(i.id)
      if (vistos.has(clave)) continue
      vistos.add(clave); nuevos++
      const no = porQueNo(i)
      if (no) { fuera[no] = (fuera[no] ?? 0) + 1; continue }
      const c = i.chat as Fila
      const id = Number(texto(i.id).slice(4))
      const m = (i.message ?? {}) as Fila
      chats.set(id, { id, titulo: texto(c.name) || texto(i.title), clase: texto(c.message_type) || texto(c.type), ultimo: numero(m.id), at: texto(m.date) || texto(i.date_last_activity) || null })
    }
    if (r?.hasMore !== true || !nuevos) return { chats: [...chats.values()], fuera, entera: true }
    if (!entera || !hayTiempo()) return { chats: [...chats.values()], fuera, entera: false }
  }
}

/** El número con que se guarda un directo: el de la otra persona, lejos de los de los grupos. */
export const DIRECTO = 1_000_000_000_000
/** Con qué nombre se abre un chat guardado. */
export const dialogoDe = (id: number) => id > DIRECTO ? String(id - DIRECTO) : `chat${id}`

/** Por qué no se copia un directo; null si se copia. Ni los robots, ni los clientes de los canales, ni las notas a uno mismo. */
export function porQueNoDirecto(item: Fila, dueno: string): 'grupo' | 'conmigo' | 'robot' | 'canal_abierto' | null {
  const u = (item.user && typeof item.user === 'object' ? item.user : {}) as Fila
  if (item.type !== 'user' || !/^[1-9]\d*$/.test(texto(item.id))) return 'grupo'
  if (texto(item.id) === dueno) return 'conmigo'
  if (u.bot === true || u.bot === 'Y') return 'robot'
  return u.connector === true || u.connector === 'Y' ? 'canal_abierto' : null
}

/** Los directos del dueño de la conexión, de lo último a lo más viejo. */
export async function listarDirectos(leer: Leer, dueno: string, entera: boolean, hayTiempo: () => boolean = () => true): Promise<Lista> {
  const chats = new Map<number, ChatVisto>()
  const fuera: Record<string, number> = {}
  const vistos = new Set<string>()
  for (let desde = 0; ; desde += 200) {
    const r = await leer('im.recent.list', { SKIP_CHAT: 'Y', SKIP_OPENLINES: 'Y', LIMIT: 200, OFFSET: desde }) as { items?: unknown; hasMore?: unknown } | null
    let nuevos = 0
    for (const i of lista(r?.items)) {
      const con = texto(i.id)
      if (vistos.has(con)) continue
      vistos.add(con); nuevos++
      const no = porQueNoDirecto(i, dueno)
      if (no) { fuera[no] = (fuera[no] ?? 0) + 1; continue }
      const m = (i.message ?? {}) as Fila
      // Sin ningún mensaje no hay conversación que traer.
      if (!numero(m.id)) { fuera.sin_mensajes = (fuera.sin_mensajes ?? 0) + 1; continue }
      chats.set(DIRECTO + Number(con), { con, id: DIRECTO + Number(con), titulo: texto((i.user as Fila | undefined)?.name) || texto(i.title), clase: 'directo', ultimo: numero(m.id), at: texto(m.date) || null })
    }
    if (r?.hasMore !== true || !nuevos) return { chats: [...chats.values()], fuera, entera: true }
    if (!entera || !hayTiempo()) return { chats: [...chats.values()], fuera, entera: false }
  }
}

export async function genteDe(leer: Leer, id: number): Promise<string[]> {
  const gente: string[] = []
  for (let ultimo = 0; ;) {
    const tramo = lista(await leer('im.dialog.users.list', { DIALOG_ID: `chat${id}`, SKIP_EXTERNAL: 'Y', LIMIT: 200, LAST_ID: ultimo }))
    const ids = tramo.map((u) => numero(u.id)).filter((x) => x > ultimo)
    gente.push(...ids.map(String))
    if (tramo.length < 200 || !ids.length) return gente
    ultimo = Math.max(...ids)
  }
}

// Lo que conta-bitrix-suspension escribe en el «Cobros» de Bitrix24. Sumied ya lo ha escrito en el suyo.
const DE_SUMIED = /^\[B\][^\n]*\[\/B\]\n(?:🔴 SUSPENDIDO por impago desde el |🟢 Suspensión levantada a mano el |✅ REACTIVADO el )/u

const MB = (n: number) => Math.round(n / 1_048_576)

/** Los mensajes de una página, listos para guardar, y el mayor de los leídos. `cobros`: es el chat común de suspensiones. */
export function preparar(r: Fila, cobros: boolean): { mensajes: Fila[]; hasta: number; repetidos: number } {
  const crudos = lista(r.messages)
  const hasta = crudos.reduce((m, x) => Math.max(m, numero(x.id)), 0)
  const suyos = cobros ? crudos.filter((m) => !DE_SUMIED.test(texto(m.text).replace(/\r\n?/g, '\n'))) : crudos
  const nombres = new Map(lista(r.users).map((u) => [texto(u.id), texto(u.name)]))
  const ficheros = new Map(lista(r.files).map((f) => [texto(f.id), f]))
  const { mensajes, archivos } = mensajesDe(suyos, nombres)
  const deCada = new Map<string, string[]>()
  for (const a of archivos) deCada.set(a.mensaje!, [...(deCada.get(a.mensaje!) ?? []), a.id])
  return { hasta, repetidos: crudos.length - suyos.length, mensajes: mensajes.map((m) => {
    const suyo = (deCada.get(texto(m.id)) ?? []).map((id) => ({ id, nombre: texto(ficheros.get(id)?.name) || null, bytes: numero(ficheros.get(id)?.size) }))
    const grandes = suyo.filter((f) => f.bytes > BYTES_MAX)
    const aviso = grandes.map((f) => `«${f.nombre ?? 'Un archivo'}» sigue solo en Bitrix24: pesa ${MB(f.bytes)} MB.`).join(' ')
    return { ...m, texto: aviso ? `${texto(m.texto)}\n${aviso}` : m.texto, archivos: suyo.filter((f) => f.bytes <= BYTES_MAX && /^\d+$/.test(f.id)).map(({ id, nombre }) => ({ id, nombre })) }
  }) }
}

/** Copia un chat hacia delante desde `desde`. Cada página se guarda entera antes de pedir la siguiente. */
export async function copiarChat(leer: Leer, id: number, o: {
  desde: number; cobros: boolean; hayTiempo: () => boolean; guardar: (mensajes: Fila[], hasta: number) => Promise<number>
}): Promise<{ copiados: number; alDia: boolean }> {
  let desde = Math.max(1, o.desde)
  let copiados = 0
  while (o.hayTiempo()) {
    // Con FIRST_ID, los que van detrás de ese. Sin él empezaría por el primer no leído.
    const p = preparar((await leer('im.dialog.messages.get', { DIALOG_ID: dialogoDe(id), FIRST_ID: desde, LIMIT: 50 }) ?? {}) as Fila, o.cobros)
    if (p.hasta <= desde) return { copiados, alDia: true }
    copiados += await o.guardar(p.mensajes, p.hasta)
    desde = p.hasta
  }
  return { copiados, alDia: false }
}

/** La ruta en el almacén, siempre la misma para el mismo archivo: repetirlo no lo duplica. */
export const rutaDelChat = (cuenta: string, chat: string, mensaje: number, id: number, nombre: string) =>
  `${cuenta}/chat/${chat}/b24-${mensaje}-${id}-${nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-100)}`
