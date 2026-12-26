// supabase/functions/conta-crm-tarea-espejo/espejo.ts
//
// ESPJ · Una vuelta de la copia de una tarea entre Sumied y Bitrix24, en los dos sentidos.
//
// Cómo no se repite ni rebota:
//   · de cada dato se guarda cómo quedó en CADA lado la última vez (`base`: s, lo de Sumied; b, lo de Bitrix24). Ha cambiado
//     un lado si ya no está como quedó, no si es distinto del otro: hay cosas que no se dicen igual en los dos.
//   · cada paso, mensaje y archivo tiene su pareja. Lo que sale hacia Bitrix24 se apunta ANTES como «enviando»; si se corta a
//     medias, en la vuelta siguiente se busca allí antes de mandarlo otra vez.
//   · si cambian los dos a la vez, en los datos de la tarea vale el último; en un paso o un mensaje, el de Sumied. Lo que no
//     vale queda escrito en la conversación.
//   · una tarea que se trajo de Bitrix24 (BTAR) entra con su número y sin `base`: la primera vuelta empareja lo que ya está en los
//     dos sitios, sin mandar allí nada antiguo. Lo que no coincida vale como esté en Bitrix24, y queda escrito.
//   · toda tarea nueva (BTAR): si el despacho lo tiene encendido, las que nacen en Sumied entran por conta_crm_tarea_espejo_nuevas y
//     las que nacen en Bitrix24, por `lasQueFaltan`. Las terminadas no se traen.
// Lo que NO se copia: quién participa (se fija al poner la copia; quien la lleva sí entra si cambia), las líneas de «lo que pasó», y de un paso su fecha y su
// «dónde», que en Bitrix24 no existen.

import { sinMarcas } from '../conta-bitrix-leer/traerTarea.ts'
import { lista, numero } from '../conta-bitrix-leer/recuentoTareas.ts'
import { type Bitrix, type Fila, NoDeja, texto } from './bitrix.ts'

export type Lados = { s: unknown; b: unknown }
export interface TareaS { titulo: string; detalle: string; estado: string; prioridad: number; vence_at: string | null; responsable_id: string | null; cambiado_at: string }
export interface PuntoS { id: string; lista: string; texto: string; hecho: boolean; orden: number }
export interface ComentarioS { id: string; autor_id: string | null; autor: string; texto: string; respuesta_a: string | null; borrado: boolean }
export interface ArchivoS { id: string; ruta: string; nombre: string; bytes: number | null; comentario_id: string | null; subido_por: string | null; autor: string; borrado: boolean }
export interface Par { tipo: 'punto' | 'comentario' | 'archivo'; sumied_id: string; bitrix_id: string | null; base: Fila; estado: 'enviando' | 'copiado' | 'borrado'; enviado_at: string | null }
export interface Persona { bitrix_id: string; user_id: string | null; nombre: string; /** Sin usuario en Sumied: quién se ha dicho que lleva aquí sus tareas. */ lleva?: string | null }
export interface Sumied {
  espejo: { bitrix_id: string | null; chat_id: string | null; creando_at: string | null; gente: string[]; base: Record<string, Lados>; leido_hasta: number; abierta?: boolean; madre?: string | null }
  tarea: TareaS; personas: Persona[]; puntos: PuntoS[]; comentarios: ComentarioS[]; archivos: ArchivoS[]; pares: Par[]
}
export interface Bajado { nombre: string; tipo: string; bytes: number; ruta: string }
/** Lo que esta vuelta le pide a Sumied. */
export interface BaseSumied {
  leer: () => Promise<Sumied>
  aplicar: (p: Fila) => Promise<{ hecho: boolean; id: string | null; saltados: string[] }>
  par: (p: Par) => Promise<void>
  quitarPar: (tipo: Par['tipo'], sumiedId: string) => Promise<void>
  espejo: (cambios: Fila) => Promise<void>
  /** Quien la lleva allí entra en la copia. Devuelve la gente que queda. */
  sumar: (bitrix: string) => Promise<{ gente: string[]; personas: Persona[] }>
  bajar: (ruta: string) => Promise<Uint8Array>
  /** Un archivo de Bitrix24, al almacén de Sumied. Null si no se puede traer (no deja, no está o pesa demasiado). */
  traer: (disco: string) => Promise<Bajado | null>
}
export interface Hecho { aBitrix: number; aSumied: number; fallos: string[]; aMedias: boolean }

const ESTADO_A_B: Record<string, string> = { pendiente: '2', en_curso: '3', revision: '4', hecha: '5', esperando: '6', cancelada: '5' }
const ESTADO_DE_B: Record<string, string> = { 2: 'pendiente', 3: 'en_curso', 4: 'revision', 5: 'hecha', 6: 'esperando', 7: 'cancelada' }
const PRIORIDAD_A_B = ['1', '0', '1', '2', '2']
const PRIORIDAD_DE_B: Record<string, number> = { 0: 1, 1: 0, 2: 3 }
const CAMPO_B = { titulo: 'TITLE', detalle: 'DESCRIPTION', estado: 'STATUS', prioridad: 'PRIORITY', vence_at: 'DEADLINE', responsable_id: 'RESPONSIBLE_ID' } as const
type Campo = keyof typeof CAMPO_B
const CAMPOS = Object.keys(CAMPO_B) as Campo[]
const NOMBRE: Record<Campo, string> = { titulo: 'el título', detalle: 'el detalle', estado: 'el estado', prioridad: 'la prioridad', vence_at: 'la fecha límite', responsable_id: 'el responsable' }

const PIDE = ['ID', 'TITLE', 'DESCRIPTION', 'STATUS', 'PRIORITY', 'DEADLINE', 'RESPONSIBLE_ID', 'CREATED_BY', 'CHANGED_BY', 'CHANGED_DATE', 'CHAT_ID', 'UF_TASK_WEBDAV_FILES']
/** Hasta dónde se mira hacia atrás en cada vuelta para ver si alguien ha cambiado o borrado un mensaje. */
export const MENSAJES_QUE_SE_REPASAN = 100
const MENSAJES_MAX = 2000
/** Lo que se espera antes de dar por perdido un envío que no contestó. */
const REENVIAR_MS = 120_000

