// FD4 · El índice de la ficha y «Ver como», sin pantalla ni navegador (tests/unit/modules/conta/crm/fichaGestoriaFD4.test.ts).
// Definición §4.4: qué secciones se ven en cada área, qué sección salta cada tecla y con qué área arranca cada persona.
import type { RolFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

export type AreaVerComo = 'todo' | 'fiscal' | 'laboral' | 'cobros' | 'renta'
export const AREAS: readonly { id: AreaVerComo; etiqueta: string }[] = [
  { id: 'todo', etiqueta: 'Todo' },
  { id: 'fiscal', etiqueta: 'Fiscal y contable' },
  { id: 'laboral', etiqueta: 'Laboral' },
  { id: 'cobros', etiqueta: 'Cobros' },
  { id: 'renta', etiqueta: 'Renta' },
]
export const etiquetaArea = (a: AreaVerComo): string => AREAS.find((x) => x.id === a)?.etiqueta ?? 'Todo'
export const esArea = (v: unknown): v is AreaVerComo => AREAS.some((a) => a.id === v)

const normal = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * El área con la que arranca una persona, según su departamento o su cargo de Equipo. A COMPROBAR: la base no tiene una
 * columna de área (`conta_crm_rol.equipo` es texto libre), así que se lee por palabras. Sin pista, «Todo».
 * PROVISIONAL: estas palabras clave son el ÚNICO sitio donde se adivina el área; se sustituyen por el dato de base cuando
 * la coordinadora diseñe el área de Equipo. Si ninguna encaja, «Todo»: nunca se adivina.
 */
export function areaDeEquipo(...pistas: (string | null | undefined)[]): AreaVerComo {
  const t = normal(pistas.filter(Boolean).join(' '))
  if (!t.trim()) return 'todo'
  if (/\b(renta|irpf)\b/.test(t)) return 'renta'
  if (/(laboral|nomina|personal|rrhh|recursos humanos|seguridad social)/.test(t)) return 'laboral'
  if (/(cobro|facturacion|administracion|tesoreria|impago)/.test(t)) return 'cobros'
  if (/(fiscal|contab|impuesto|tributar|gestion)/.test(t)) return 'fiscal'
  return 'todo'
}

/** ¿Una sección con estos roles pertenece al área? «Todo» las trae todas. */
export const esDeArea = (roles: readonly RolFicha[], area: AreaVerComo): boolean => area === 'todo' || roles.includes(area)

/** Las secciones que se pintan: las del área y las que la persona ha pulsado estando atenuadas. */
export function visibles<T extends { id: string; roles: readonly RolFicha[] }>(secciones: readonly T[], area: AreaVerComo, mostradas: ReadonlySet<string>): T[] {
  return secciones.filter((s) => esDeArea(s.roles, area) || mostradas.has(s.id))
}

/** La sección que salta una tecla: 1…9 el n.º del índice, 0 «Actividad» (o la última si no está). */
export function seccionDeTecla(tecla: string, ids: readonly string[]): string | null {
  if (!/^[0-9]$/.test(tecla) || !ids.length) return null
  if (tecla === '0') return ids.includes('actividad') ? 'actividad' : ids[ids.length - 1]
  return ids[Number(tecla) - 1] ?? null
}

/** La tecla que corresponde a la sección n.º i del índice (para el título de la pestaña). */
export function teclaDe(id: string, ids: readonly string[]): string | null {
  if (id === 'actividad' && ids.length >= 10) return '0'
  const i = ids.indexOf(id)
  return i >= 0 && i < 9 ? String(i + 1) : null
}

/** `?s=<seccion>`: solo vale si la sección existe en esta ficha. */
export const seccionDeParametro = (s: string | null, ids: readonly string[]): string | null => (s && ids.includes(s) ? s : null)

/** El texto de un número en la píldora: sin número si no hay datos (regla 7: la pestaña se queda). */
export const numeroDePildora = (n: number | null | undefined): string | null => (n && n > 0 ? (n > 99 ? '99+' : String(n)) : null)
