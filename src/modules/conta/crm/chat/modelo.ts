// src/modules/conta/crm/chat/modelo.ts
//
// CRM20 · El chat interno: lo que no necesita base ni navegador (tests/unit/modules/conta/crm/chat.test.ts).
//   · La lista por secciones, como Slack: Fijados, Departamentos, Grupos y Directos; los archivados, al final y a la
//     vista (regla 7: nunca se esconde un chat que existe). El filtro «Sin leer» / «Menciones» ordena lo que se ve, y
//     lo dice con su cifra.
//   · Los mensajes seguidos de la misma persona (menos de 5 minutos) van juntos, sin repetir cara ni nombre; la raya de
//     cada día («Hoy», «Ayer», «lunes 14 de diciembre»).
//   · Las fichas y tareas enlazadas viajan en `datos.enlaces` del comentario (conta_crm_comentario, CRM05).
import type { Comentario } from '@/modules/conta/crm/tareas/modelo'

export type TipoChat = 'directo' | 'grupo' | 'departamento'

/** Una fila de conta_crm_chats. */
export interface ChatFila {
  id: string; tipo: TipoChat; nombre: string | null; descripcion: string | null; departamento_id: string | null
  registro_id: string | null; registro_titulo: string | null; tarea_id: string | null; tarea_titulo: string | null
  otro_id: string | null; gente: string[]; soy_admin: boolean; ultimo_at: string; ultimo_texto: string | null
  ultimo_autor_id: string | null; sin_leer: number; menciones: number; fijado: boolean; silenciado: boolean
  archivado_at: string | null; creado_por: string | null
}

export type FiltroChat = 'todos' | 'sin_leer' | 'menciones'

export interface Seccion { clave: 'fijados' | 'departamento' | 'grupo' | 'directo' | 'archivados'; titulo: string; chats: ChatFila[] }

const TITULOS: Record<Seccion['clave'], string> = {
  fijados: 'Fijados', departamento: 'Departamentos', grupo: 'Grupos', directo: 'Directos', archivados: 'Archivados',
}

export const normal = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-ES').trim()

/** Si un chat casa con lo escrito: su nombre, su ficha o tarea enlazada, o el nombre de alguien de dentro. */
export function casa(c: ChatFila, texto: string, nombreDe: (u: string) => string | null): boolean {
  const q = normal(texto)
  if (!q) return true
  const donde = [c.nombre, c.registro_titulo, c.tarea_titulo, c.descripcion, ...c.gente.map((u) => nombreDe(u))]
  return donde.some((t) => !!t && normal(t).includes(q))
}

/** La lista en secciones, en el orden de la base (fijados y luego el más reciente). Las secciones vacías no salen. */
export function seccionar(chats: readonly ChatFila[], filtro: FiltroChat, texto: string, nombreDe: (u: string) => string | null): Seccion[] {
  const vale = chats.filter((c) => casa(c, texto, nombreDe)
    && (filtro === 'todos' || (filtro === 'sin_leer' ? c.sin_leer > 0 : c.menciones > 0)))
  const de = (clave: Seccion['clave'], f: (c: ChatFila) => boolean): Seccion => ({ clave, titulo: TITULOS[clave], chats: vale.filter(f) })
  return [
    de('fijados', (c) => c.fijado && !c.archivado_at),
    de('departamento', (c) => !c.fijado && !c.archivado_at && c.tipo === 'departamento'),
    de('grupo', (c) => !c.fijado && !c.archivado_at && c.tipo === 'grupo'),
    de('directo', (c) => !c.fijado && !c.archivado_at && c.tipo === 'directo'),
    de('archivados', (c) => !!c.archivado_at),
  ].filter((s) => s.chats.length > 0)
}

/** Las cifras de los filtros y del menú: chats con algo sin leer, y con alguna mención sin leer. */
export function cifras(chats: readonly ChatFila[]): { sinLeer: number; menciones: number; mensajes: number } {
  const vivos = chats.filter((c) => !c.archivado_at)
  return {
    sinLeer: vivos.filter((c) => c.sin_leer > 0).length,
    menciones: vivos.filter((c) => c.menciones > 0).length,
    // Lo que va en el menú: los mensajes sin leer de los chats que no están silenciados (las menciones, siempre).
    mensajes: vivos.reduce((n, c) => n + (c.silenciado ? c.menciones : c.sin_leer), 0),
  }
}