const alMinuto = (v: unknown): string => { const n = Date.parse(texto(v)); return Number.isFinite(n) ? new Date(Math.floor(n / 60_000) * 60_000).toISOString() : '' }
const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
/** Una mención escrita a mano llamaría allí a alguien que no está en la tarea: se queda en texto. */
export const sinLlamar = (t: string) => t.replace(/\[(?=\/?(?:user|chat|call|send|put|context)\b)/gi, '(')
/** Cómo se lee en Bitrix24 lo que sale de Sumied. */
const alla = (t: string) => sinMarcas(sinLlamar(t))
const corto = (t: string, n = 200) => (t.length > n ? `${t.slice(0, n - 1)}…` : t)

export interface PasoB { id: string; lista: string; texto: string; hecho: boolean; autor: string }
/** Los pasos de Bitrix24 con su número, y las listas (lo que cuelga de la raíz). Un paso dentro de otro va a la misma lista. */
export function pasosConId(items: Fila[]): { listas: { id: string; nombre: string }[]; pasos: PasoB[] } {
  const hijos = new Map<number, Fila[]>()
  for (const i of items) { const p = numero(i.PARENT_ID); hijos.set(p, [...(hijos.get(p) ?? []), i]) }
  for (const l of hijos.values()) l.sort((a, b) => numero(a.SORT_INDEX) - numero(b.SORT_INDEX) || numero(a.ID) - numero(b.ID))
  const listas: { id: string; nombre: string }[] = []
  const pasos: PasoB[] = []
  const bajar = (padre: number, nombre: string) => {
    for (const i of hijos.get(padre) ?? []) {
      const hecho = i.IS_COMPLETE === 'Y' || i.IS_COMPLETE === true
      const t = sinMarcas(i.TITLE)
      if (t) pasos.push({ id: texto(i.ID), lista: nombre, texto: t, hecho, autor: hecho && numero(i.TOGGLED_BY) > 0 ? texto(i.TOGGLED_BY) : texto(i.CREATED_BY) })
      bajar(numero(i.ID), nombre)
    }
  }
  for (const r of hijos.get(0) ?? []) {
    const t = sinMarcas(r.TITLE)
    const nombre = (!t || /^BX_CHECKLIST/i.test(t) ? 'Pasos' : t).slice(0, 80).trim()
    listas.push({ id: texto(r.ID), nombre })
    bajar(numero(r.ID), nombre)
  }
  return { listas, pasos }
}

interface MensajeB { id: string; autor: string; nombre: string; texto: string; at: string; borrado: boolean; discos: string[]; responde: string | null }

async function leerMensajes(c: Bitrix, chat: string, leidoHasta: number): Promise<{ mensajes: MensajeB[]; desde: number; ultimo: number }> {
  const crudos = new Map<number, Fila>()
  const nombres = new Map<string, string>()
  let entero = false
  while (!entero) {
    const menor = Math.min(...crudos.keys())
    const r = await c.pedir('im.dialog.messages.get', { DIALOG_ID: `chat${chat}`, LIMIT: 50, ...(crudos.size ? { LAST_ID: menor } : {}) }) as { messages?: unknown; users?: unknown } | null
    for (const u of lista(r?.users) as Fila[]) nombres.set(texto(u.id), texto(u.name))
    const antes = crudos.size
    for (const m of lista(r?.messages) as Fila[]) crudos.set(numero(m.id), m)
    if (crudos.size === antes) entero = true
    else if (crudos.size >= MENSAJES_QUE_SE_REPASAN && Math.min(...crudos.keys()) <= leidoHasta) break
    else if (crudos.size >= MENSAJES_MAX) throw new Error('Hay más de 2.000 mensajes nuevos en Bitrix24: la copia se para para no dejarse ninguno.')
  }
  const mensajes = [...crudos.entries()].sort((a, b) => a[0] - b[0]).map(([, m]): MensajeB => {
    const p = (m.params && !Array.isArray(m.params) ? m.params : {}) as Fila
    return { id: texto(m.id), autor: texto(m.author_id), nombre: nombres.get(texto(m.author_id)) ?? '', texto: sinMarcas(m.text), at: texto(m.date), borrado: p.IS_DELETED === 'Y',
      discos: lista(p.FILE_ID).map(texto).filter((x) => /^\d+$/.test(x)), responde: texto(p.REPLY_ID) || null }
  })
  return { mensajes, desde: entero ? 0 : Math.min(...crudos.keys()), ultimo: Math.max(0, ...crudos.keys()) }
}

export interface Movida { id: string; at: string; abierta: boolean; creador: string }
const PIDE_LISTA = ['ID', 'ACTIVITY_DATE', 'STATUS', 'CREATED_BY']
const movidas = (r: unknown): Movida[] => (lista((r as { tasks?: unknown } | null)?.tasks) as Fila[]).filter((x) => /^\d+$/.test(texto(x.id)))
  .map((x) => ({ id: texto(x.id), at: texto(x.activityDate), abierta: !['5', '7'].includes(texto(x.status)), creador: texto(x.createdBy) }))

/** Las tareas con actividad en el último cuarto de hora (cambios y mensajes), y cuándo. Como mucho, las 200 más recientes. */
export async function lasQueSeHanMovido(c: Bitrix, ahora: number): Promise<Movida[]> {
  const salida: Movida[] = []
  for (let start = 0; start < 200; start += 50) {
    const r = await c.pedir('tasks.task.list', { order: { ACTIVITY_DATE: 'desc' }, filter: { '>=ACTIVITY_DATE': new Date(ahora - 15 * 60_000).toISOString() }, select: PIDE_LISTA, start })
    const tareas = movidas(r)
    salida.push(...tareas.filter((x) => Number.isFinite(Date.parse(x.at))))
    if (tareas.length < 50) break
  }
  return salida
}

/** Las creadas en los tres últimos días (nunca antes de encenderlo), por si una vuelta se perdió. Como mucho, las 50 últimas. */
export async function lasNuevas(c: Bitrix, ahora: number, desde: number): Promise<Movida[]> {
  return movidas(await c.pedir('tasks.task.list', { order: { ID: 'desc' }, filter: { '>=CREATED_DATE': new Date(Math.max(desde, ahora - 3 * 86_400_000)).toISOString() }, select: PIDE_LISTA, start: 0 }))
}

/**
 * De lo visto en Bitrix24, lo que hay que traer: abierto y desconocido aquí. Una reabierta también. Si hay una nuestra creándose allí sin
 * número todavía, las que firma el dueño de la clave esperan: podría ser esa. Se turnan, para que una que falle no tape a las demás.
 */
export function lasQueFaltan(vistas: Movida[], conocidas: ReadonlySet<string>, creandose: boolean, yo: string, ahora: number, cuantas: number): string[] {
  const ids = [...new Set(vistas.filter((x) => x.abierta && !conocidas.has(x.id) && !(creandose && x.creador === yo)).map((x) => x.id))].sort((a, b) => Number(a) - Number(b))
  const desde = ids.length > cuantas ? (Math.floor(ahora / 60_000) * cuantas) % ids.length : 0
  return [...ids.slice(desde), ...ids.slice(0, desde)].slice(0, cuantas)
}

export async function copiar(b: BaseSumied, c: Bitrix, ahora: () => number, hayTiempo: () => boolean): Promise<Hecho> {
  const s = await b.leer()
  const hecho: Hecho = { aBitrix: 0, aSumied: 0, fallos: [], aMedias: false }
  /** Un fallo en una cosa no deja sin copiar las demás; se dice y se vuelve a intentar. */
  const intentar = async (f: () => Promise<void>) => {
    if (!hayTiempo()) { hecho.aMedias = true; return }
    try { await f() } catch (e) { hecho.fallos.push(e instanceof Error ? e.message : String(e)) }
  }
  const nota = (t: string) => b.aplicar({ que: 'nota', texto: t })
  const usuarioDe = (bitrix: string) => s.personas.find((p) => p.bitrix_id === bitrix)?.user_id ?? null
  const bitrixDe = (usuario: string | null) => (usuario ? s.personas.find((p) => p.user_id === usuario)?.bitrix_id ?? null : null)
  const nombreB = (bitrix: string) => s.personas.find((p) => p.bitrix_id === bitrix)?.nombre ?? 'otra persona'

  const yo = texto((await c.pedir('profile') as Fila | null)?.ID)
  if (!c.permitido.gente.has(yo)) throw new Error('La clave de tareas de Bitrix24 es de alguien que no participa en la tarea: no se copia nada.')

  // ── La tarea ──
  const base: Record<string, Lados> = { ...s.espejo.base }
  /** Quien la lleva en Bitrix24, cuando ya se ha leído. */
  let responsableB = ''
  /** De alguien sin usuario, quién se ha dicho que lleva sus tareas en Sumied. */
  const llevaDe = (bitrix: string) => (usuarioDe(bitrix) ? null : s.personas.find((p) => p.bitrix_id === bitrix)?.lleva ?? null)
  const enB = (k: Campo): string => {
    const t = s.tarea
    if (k === 'titulo') return alla(t.titulo)
    if (k === 'detalle') return alla(t.detalle)
    if (k === 'estado') return ESTADO_A_B[t.estado] ?? '2'
    if (k === 'prioridad') return PRIORIDAD_A_B[t.prioridad] ?? '1'
    if (k === 'vence_at') return alMinuto(t.vence_at)
    // Aquí la lleva quien se ha dicho por él: allí sigue siendo suya, y no se le manda nada.
    if (responsableB && t.responsable_id && t.responsable_id === llevaDe(responsableB)) return responsableB
    return bitrixDe(t.responsable_id) ?? ''
  }
  /** Lo que se manda, tal cual está en Sumied; `enB` es como se lee después. */
  const paraB = (k: Campo): unknown => (k === 'titulo' ? sinLlamar(s.tarea.titulo) : k === 'detalle' ? sinLlamar(s.tarea.detalle) : enB(k))
  const deS = (k: Campo): unknown => s.tarea[k]

  if (!s.espejo.bitrix_id) {
    const buscar = async () => {
      const r = await c.pedir('tasks.task.list', { filter: { '=TITLE': sinLlamar(s.tarea.titulo), CREATED_BY: yo, '>=CREATED_DATE': new Date(Date.parse(s.espejo.creando_at!) - 60_000).toISOString() }, select: ['ID', 'TITLE'] }) as { tasks?: unknown } | null
      return (lista(r?.tasks) as Fila[]).filter((t) => sinMarcas(t.title) === enB('titulo')).map((t) => texto(t.id))
    }
    // La vuelta anterior se cortó creándola: antes de crear otra, se mira si está.
    const halladas = s.espejo.creando_at ? await buscar() : []
    let id = halladas[0] ?? ''
    if (!id) {
      const responsable = bitrixDe(s.tarea.responsable_id)
      if (!responsable) throw new Error('Quien lleva la tarea en Sumied no está entre la gente de la copia: no se crea en Bitrix24.')
      await b.espejo({ creando_at: new Date(ahora()).toISOString() })
      const r = await c.pedir('tasks.task.add', { fields: {
        TITLE: paraB('titulo'), DESCRIPTION: paraB('detalle'), RESPONSIBLE_ID: Number(responsable), PRIORITY: enB('prioridad'), ALLOW_CHANGE_DEADLINE: 'Y',
        ...(enB('vence_at') ? { DEADLINE: enB('vence_at') } : {}),
        ...(s.espejo.madre ? { PARENT_ID: Number(s.espejo.madre) } : {}),
        ACCOMPLICES: s.espejo.gente.filter((g) => g !== yo && g !== responsable).map(Number),
      } }) as { task?: Fila } | null
      id = texto(r?.task?.id)
    }
    if (!/^\d+$/.test(id)) throw new Error('Bitrix24 no ha dicho el número de la tarea nueva: en la próxima vuelta se busca antes de crear otra.')
    for (const k of CAMPOS) base[k] = k === 'estado' ? { s: 'pendiente', b: '2' } : { s: deS(k), b: enB(k) }
    await b.espejo({ bitrix_id: id, base })
    s.espejo.bitrix_id = id
    hecho.aBitrix++
  }
  const tarea = s.espejo.bitrix_id!
  c.permitido.tarea = tarea

  const t = (await c.pedir('tasks.task.get', { taskId: Number(tarea), select: PIDE }) as { task?: Fila } | null)?.task
  if (!t || texto(t.id) !== tarea) throw new Error('La tarea ya no está en Bitrix24, o la clave no la ve. En Sumied no se ha tocado nada.')
  // Quien la lleva allí participa en ella: en una copia abierta, entra.
  if (s.espejo.abierta && /^[1-9]\d*$/.test(texto(t.responsibleId)) && !c.permitido.gente.has(texto(t.responsibleId))) {
    const x = await b.sumar(texto(t.responsibleId))
    s.espejo.gente = x.gente; s.personas = x.personas
    c.permitido.gente = new Set(x.gente)
  }
  const items = lista(await c.pedir('task.checklistitem.getlist', { TASKID: Number(tarea) })) as Fila[]
  const chat = numero(t.chatId) > 0 ? texto(t.chatId) : s.espejo.chat_id
  if (chat && chat !== s.espejo.chat_id) await b.espejo({ chat_id: chat })
  c.permitido.chat = chat

  responsableB = texto(t.responsibleId)
  const enBahora: Record<Campo, string> = {
    titulo: sinMarcas(t.title), detalle: sinMarcas(t.description), estado: texto(t.status) === '1' ? '2' : texto(t.status), prioridad: texto(t.priority),
    vence_at: alMinuto(t.deadline), responsable_id: texto(t.responsibleId),
  }
  const deB = (k: Campo): unknown => {
    const v = enBahora[k]
    if (k === 'titulo') return v.slice(0, 200)
    if (k === 'estado') return ESTADO_DE_B[v] ?? s.tarea.estado
    if (k === 'prioridad') return PRIORIDAD_DE_B[v] ?? 0
    if (k === 'vence_at') return v || null
    if (k === 'responsable_id') return usuarioDe(v) ?? llevaDe(v)
    return v
  }
  const bitrixDespues = Date.parse(texto(t.changedDate)) > Date.parse(s.tarea.cambiado_at)
  /** Traída de Bitrix24 y sin copiar todavía ninguna vez. */
  const primera = !Object.keys(base).length
  if (primera) await adoptar()
  for (const k of CAMPOS) await intentar(async () => {
    const de = base[k] ?? { s: deS(k), b: enB(k) }
    const enS = !igual(deS(k), de.s)
    // Sin responsable en Sumied porque aún no tenía usuario: en cuanto lo tiene, entra.
    const enBit = enBahora[k] !== de.b || (k === 'responsable_id' && !deS(k) && !!deB(k))
    if (!enS && !enBit) return
    const fijar = async (l: Lados) => { base[k] = l; await b.espejo({ base }) }
    if (enB(k) === enBahora[k] && enS) { await fijar({ s: deS(k), b: enBahora[k] }); return }
    if (enS && enBit) await nota(`Se ha cambiado ${NOMBRE[k]} a la vez en los dos sitios y vale lo de ${bitrixDespues ? 'Bitrix24' : 'Sumied'}, que es lo último.${k === 'titulo' || k === 'detalle' ? ` En el otro decía: «${corto(bitrixDespues ? texto(deS(k)) : enBahora[k], 1000)}».` : ''}`)
    if (enS && !(enBit && bitrixDespues)) {
      if (k === 'responsable_id' && !enB(k)) {
        await nota(`En Bitrix24 la sigue llevando ${nombreB(enBahora[k])}: a quien la lleva en Sumied no se le ha metido en esa tarea.`)
        await fijar({ s: deS(k), b: enBahora[k] }); return
      }
      await c.pedir('tasks.task.update', { taskId: Number(tarea), fields: { [CAMPO_B[k]]: k === 'responsable_id' ? Number(enB(k)) : paraB(k) } })
      hecho.aBitrix++
      await fijar({ s: deS(k), b: enB(k) })
      if (k === 'estado' && s.tarea.estado === 'cancelada') await avisarAlli('La tarea se ha cancelado en Sumied. Aquí queda como terminada, porque Bitrix24 no deja cancelarla.')
      return
    }
    if ((k === 'responsable_id' && !deB(k)) || (k === 'titulo' && !enBahora[k])) {
      if (k === 'responsable_id') await nota('En Bitrix24 han puesto de responsable a alguien que no puede llevarla en Sumied. En Sumied la sigue llevando la misma persona.')
      await fijar({ s: deS(k), b: enBahora[k] }); return
    }
    const nuevo = deB(k)
    if (!igual(nuevo, deS(k))) {
      const r = await b.aplicar({ que: 'tarea', autor: texto(t.changedBy), antes: { [k]: deS(k) }, cambios: { [k]: nuevo } })
      if (!r.hecho) return
      hecho.aSumied++
    }
    await fijar({ s: nuevo, b: enBahora[k] })
  })

  /** Una frase nuestra en el chat de allí. Lleva pareja para que no vuelva como si fuera un mensaje de alguien. */
  async function avisarAlli(frase: string) {
    if (!chat) return
    const par: Par = { tipo: 'comentario', sumied_id: `nota:${crypto.randomUUID()}`, bitrix_id: null, base: { b: alla(frase) }, estado: 'enviando', enviado_at: new Date(ahora()).toISOString() }
    await b.par(par)
    const id = texto(await c.pedir('im.message.add', { DIALOG_ID: `chat${chat}`, MESSAGE: sinLlamar(frase), URL_PREVIEW: 'N' }))
    if (/^\d+$/.test(id)) await b.par({ ...par, bitrix_id: id, estado: 'copiado' })
  }

  await copiarPasos()
  if (chat) await copiarConversacion(chat)
  return hecho

  /** La primera vuelta de una tarea traída. Si se corta, no hay `base` y la siguiente empieza otra vez donde se quedó. */
  async function adoptar() {
    const conPar = new Set(s.pares.map((p) => `${p.tipo}:${p.sumied_id}`))
    const cogidos = new Set(s.pares.map((p) => `${p.tipo}:${p.bitrix_id}`))
    const emparejar = async (par: Omit<Par, 'estado' | 'enviado_at'>) => {
      const p: Par = { ...par, estado: 'copiado', enviado_at: null }
      await b.par(p)
      s.pares.push(p); conPar.add(`${p.tipo}:${p.sumied_id}`); cogidos.add(`${p.tipo}:${p.bitrix_id}`)
    }
    const { pasos } = pasosConId(items)
    // Primero los que dicen lo mismo; después, si a uno se le cambió el texto, el que ocupa su sitio en la misma lista.
    for (const mismo of [true, false]) for (const ps of s.puntos.filter((p) => !conPar.has(`punto:${p.id}`))) {
      const pb = pasos.find((p) => !cogidos.has(`punto:${p.id}`) && p.lista === alla(ps.lista) && (!mismo || p.texto.slice(0, 500) === alla(ps.texto)))
      if (!pb) continue
      // `b` dice lo que habría allí si fuera igual que aquí: lo que difiera entra en esta misma vuelta.
      await emparejar({ tipo: 'punto', sumied_id: ps.id, bitrix_id: pb.id, base: { s: { texto: ps.texto, lista: ps.lista, hecho: ps.hecho },
        b: { texto: mismo ? pb.texto : alla(ps.texto), lista: pb.lista, hecho: ps.hecho } } })
    }
    // Un archivo de la tarea se trajo por su número de disco; aquí se conoce por el del adjunto.
    const porDisco = new Set(s.pares.filter((p) => p.tipo === 'archivo').map((p) => p.bitrix_id))
    for (const a of lista(t!.ufTaskWebdavFiles).map(texto).filter((x) => /^\d+$/.test(x) && !cogidos.has(`archivo:a${x}`))) {
      const o = await c.pedir('disk.attachedObject.get', { id: Number(a) }) as Fila | null
      if (porDisco.has(texto(o?.OBJECT_ID))) await emparejar({ tipo: 'archivo', sumied_id: `nota:a${a}`, bitrix_id: `a${a}`, base: {} })
    }
    if (chat) {
      const { mensajes } = await leerMensajes(c, chat, 0)
      // Los vacíos no se trajeron, y no son nada nuevo.
      for (const m of mensajes) if (numero(m.autor) > 0 && !m.borrado && !m.texto && !m.discos.length && !cogidos.has(`comentario:${m.id}`)) {
        await emparejar({ tipo: 'comentario', sumied_id: `nota:b${m.id}`, bitrix_id: m.id, base: { b: m.texto } })
      }
    }
    const distintos: string[] = []
    for (const k of CAMPOS) {
      if (k !== 'prioridad' && k !== 'responsable_id' && enB(k) !== enBahora[k] && !igual(deB(k), deS(k))) {
        distintos.push(`${NOMBRE[k]}${k === 'titulo' || k === 'detalle' ? ` (aquí decía: «${corto(texto(deS(k)), 1000)}»)` : ''}`)
      }
      base[k] = { s: deS(k), b: k === 'responsable_id' && !deS(k) ? enBahora[k] : enB(k) }
    }
    if (distintos.length) await nota(`Al poner la copia no coincidían ${distintos.join(', ')}. Vale lo de Bitrix24.`)
    await b.espejo({ base })
  }

  // ── Los pasos ──
  async function copiarPasos() {
    const { listas, pasos } = pasosConId(items)
    const pares = s.pares.filter((p) => p.tipo === 'punto')
    const porB = new Map(pasos.map((p) => [p.id, p]))
    const porS = new Map(s.puntos.map((p) => [p.id, p]))
    const conPareja = new Set(pares.map((p) => p.bitrix_id).filter(Boolean))
    const vivos = pares.filter((p) => p.estado === 'copiado' && porS.has(p.sumied_id))
    if (vivos.length > 2 && !vivos.some((p) => porB.has(p.bitrix_id!))) throw new Error('En Bitrix24 han desaparecido todos los pasos a la vez. Por si es un fallo de Bitrix24, en Sumied no se quita ninguno.')

    const listaEnB = async (nombre: string): Promise<string> => {
      const ya = listas.find((l) => l.nombre === alla(nombre))
      if (ya) return ya.id
      const id = texto(await c.pedir('task.checklistitem.add', { TASKID: Number(tarea), FIELDS: { TITLE: sinLlamar(nombre), PARENT_ID: 0, SORT_INDEX: listas.length } }))
      if (!/^\d+$/.test(id)) throw new Error('Bitrix24 no ha dicho el número de la lista nueva.')
      listas.push({ id, nombre: alla(nombre) })
      return id
    }
    const verS = (p: PuntoS) => ({ texto: p.texto, lista: p.lista, hecho: p.hecho })
    const verB = (p: { texto: string; lista: string; hecho: boolean }) => ({ texto: alla(p.texto), lista: alla(p.lista), hecho: p.hecho })
    const nuevosS: PuntoS[] = []
    const sueltosB = new Set(pasos.filter((p) => !conPareja.has(p.id)).map((p) => p.id))

    for (const par of pares) await intentar(async () => {
      const ps = porS.get(par.sumied_id)
      if (par.estado === 'enviando') {
        if (!ps) { await b.quitarPar('punto', par.sumied_id); return }
        // Se cortó al crearlo: si está allí sin pareja, es este.
        const suyo = pasos.find((x) => sueltosB.has(x.id) && x.texto === par.base.texto && x.lista === par.base.lista)
        if (!suyo) { if (ahora() - Date.parse(par.enviado_at!) >= REENVIAR_MS) nuevosS.push(ps); return }
        sueltosB.delete(suyo.id)
        await b.par({ ...par, bitrix_id: suyo.id, base: { s: par.base.s, b: verB(suyo) }, estado: 'copiado' })
        return
      }
      const pb = porB.get(par.bitrix_id!)
      const de = par.base as { s: ReturnType<typeof verS>; b: ReturnType<typeof verB> }
      if (!ps && !pb) { await b.quitarPar('punto', par.sumied_id); return }
      if (!ps) {
        await b.quitarPar('punto', par.sumied_id)
        // Quitado en Sumied, pero cambiado allí después de la última copia: vuelve, para no perder lo escrito.
        if (!igual(verB(pb!), de.b)) { sueltosB.add(pb!.id); return }
        await c.pedir('task.checklistitem.delete', { TASKID: Number(tarea), ITEMID: Number(pb!.id) })
        hecho.aBitrix++; return
      }
      if (!pb) {
        if (!igual(verS(ps), de.s)) { await b.quitarPar('punto', par.sumied_id); nuevosS.push(ps); return }
        if ((await b.aplicar({ que: 'punto_borrar', sumied_id: ps.id, autor: texto(t!.changedBy), antes: verS(ps) })).hecho) hecho.aSumied++
        return
      }
      // `nueva` es como queda todo; `firme`, solo lo que ya está hecho: lo de Bitrix24 no se da por copiado hasta que entra en Sumied.
      const nueva = { s: { ...de.s }, b: { ...de.b } }
      const firme = { s: { ...de.s }, b: { ...de.b } }
      const queda = (k: string, vS: unknown, vB: unknown, ya: boolean) => { for (const x of ya ? [nueva, firme] : [nueva]) { Object.assign(x.s, { [k]: vS }); Object.assign(x.b, { [k]: vB }) } }
      const aS: Fila = {}
      const vs = verS(ps); const vb = verB(pb)
      for (const k of ['texto', 'lista', 'hecho'] as const) {
        const cs = vs[k] !== de.s[k]; const cb = vb[k] !== de.b[k]
        if (!cs && !cb) continue
        if (verB(vs)[k] === vb[k]) { queda(k, vs[k], vb[k], true); continue }
        if (cs) {
          if (cb) await nota(`El paso «${corto(vs.texto)}» se ha cambiado a la vez en los dos sitios y vale lo de Sumied. En Bitrix24 decía: «${corto(texto(vb[k]), 500)}».`)
          const q = { TASKID: Number(tarea), ITEMID: Number(pb.id) }
          if (k === 'hecho') await c.pedir(vs.hecho ? 'task.checklistitem.complete' : 'task.checklistitem.renew', q)
          else if (k === 'texto') await c.pedir('task.checklistitem.update', { ...q, FIELDS: { TITLE: sinLlamar(ps.texto) } })
          else await c.pedir('task.checklistitem.update', { ...q, FIELDS: { PARENT_ID: Number(await listaEnB(ps.lista)) } })
          hecho.aBitrix++
          queda(k, vs[k], verB(vs)[k], true)
          await b.par({ ...par, base: firme })
        } else {
          aS[k] = k === 'texto' ? pb.texto.slice(0, 500) : vb[k]
          queda(k, aS[k], vb[k], false)
        }
      }
      if (Object.keys(aS).length) {
        const r = await b.aplicar({ que: 'punto', sumied_id: ps.id, autor: pb.autor, antes: vs, cambios: aS, base: nueva })
        if (r.hecho) hecho.aSumied++
      } else if (!igual(nueva, de)) await b.par({ ...par, base: nueva })
    })

    const conocidos = new Set(pares.map((p) => p.sumied_id))
    for (const ps of [...nuevosS, ...s.puntos.filter((p) => !conocidos.has(p.id))]) await intentar(async () => {
      const padre = await listaEnB(ps.lista)
      const par: Par = { tipo: 'punto', sumied_id: ps.id, bitrix_id: null, estado: 'enviando', enviado_at: new Date(ahora()).toISOString(), base: { ...verB(ps), s: verS(ps) } }
      await b.par(par)
      const id = texto(await c.pedir('task.checklistitem.add', { TASKID: Number(tarea), FIELDS: { TITLE: sinLlamar(ps.texto), PARENT_ID: Number(padre), IS_COMPLETE: ps.hecho ? 'Y' : 'N',
        SORT_INDEX: s.puntos.filter((x) => x.lista === ps.lista).findIndex((x) => x.id === ps.id) } }))
      if (!/^\d+$/.test(id)) throw new Error('Bitrix24 no ha dicho el número de un paso nuevo.')
      await b.par({ ...par, bitrix_id: id, estado: 'copiado', base: { s: verS(ps), b: verB(ps) } })
      hecho.aBitrix++
    })
    for (const pb of pasos.filter((p) => sueltosB.has(p.id))) await intentar(async () => {
      const vs = { texto: pb.texto.slice(0, 500), lista: pb.lista, hecho: pb.hecho }
      if ((await b.aplicar({ que: 'punto_nuevo', bitrix_id: pb.id, autor: pb.autor, ...vs, base: { s: vs, b: verB(pb) } })).hecho) hecho.aSumied++
    })
  }

  // ── La conversación y los archivos ──
  async function copiarConversacion(chatId: string) {
    const { mensajes, desde, ultimo } = await leerMensajes(c, chatId, s.espejo.leido_hasta)
    const fallosAntes = hecho.fallos.length
    const comentarios = new Map(s.pares.filter((p) => p.tipo === 'comentario' && p.bitrix_id).map((p) => [p.bitrix_id!, p]))
    const archivos = new Map(s.pares.filter((p) => p.tipo === 'archivo' && p.bitrix_id).map((p) => [p.bitrix_id!, p]))
    for (const p of comentarios.keys()) c.permitido.mensajes.add(p)
    for (const p of archivos.keys()) if (p.startsWith('m')) c.permitido.mensajes.add(p.slice(1))
    const porB = new Map(mensajes.map((m) => [m.id, m]))
    const vivos = [...comentarios.values()].filter((p) => p.estado === 'copiado' && numero(p.bitrix_id) >= desde)
    if (vivos.length > 2 && !mensajes.length) throw new Error('En Bitrix24 han desaparecido todos los mensajes a la vez. Por si es un fallo de Bitrix24, en Sumied no se borra ninguno.')
    const comS = new Map(s.comentarios.map((x) => [x.id, x]))
    const arcS = new Map(s.archivos.map((x) => [x.id, x]))
    const cabecera = (autorId: string | null, nombre: string) => (bitrixDe(autorId) === yo ? '' : `${nombre}, desde Sumied`)
    const conCabecera = (cab: string, x: string) => (cab ? `[b]${cab}[/b]\n${sinLlamar(x)}` : sinLlamar(x)).slice(0, 19_900)
    const sinCabecera = (cab: unknown, x: string) => (cab && x.startsWith(`${cab}\n`) ? x.slice(texto(cab).length + 1) : x)
    const enviando = (tipo: Par['tipo']) => s.pares.filter((p) => p.tipo === tipo && p.estado === 'enviando')
    /** Lo que se cortó a medias: si el mensaje está allí, es este. */
    const adoptar = async (m: MensajeB): Promise<boolean> => {
      if (m.autor !== yo || m.borrado) return false
      const arc = enviando('archivo').find((p) => !p.bitrix_id && p.base.disco && m.discos.includes(texto(p.base.disco)))
      const com = arc ? undefined : enviando('comentario').find((p) => !p.bitrix_id && p.base.b === m.texto && Date.parse(m.at) >= Date.parse(p.enviado_at!) - 60_000)
      const par = arc ?? com
      if (!par) return false
      Object.assign(par, { bitrix_id: arc ? `m${m.id}` : m.id, estado: 'copiado' })
      await b.par(par)
      ;(arc ? archivos : comentarios).set(par.bitrix_id!, par)
      c.permitido.mensajes.add(m.id)
      return true
    }
    /** Lo que Bitrix24 no deja cambiar (no es nuestro o ha pasado el plazo), se cuenta en el chat en vez de perderse. */
    const oContarlo = async (f: () => Promise<unknown>, frase: string) => {
      try { await f() } catch (e) { if (!(e instanceof NoDeja)) throw e; await avisarAlli(frase) }
    }
    const traerArchivos = async (claves: { clave: string; disco: string }[], autor: string, comentario: string | null) => {
      for (const { clave, disco } of claves) await intentar(async () => {
        if (archivos.has(clave)) return
        const a = await b.traer(disco)
        if (!a) {
          await nota('Hay un archivo en Bitrix24 que no se ha podido copiar: pesa más de 25 MB o Bitrix24 no lo deja bajar. Sigue allí.')
          const par: Par = { tipo: 'archivo', sumied_id: `nota:${clave}`, bitrix_id: clave, base: {}, estado: 'copiado', enviado_at: null }
          await b.par(par); archivos.set(clave, par); return
        }
        const r = await b.aplicar({ que: 'archivo_nuevo', bitrix_id: clave, autor, comentario_id: comentario, ruta: a.ruta, nombre: a.nombre, tipo_mime: a.tipo, bytes: a.bytes })
        if (r.hecho) hecho.aSumied++
      })
    }

    // Lo de allí, de lo más viejo a lo más nuevo.
    for (const m of mensajes) await intentar(async () => {
      if (numero(m.autor) <= 0) return
      const deArchivo = archivos.get(`m${m.id}`)
      if (deArchivo) {
        if (m.borrado && deArchivo.estado === 'copiado') { if ((await b.aplicar({ que: 'archivo_borrar', sumied_id: deArchivo.sumied_id, bitrix_id: deArchivo.bitrix_id })).hecho) hecho.aSumied++ }
        return
      }
      let par = comentarios.get(m.id)
      if (!par) {
        if (m.borrado || await adoptar(m)) return
        const cuerpo = m.texto || (m.discos.length ? 'Archivo adjunto' : '(Mensaje sin texto: se ve en Bitrix24)')
        const r = await b.aplicar({ que: 'comentario_nuevo', bitrix_id: m.id, autor: m.autor, nombre: m.nombre, texto: cuerpo, at: m.at,
          respuesta_a: m.responde ? comentarios.get(m.responde)?.sumied_id.replace(/^nota:.*/, '') || null : null, base: { s: cuerpo.slice(0, 20_000), b: m.texto } })
        if (!r.id) return
        hecho.aSumied++
        par = { tipo: 'comentario', sumied_id: r.id, bitrix_id: m.id, base: { s: cuerpo.slice(0, 20_000), b: m.texto }, estado: 'copiado', enviado_at: null }
        comentarios.set(m.id, par)
        comS.set(r.id, { id: r.id, autor_id: usuarioDe(m.autor), autor: m.nombre, texto: texto(par.base.s), respuesta_a: null, borrado: false })
      }
      if (par.estado !== 'copiado' || par.sumied_id.startsWith('nota:')) return
      const cs = comS.get(par.sumied_id)
      if (!cs) return
      if (m.borrado) { await borrarEnS(par, cs); return }
      if (cs.borrado) {
        await oContarlo(() => c.pedir('im.message.delete', { MESSAGE_ID: Number(m.id) }), `${cs.autor} ha borrado en Sumied el mensaje: «${corto(sinCabecera(par!.base.cab, m.texto))}»`)
        await b.par({ ...par, estado: 'borrado' }); hecho.aBitrix++; return
      }
      if (cs.texto !== par.base.s) {
        if (m.texto !== par.base.b) await nota(`Un mensaje se ha cambiado a la vez en los dos sitios y vale lo de Sumied. En Bitrix24 decía: «${corto(sinCabecera(par.base.cab, m.texto), 1000)}».`)
        const nuevo = conCabecera(texto(par.base.cab), cs.texto)
        let queda = sinMarcas(nuevo)
        try { await c.pedir('im.message.update', { MESSAGE_ID: Number(m.id), MESSAGE: nuevo, URL_PREVIEW: 'N' }) } catch (e) {
          if (!(e instanceof NoDeja)) throw e
          queda = m.texto
          await avisarAlli(`${cs.autor} ha cambiado en Sumied un mensaje. Ahora dice:\n${cs.texto}`)
        }
        await b.par({ ...par, base: { ...par.base, s: cs.texto, b: queda } }); hecho.aBitrix++
      } else if (m.texto !== par.base.b) {
        const nuevo = (sinCabecera(par.base.cab, m.texto) || cs.texto).slice(0, 20_000)
        const nueva = { ...par.base, s: nuevo, b: m.texto }
        if (nuevo === cs.texto) await b.par({ ...par, base: nueva })
        else if ((await b.aplicar({ que: 'comentario', sumied_id: cs.id, antes: { texto: cs.texto }, cambios: { texto: nuevo }, base: nueva })).hecho) hecho.aSumied++
      }
      if (m.discos.length) await traerArchivos(m.discos.map((d) => ({ clave: d, disco: d })), m.autor, par.sumied_id)
    })
    async function borrarEnS(par: Par, cs: ComentarioS) {
      if (!cs.borrado) { if ((await b.aplicar({ que: 'comentario_borrar', sumied_id: cs.id, antes: { texto: cs.texto } })).hecho) hecho.aSumied++ }
      else await b.par({ ...par, estado: 'borrado' })
      for (const a of s.archivos.filter((x) => x.comentario_id === cs.id && !x.borrado)) {
        const pa = s.pares.find((p) => p.tipo === 'archivo' && p.sumied_id === a.id && p.estado === 'copiado')
        if (pa && !pa.bitrix_id!.startsWith('m')) await b.aplicar({ que: 'archivo_borrar', sumied_id: a.id, bitrix_id: pa.bitrix_id })
      }
    }
    // Los que han desaparecido del todo, dentro de lo que se ha leído.
    for (const p of vivos) if (!porB.has(p.bitrix_id!) && !p.sumied_id.startsWith('nota:')) await intentar(async () => { const cs = comS.get(p.sumied_id); if (cs) await borrarEnS(p, cs) })

    // Los archivos puestos en la tarea o en un paso de allí, sin mensaje.
    const adjuntos = lista(t!.ufTaskWebdavFiles).map(texto).filter((x) => /^\d+$/.test(x))
    for (const a of adjuntos) if (!archivos.has(`a${a}`)) await intentar(async () => {
      const o = await c.pedir('disk.attachedObject.get', { id: Number(a) }) as Fila | null
      await traerArchivos([{ clave: `a${a}`, disco: texto(o?.OBJECT_ID) }], texto(o?.CREATED_BY), null)
    })
    for (const i of items) for (const a of lista(i.ATTACHMENTS) as Fila[]) if (a.FILE_ID) await traerArchivos([{ clave: texto(a.FILE_ID), disco: texto(a.FILE_ID) }], texto(i.CREATED_BY), null)
    for (const [clave, p] of archivos) if (clave.startsWith('a') && p.estado === 'copiado' && !adjuntos.includes(clave.slice(1)) && !p.sumied_id.startsWith('nota:')) await intentar(async () => {
      if ((await b.aplicar({ que: 'archivo_borrar', sumied_id: p.sumied_id, bitrix_id: clave })).hecho) hecho.aSumied++
    })

    // Lo de Sumied, en su orden. Un envío que no contestó se repite solo si ha pasado un rato y allí no está.
    const parDe = (tipo: Par['tipo'], id: string) => s.pares.find((p) => p.tipo === tipo && p.sumied_id === id)
    const espera = (p: Par | undefined) => !!p && (p.estado !== 'enviando' || ahora() - Date.parse(p.enviado_at!) < REENVIAR_MS)
    for (const x of s.comentarios) {
      if (x.borrado || espera(parDe('comentario', x.id))) continue
      await intentar(async () => {
        const cab = cabecera(x.autor_id, x.autor)
        const cuerpo = conCabecera(cab, x.texto)
        const par: Par = { tipo: 'comentario', sumied_id: x.id, bitrix_id: null, estado: 'enviando', enviado_at: new Date(ahora()).toISOString(), base: { s: x.texto, b: sinMarcas(cuerpo), cab } }
        await b.par(par)
        const responde = x.respuesta_a ? [...comentarios.values()].find((p) => p.sumied_id === x.respuesta_a && p.estado === 'copiado')?.bitrix_id : null
        const id = texto(await c.pedir('im.message.add', { DIALOG_ID: `chat${chatId}`, MESSAGE: cuerpo, URL_PREVIEW: 'N', ...(responde ? { REPLY_ID: Number(responde) } : {}) }))
        if (!/^\d+$/.test(id)) throw new Error('Bitrix24 no ha dicho el número de un mensaje: antes de repetirlo se busca allí.')
        Object.assign(par, { bitrix_id: id, estado: 'copiado' })
        await b.par(par); comentarios.set(id, par); hecho.aBitrix++
      })
    }
    for (const x of s.archivos) {
      const ya = parDe('archivo', x.id)
      if (x.borrado) {
        if (ya?.estado !== 'copiado') continue
        await intentar(async () => {
          const frase = `${x.autor} ha quitado en Sumied el archivo «${x.nombre}».`
          if (ya.bitrix_id!.startsWith('m')) { if (!porB.get(ya.bitrix_id!.slice(1))?.borrado) await oContarlo(() => c.pedir('im.message.delete', { MESSAGE_ID: Number(ya.bitrix_id!.slice(1)) }), frase) }
          else if (!comS.get(x.comentario_id ?? '')?.borrado) await avisarAlli(frase)
          await b.par({ ...ya, estado: 'borrado' }); hecho.aBitrix++
        })
        continue
      }
      if (espera(ya)) continue
      await intentar(async () => {
        if (!c.permitido.carpeta) c.permitido.carpeta = texto((await c.pedir('im.disk.folder.get', { CHAT_ID: Number(chatId) }) as Fila | null)?.ID) || null
        const bytes = await b.bajar(x.ruta)
        let disco = texto(ya?.base.disco)
        if (!disco) {
          const f = await c.pedir('disk.folder.uploadfile', { id: Number(c.permitido.carpeta), data: { NAME: x.nombre }, fileContent: [x.nombre, aBase64(bytes)], generateUniqueName: true }) as Fila | null
          disco = texto(f?.ID)
        }
        if (!/^\d+$/.test(disco)) throw new Error('Bitrix24 no ha dicho el número de un archivo.')
        const par: Par = { tipo: 'archivo', sumied_id: x.id, bitrix_id: null, estado: 'enviando', enviado_at: new Date(ahora()).toISOString(), base: { disco } }
        await b.par(par)
        const cab = cabecera(x.subido_por, x.autor)
        const r = await c.pedir('im.disk.file.commit', { CHAT_ID: Number(chatId), UPLOAD_ID: Number(disco), ...(cab ? { MESSAGE: `[b]${cab}[/b]` } : {}) }) as Fila | null
        const id = texto(r?.MESSAGE_ID)
        if (!/^\d+$/.test(id)) throw new Error('Bitrix24 no ha dicho en qué mensaje va un archivo: antes de repetirlo se busca allí.')
        Object.assign(par, { bitrix_id: `m${id}`, estado: 'copiado' })
        await b.par(par); hecho.aBitrix++
      })
    }
    if (hecho.fallos.length === fallosAntes && !hecho.aMedias && ultimo > s.espejo.leido_hasta) await b.espejo({ leido_hasta: ultimo })
  }
}

export function aBase64(b: Uint8Array): string {
  let t = ''
  for (let i = 0; i < b.length; i += 32_768) t += String.fromCharCode(...b.subarray(i, i + 32_768))
  return btoa(t)
}
