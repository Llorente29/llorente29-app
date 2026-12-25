// FD7 · Actividad de la ficha: el modelo de los filtros (puro, sin pantalla). Regla 7: un filtro ordena y cuenta, nunca esconde
// sin que se vea: cada opción lleva su número (con los demás filtros ya aplicados) y lo activo se puede listar y quitar.
// Es la futura línea de tiempo: los tipos salen de TIPOS_ACTIVIDAD; cuando entren correos, llamadas o WhatsApp como tipos
// propios, basta una fila nueva aquí y en `clasificar` (no se construyen ahora).
import type { ClaseMomento, Momento } from '@/modules/conta/crm/clientes/ficha/modelo'

export const MADRID = 'Europe/Madrid'

/** Un tipo de momento: etiqueta del filtro, nombre en singular para el título y color de su icono. */
export interface TipoActividad { id: ClaseMomento; etiqueta: string; singular: string; color: string }

/** El orden es el de las píldoras. Un tipo nuevo (correo, llamada, WhatsApp) entra añadiendo una fila. */
export const TIPOS_ACTIVIDAD: readonly TipoActividad[] = [
  { id: 'conversacion', etiqueta: 'Mensajes', singular: 'Mensaje', color: 'verde' },
  { id: 'nota', etiqueta: 'Notas', singular: 'Nota', color: 'ambar' },
  { id: 'tarea', etiqueta: 'Tareas', singular: 'Tarea', color: 'violeta' },
  { id: 'cobro', etiqueta: 'Cobros', singular: 'Cobro', color: 'azul' },
  { id: 'documento', etiqueta: 'Documentos', singular: 'Documento', color: 'gris' },
  { id: 'crm', etiqueta: 'Bitrix24', singular: 'Bitrix24', color: 'turquesa' },
  { id: 'cambio', etiqueta: 'Cambios', singular: 'Cambio', color: 'gris' },
]

/** El tipo con el que se filtra un momento. Hoy es su clase; es el único sitio que cambia si un tipo se parte en dos. */
// Ficha v4 · PR 2: lo de los cobros (avisos de cargo, devoluciones, cargos extra: momentosDeCobro, ids «cobro:…») va a
// «Cobros» aunque sea un correo; el resto, por su clase.
export const clasificar = (m: Momento): ClaseMomento => (m.id.startsWith('cobro:') ? 'cobro' : m.clase)
/** Las pastillas que salen siempre, como en la maqueta (a cero, en tenue); Bitrix24 y Cambios, solo si tienen algo. */
export const SIEMPRE_A_LA_VISTA: readonly ClaseMomento[] = ['conversacion', 'nota', 'tarea', 'cobro', 'documento']

export type ClaveTipo = 'todo' | ClaseMomento
export interface FiltroActividad {
  tipo: ClaveTipo
  /** «AAAA-MM» en hora de Madrid, o null para todos los meses. */
  mes: string | null
  soloFijadas: boolean
  /** Lo que se escribe: busca en el título, el texto y el origen. */
  texto: string
}
export const SIN_FILTRO: FiltroActividad = { tipo: 'todo', mes: null, soloFijadas: false, texto: '' }

const minus = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const mesMadrid = (iso: string): string => new Date(iso).toLocaleDateString('sv-SE', { timeZone: MADRID }).slice(0, 7)
const esFijada = (m: Momento) => !!m.nota?.fijada

/** «diciembre 2026». */
export function tituloMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, 15, 12)).toLocaleDateString('es-ES', { timeZone: 'UTC', month: 'long', year: 'numeric' })
}

/** ¿Cumple el momento este filtro? `salvo` deja fuera una dimensión (para contar lo que daría cambiarla). */
export function cumple(m: Momento, f: FiltroActividad, salvo?: 'tipo' | 'mes' | 'fijadas'): boolean {
  if (salvo !== 'tipo' && f.tipo !== 'todo' && clasificar(m) !== f.tipo) return false
  if (salvo !== 'mes' && f.mes && mesMadrid(m.at) !== f.mes) return false
  if (salvo !== 'fijadas' && f.soloFijadas && !esFijada(m)) return false
  const q = minus(f.texto.trim())
  if (q && !minus(`${m.titulo} ${m.texto ?? ''} ${m.de ?? ''}`).includes(q)) return false
  return true
}

export const filtrar = (ms: readonly Momento[], f: FiltroActividad): Momento[] => ms.filter((m) => cumple(m, f))

export interface Cuentas { tipos: Record<ClaveTipo, number>; fijadas: number; meses: { mes: string; titulo: string; n: number }[]; total: number }