const DIA = 86_400_000
const madrid = (d: Date) => new Date(d.toLocaleString('en-US', { timeZone: 'Europe/Madrid' }))
const mismoDia = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** La hora de la lista: «10:42» hoy, «ayer», el día de la semana esta semana, si no «12/11». */
export function horaDeLista(iso: string, ahora = new Date()): string {
  const d = madrid(new Date(iso)); const h = madrid(ahora)
  if (mismoDia(d, h)) return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  if (mismoDia(d, new Date(h.getTime() - DIA))) return 'ayer'
  if (h.getTime() - d.getTime() < 6 * DIA) return d.toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '')
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** La raya de cada día en el hilo. */
export function etiquetaDia(iso: string, ahora = new Date()): string {
  const d = madrid(new Date(iso)); const h = madrid(ahora)
  if (mismoDia(d, h)) return 'Hoy'
  if (mismoDia(d, new Date(h.getTime() - DIA))) return 'Ayer'
  const t = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== h.getFullYear() ? { year: 'numeric' } : {}) })
  return t.charAt(0).toLocaleUpperCase('es-ES') + t.slice(1)
}

export const hora = (iso: string): string => madrid(new Date(iso)).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })

/** Un mensaje listo para pintar: si abre día y si sigue al anterior (misma persona, menos de 5 minutos). */
export interface Pieza { c: Comentario; dia: string | null; seguido: boolean }

export function enPiezas(comentarios: readonly Comentario[], ahora = new Date()): Pieza[] {
  let antes: Comentario | null = null
  let diaAntes: string | null = null
  return comentarios.map((c) => {
    const dia = etiquetaDia(c.creado_at, ahora)
    const abre = dia !== diaAntes
    const seguido = !abre && !!antes && antes.tipo === 'mensaje' && c.tipo === 'mensaje' && antes.autor_id === c.autor_id && antes.autor === c.autor
      && !c.respuesta_a && new Date(c.creado_at).getTime() - new Date(antes.creado_at).getTime() < 5 * 60_000
    antes = c; diaAntes = dia
    return { c, dia: abre ? dia : null, seguido }
  })
}

/** Una ficha o tarea enlazada en un mensaje. */
export interface Enlace { tipo: 'registro' | 'tarea'; id: string; titulo: string }

export function enlacesDe(datos: Record<string, unknown> | null | undefined): Enlace[] {
  const e = datos?.enlaces
  if (!Array.isArray(e)) return []
  return e.filter((x): x is Enlace => !!x && typeof x === 'object' && (x.tipo === 'registro' || x.tipo === 'tarea')
    && typeof x.id === 'string' && typeof x.titulo === 'string')
}

/** El título de una tarea hecha de un mensaje: su primera línea, hasta 120 letras. */
export function tituloDeTarea(texto: string): string {
  const t = texto.split('\n').map((l) => l.trim()).find(Boolean) ?? ''
  return t.length > 120 ? `${t.slice(0, 117).trimEnd()}…` : t || 'Tarea del chat'
}

/** Lo que se ve debajo del nombre en la lista: «Tú: …», «Ana: …» en grupos, o el texto solo en un directo. */
export function vistaPrevia(c: ChatFila, yo: string | null, nombreDe: (u: string) => string | null): string {
  if (!c.ultimo_texto) return c.tipo === 'departamento' ? 'Aún no hay mensajes en el departamento.' : 'Aún no hay mensajes.'
  const quien = c.ultimo_autor_id === yo ? 'Tú' : c.tipo === 'directo' ? null : (nombreDe(c.ultimo_autor_id ?? '')?.split(' ')[0] ?? null)
  return quien ? `${quien}: ${c.ultimo_texto}` : c.ultimo_texto
}

// ── CRM21 · Fase 2: hilos, encuestas y horas (guardar con recordatorio y programar envíos) ─────────────────────────

/** Una respuesta en hilo: cuelga de un mensaje (respuesta_a) y lleva datos.en_hilo. */
export const enHilo = (c: { respuesta_a: string | null; datos?: Record<string, unknown> | null }): boolean =>
  !!c.respuesta_a && c.datos?.en_hilo === true

