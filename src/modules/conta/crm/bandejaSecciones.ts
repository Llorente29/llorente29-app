// src/modules/conta/crm/bandejaSecciones.ts
//
// MSJ2 · Las secciones de «Mensajes» y quién lleva cada conversación (tests/unit/modules/conta/crm/bandejaSecciones.test.ts).
// Una conversación está en UNA sección y la lleva UNA persona (o nadie): por eso las cifras de la columna suman y la de lo elegido es
// siempre la de la lista. Qué espera respuesta no se decide aquí: lo dice mensajesGrupo.ts.
import { grupoDe, NOMBRE_GRUPO, type GrupoMensaje, type Grupos } from '@/modules/conta/crm/mensajesGrupo'
import { encaja, quienLleva, seLlevaFuera, type FiltroCanal } from '@/modules/conta/crm/bandejaModelo'
import type { FilaBandeja } from '@/modules/conta/crm/canal'

export type SeccionDe = GrupoMensaje | 'contestadas' | 'bitrix' | 'cerradas'
export type Seccion = SeccionDe | 'abiertas'
export const PENDIENTES: GrupoMensaje[] = ['espera', 'documentos', 'gracias', 'organismo', 'aviso', 'antiguos']
export const NOMBRE_SECCION: Record<Seccion, string> = {
  ...NOMBRE_GRUPO, contestadas: 'Contestadas', bitrix: 'En Bitrix', abiertas: 'Todas las abiertas', cerradas: 'Cerradas',
}

export function seccionDe(c: FilaBandeja, grupos: Grupos | null | undefined, ahora: Date = new Date()): SeccionDe {
  if (c.estado === 'cerrada') return 'cerradas'
  return grupoDe(c, grupos, ahora) ?? (seLlevaFuera(c) ? 'bitrix' : 'contestadas')
}

/** 'todos', 'nadie', 'bitrix' (se lleva allí, tenga o no responsable aquí: es la misma cifra que su sección) o el id de una persona. */
export type Quien = string
export const lleva = (c: FilaBandeja): Quien => seLlevaFuera(c) ? 'bitrix' : quienLleva(c) ?? 'nadie'

export interface Filtro {
  seccion: Seccion; quien: Quien; canal: FiltroCanal; busca: string
  sinLeer: boolean; adjuntos: boolean; sinFicha: boolean; etiqueta: string | null; cola: string | null
}
export interface Apoyo { grupos: Grupos | null | undefined; noLeida: (c: FilaBandeja) => boolean; colaDe: (id: string) => string | null; ahora?: Date }

const enSeccion = (s: SeccionDe, f: Seccion) => (f === 'abiertas' ? s !== 'cerradas' : s === f)

/** La lista y las cifras, de la misma pasada: cada cifra es lo que saldría en la lista al pulsarla, con el resto de filtros puestos. */
export function repasar(lista: readonly FilaBandeja[], f: Filtro, a: Apoyo) {
  const secciones = Object.fromEntries(Object.keys(NOMBRE_SECCION).map((k) => [k, 0])) as Record<Seccion, number>
  const personas = new Map<Quien, number>([['todos', 0]])
  const canales: Record<FiltroCanal, number> = { todo: 0, correo: 0, whatsapp: 0, web: 0 }
  const filas: FilaBandeja[] = []
  for (const c of lista) {
    if ((f.sinLeer && !a.noLeida(c)) || (f.adjuntos && !c.adjuntos) || (f.sinFicha && c.registro_id) || (f.etiqueta && !(c.etiquetas ?? []).includes(f.etiqueta))
      || (f.cola && a.colaDe(c.id) !== f.cola) || !encaja(c, f.busca)) continue
    const s = seccionDe(c, a.grupos, a.ahora), q = lleva(c)
    const deSeccion = enSeccion(s, f.seccion), deQuien = f.quien === 'todos' || q === f.quien, deCanal = f.canal === 'todo' || c.canal === f.canal
    if (deQuien && deCanal) { secciones[s]++; if (s !== 'cerradas') secciones.abiertas++ }
    if (deSeccion && deCanal) { personas.set('todos', personas.get('todos')! + 1); personas.set(q, (personas.get(q) ?? 0) + 1) }
    if (deSeccion && deQuien) { canales.todo++; canales[c.canal]++ }
    if (deSeccion && deQuien && deCanal) filas.push(c)
  }
  const entro = (c: FilaBandeja) => Date.parse(c.ultima_entrada_at ?? '') || 0, ultimo = (c: FilaBandeja) => Date.parse(c.ultimo_at ?? c.ultima_entrada_at ?? '') || 0
  // Lo pendiente, lo que más espera primero; lo demás, lo último primero.
  const pendiente = (PENDIENTES as Seccion[]).includes(f.seccion)
  filas.sort((x, y) => (pendiente ? entro(x) - entro(y) : ultimo(y) - ultimo(x)))
  return { filas, secciones, personas, canales, sinContestar: PENDIENTES.reduce((n, g) => n + secciones[g], 0) }
}

const MES = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', month: 'long', year: 'numeric' })
/** Los tramos de la lista: cuánto llevan esperando; los antiguos, por mes. Solo de lo pendiente. */
export function tramos(filas: readonly FilaBandeja[], seccion: Seccion, ahora: Date = new Date()): { nombre: string; filas: FilaBandeja[] }[] {
  if (!(PENDIENTES as Seccion[]).includes(seccion)) return [{ nombre: '', filas: [...filas] }]
  const r = new Map<string, FilaBandeja[]>()
  for (const c of filas) {
    const t = Date.parse(c.ultima_entrada_at ?? '') || ahora.getTime(), dias = (ahora.getTime() - t) / 86_400_000
    const mes = MES.format(t).replace(' de ', ' ')
    const n = seccion === 'antiguos' ? mes[0].toUpperCase() + mes.slice(1) : dias >= 8 ? 'Más de 7 días' : dias >= 1 ? 'De 1 a 7 días' : 'Últimas 24 horas'
    r.set(n, [...(r.get(n) ?? []), c])
  }
  return [...r].map(([nombre, xs]) => ({ nombre, filas: xs }))
}