/** Los números de cada opción: lo que saldría al elegirla, con los otros filtros puestos. Los meses van del más nuevo al más viejo. */
export function cuentas(ms: readonly Momento[], f: FiltroActividad): Cuentas {
  const tipos = { todo: 0 } as Record<ClaveTipo, number>
  for (const t of TIPOS_ACTIVIDAD) tipos[t.id] = 0
  for (const m of ms) if (cumple(m, f, 'tipo')) { tipos.todo++; tipos[clasificar(m)]++ }
  const porMes = new Map<string, number>()
  for (const m of ms) if (cumple(m, f, 'mes')) porMes.set(mesMadrid(m.at), (porMes.get(mesMadrid(m.at)) ?? 0) + 1)
  const meses = [...porMes].sort((a, b) => b[0].localeCompare(a[0])).map(([mes, n]) => ({ mes, titulo: tituloMes(mes), n }))
  const fijadas = ms.filter((m) => cumple(m, f, 'fijadas') && esFijada(m)).length
  return { tipos, fijadas, meses, total: ms.length }
}

export interface Activo { clave: 'tipo' | 'mes' | 'fijadas' | 'texto'; etiqueta: string }
/** Lo que está puesto, para enseñarlo y poder quitarlo (regla 7: nada oculto sin que se vea). */
export function filtrosActivos(f: FiltroActividad): Activo[] {
  const a: Activo[] = []
  if (f.tipo !== 'todo') a.push({ clave: 'tipo', etiqueta: TIPOS_ACTIVIDAD.find((t) => t.id === f.tipo)?.etiqueta ?? f.tipo })
  if (f.mes) a.push({ clave: 'mes', etiqueta: tituloMes(f.mes) })
  if (f.soloFijadas) a.push({ clave: 'fijadas', etiqueta: 'Fijadas' })
  if (f.texto.trim()) a.push({ clave: 'texto', etiqueta: `«${f.texto.trim()}»` })
  return a
}
export const quitar = (f: FiltroActividad, clave: Activo['clave']): FiltroActividad =>
  clave === 'tipo' ? { ...f, tipo: 'todo' } : clave === 'mes' ? { ...f, mes: null } : clave === 'fijadas' ? { ...f, soloFijadas: false } : { ...f, texto: '' }

/** CRML1 · Un momento que se repite: el primero, con los demás detrás para poder verlos. */
export type MomentoJunto = Momento & { repetidos?: Momento[] }
/**
 * Los cambios iguales y seguidos del mismo día («Cambio en Bitrix24: el responsable», uno por cada ficha del cliente) van
 * en una sola línea con cuántas veces; al pulsarla salen todos (regla 7). Lo que escribe una persona nunca se junta.
 */
export function juntarRepetidos(ms: readonly Momento[]): MomentoJunto[] {
  const out: MomentoJunto[] = []
  for (const m of ms) {
    const u = out[out.length - 1]
    if (u && (m.clase === 'crm' || m.clase === 'cambio') && u.clase === m.clase && u.titulo === m.titulo && u.texto === m.texto && !m.nota && !u.nota && diaDe(u.at) === diaDe(m.at)) (u.repetidos ??= [{ ...u }]).push(m)
    else out.push({ ...m })
  }
  return out
}

/** Revisión 3 (20/12) · Un grupo de la línea de tiempo como la maqueta C · v4.2: «Esta semana», luego un mes («Noviembre»). */
export interface GrupoTiempo { clave: string; titulo: string; momentos: MomentoJunto[] }
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic']
const diaDe = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
/**
 * Los momentos (ya ordenados, el más reciente primero) en grupos: los de los últimos 7 días (Madrid) en «Esta semana»; el
 * resto, por mes («Noviembre», y con el año si no es el de hoy: «Noviembre de 2025»). Sin cabecera por día: la fecha va a la
 * derecha de cada fila (fechaDeFila).
 */
export function gruposTiempo(momentos: readonly MomentoJunto[], ahora: Date): GrupoTiempo[] {
  const hoy = diaDe(ahora.toISOString())
  const hace7 = new Date(Date.parse(`${hoy}T12:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10)
  const anio = hoy.slice(0, 4)
  const out: GrupoTiempo[] = []
  for (const m of momentos) {
    const dia = diaDe(m.at)
    const clave = dia >= hace7 ? 'semana' : dia.slice(0, 7)
    let g = out.find((x) => x.clave === clave)
    if (!g) {
      const t = clave === 'semana' ? 'Esta semana' : tituloMes(clave).replace(/ de \d{4}$/, '')
      const titulo = clave === 'semana' || clave.startsWith(anio) ? t : `${t} de ${clave.slice(0, 4)}`
      g = { clave, titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1), momentos: [] }
      out.push(g)
    }
    g.momentos.push(m)
  }
  return out
}
/** La fecha de la derecha de una fila: la hora si es de hoy; si no, «13 dic» (y el año si no es el de hoy). */
export function fechaDeFila(at: string, ahora: Date): string {
  const dia = diaDe(at)
  const hoy = diaDe(ahora.toISOString())
  if (dia === hoy) return new Date(at).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })
  const [a, mm, d] = dia.split('-').map(Number)
  return `${d} ${MESES_CORTOS[mm - 1]}${String(a) === hoy.slice(0, 4) ? '' : ` ${a}`}`
}
