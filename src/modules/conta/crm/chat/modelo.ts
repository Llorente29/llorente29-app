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
    const seguido = !abre && !!antes && antes.tipo === 'mensaje' && c.tipo === 'mensaje' && antes.autor_id === c.autor_id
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