/** Lo que sale en el chat: todo menos las respuestas en hilo (salvo las que se mandaron «también al chat»). */
export const enElChat = (c: { respuesta_a: string | null; datos?: Record<string, unknown> | null }): boolean =>
  !enHilo(c) || c.datos?.tambien_en_chat === true

/** Un hilo en la lista de un chat (conta_crm_chat_hilos). */
export interface HiloResumen { raiz_id: string; respuestas: number; gente: string[] | null; ultimo_at: string; sin_leer: number }

/** La encuesta de un mensaje (datos.encuesta), o null si no es una encuesta bien hecha. */
export interface Encuesta { pregunta: string; opciones: string[]; multiple: boolean; cerrada_at: string | null }

export function encuestaDe(datos: Record<string, unknown> | null | undefined): Encuesta | null {
  const e = datos?.encuesta as Record<string, unknown> | undefined
  if (!e || typeof e !== 'object' || !Array.isArray(e.opciones)) return null
  const opciones = e.opciones.filter((o): o is string => typeof o === 'string')
  if (opciones.length < 2 || opciones.length > 10) return null
  return {
    pregunta: typeof e.pregunta === 'string' && e.pregunta.trim() ? e.pregunta : 'Encuesta',
    opciones, multiple: e.multiple === true, cerrada_at: typeof e.cerrada_at === 'string' ? e.cerrada_at : null,
  }
}

/** Las opciones que se escriben al crear una encuesta: sin huecos, sin repetidas (da igual mayúsculas o tildes), 10 como mucho. */
export function opcionesLimpias(lista: readonly string[]): string[] {
  const vistas = new Set<string>()
  const r: string[] = []
  for (const o of lista) {
    const t = o.trim().slice(0, 120)
    if (!t || vistas.has(normal(t))) continue
    vistas.add(normal(t)); r.push(t)
  }
  return r.slice(0, 10)
}

/** Los votos de una encuesta (conta_crm_chat_encuestas). */
export interface Votos { comentario_id: string; votos: Record<string, string[]>; mias: number[] | null; votantes: number; faltan: string[] }

/** Cada opción con sus votos y su parte (para la barra), sobre las personas que han votado. */
export function recuento(enc: Encuesta, v: Votos | null | undefined): { opcion: string; votos: number; gente: string[]; parte: number; mia: boolean }[] {
  const total = v?.votantes ?? 0
  return enc.opciones.map((opcion, i) => {
    const gente = v?.votos?.[String(i)] ?? []
    return { opcion, votos: gente.length, gente, parte: total ? gente.length / total : 0, mia: !!v?.mias?.includes(i) }
  })
}

// Las horas van siempre en hora de Madrid, esté donde esté quien mira.
const FORMATO_MADRID = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
function partesMadrid(d: Date): { a: number; m: number; d: number; h: number; mi: number; dia: number } {
  const p = Object.fromEntries(FORMATO_MADRID.formatToParts(d).map((x) => [x.type, x.value]))
  const a = Number(p.year); const m = Number(p.month); const dd = Number(p.day)
  return { a, m, d: dd, h: Number(p.hour), mi: Number(p.minute), dia: new Date(Date.UTC(a, m - 1, dd)).getUTCDay() }
}

/** El instante de una fecha (AAAA-MM-DD) y hora (HH:MM) dichas en Madrid. */
export function enMadrid(fecha: string, horaMin: string): Date {
  const [a, m, d] = fecha.split('-').map(Number); const [h, mi] = horaMin.split(':').map(Number)
  const quiero = Date.UTC(a, m - 1, d, h, mi)
  let t = quiero
  for (let i = 0; i < 2; i++) {
    const p = partesMadrid(new Date(t))
    t += quiero - Date.UTC(p.a, p.m - 1, p.d, p.h, p.mi)
  }
  return new Date(t)
}

const fechaDe = (p: { a: number; m: number; d: number }) => `${p.a}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
const sumarDias = (fecha: string, n: number) => {
  const [a, m, d] = fecha.split('-').map(Number)
  const x = new Date(Date.UTC(a, m - 1, d + n))
  return fechaDe({ a: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() })
}

/** «hoy a las 17:00», «mañana a las 09:00», «el lun 15/12 a las 09:00» (como lo dice la base al confirmar). */
export function etiquetaCuando(iso: string | Date, ahora = new Date()): string {
  const d = partesMadrid(new Date(iso)); const h = partesMadrid(ahora)
  const hhmm = `${String(d.h).padStart(2, '0')}:${String(d.mi).padStart(2, '0')}`
  const hoy = fechaDe(h); const ese = fechaDe(d)
  if (ese === hoy) return `hoy a las ${hhmm}`
  if (ese === sumarDias(hoy, 1)) return `mañana a las ${hhmm}`
  const dia = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.dia]
  return `el ${dia} ${String(d.d).padStart(2, '0')}/${String(d.m).padStart(2, '0')}${d.a !== h.a ? `/${d.a}` : ''} a las ${hhmm}`
}

/** Las horas rápidas de «Guardar» y «Programar»: en 1 hora, esta tarde (si aún da tiempo), mañana a las 9 y el lunes a las 9. */
export interface HoraRapida { clave: 'hora' | 'tarde' | 'manana' | 'lunes'; etiqueta: string; at: Date }

export function horasRapidas(ahora = new Date()): HoraRapida[] {
  const h = partesMadrid(ahora); const hoy = fechaDe(h)
  const r: HoraRapida[] = []
  // En 1 hora, redondeado a los 5 minutos siguientes.
  const unaHora = new Date(Math.ceil((ahora.getTime() + 3_600_000) / 300_000) * 300_000)
  r.push({ clave: 'hora', etiqueta: `En 1 hora (${etiquetaCuando(unaHora, ahora).replace(/^hoy /, '')})`, at: unaHora })
  if (h.h < 16) r.push({ clave: 'tarde', etiqueta: 'Esta tarde a las 17:00', at: enMadrid(hoy, '17:00') })
  r.push({ clave: 'manana', etiqueta: `Mañana a las 9:00`, at: enMadrid(sumarDias(hoy, 1), '09:00') })
  // El lunes que viene (si mañana ya es lunes, el de la semana siguiente no hace falta: ya está «mañana»).
  const hasta = ((8 - h.dia) % 7) || 7
  if (hasta !== 1) r.push({ clave: 'lunes', etiqueta: `El lunes a las 9:00`, at: enMadrid(sumarDias(hoy, hasta), '09:00') })
  return r
}

/** Los días para elegir a mano (hoy y los siguientes) y las horas, de 7:00 a 22:45 cada cuarto. */
export function diasParaElegir(ahora = new Date(), n = 31): { valor: string; etiqueta: string }[] {
  const hoy = fechaDe(partesMadrid(ahora))
  return Array.from({ length: n }, (_, i) => {
    const valor = sumarDias(hoy, i)
    const et = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : enMadrid(valor, '12:00').toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' })
    return { valor, etiqueta: et.charAt(0).toLocaleUpperCase('es-ES') + et.slice(1) }
  })
}

export const HORAS_DEL_DIA: string[] = Array.from({ length: 64 }, (_, i) => `${String(7 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`)

/** Un mensaje guardado (conta_crm_chat_guardados). */
export interface Guardado {
  comentario_id: string; chat_id: string; chat: string | null; autor_id: string | null; autor: string | null; texto: string | null
  mensaje_at: string; nota: string | null; recordar_at: string | null; avisado_at: string | null; hecho_at: string | null; creado_at: string
  motivo: string | null
}

/** Un mensaje programado (conta_crm_chat_programados). */
export interface Programado {
  id: string; chat_id: string; chat: string | null; texto: string; menciones: string[]; respuesta_a: string | null; datos: Record<string, unknown>
  enviar_at: string; enviado_at: string | null; comentario_id: string | null; cancelado_at: string | null; fallo: string | null
  creado_at: string; estado: 'pendiente' | 'fallo' | 'enviado' | 'cancelado'
}

/** Las cifras de «Guardados» y «Programados» en la lista: lo pendiente (y, de lo guardado, lo que ya ha avisado). */
export function cifrasFase2(guardados: readonly Guardado[], programados: readonly Programado[]): { guardados: number; vencidos: number; programados: number; fallos: number } {
  const pend = guardados.filter((g) => !g.hecho_at)
  return {
    guardados: pend.length, vencidos: pend.filter((g) => !!g.avisado_at).length,
    programados: programados.filter((p) => p.estado === 'pendiente').length, fallos: programados.filter((p) => p.estado === 'fallo').length,
  }
}
