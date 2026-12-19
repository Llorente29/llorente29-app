// src/modules/conta/crm/equipo/organigrama.ts
//
// CRMORG3 · El organigrama del despacho (docs/conta/crm/organigrama_diseno.md §3, §4 y §14): las áreas, sus equipos con su
// jefe, la gente de cada área con su papel y su capacidad, y la carga. Núcleo puro: lo que no necesita base ni navegador
// (tests/unit/modules/conta/crm/organigrama.test.ts). Lo lee conta_crm_organigrama (20261219T1930).
//
// LA CARGA, una sola definición (§4): clientes de esa persona en esa área (vigentes + aceptados a la espera) ÷ su
// capacidad en esa área. Cabe quien queda en el 100 % o por debajo; llena = 100 %; pasada = más del 100 %.
// Las tareas NO entran en la carga.

export type Area = 'fiscal' | 'contable' | 'laboral' | 'renta' | 'general' | 'mercantil'
export type Papel = 'miembro' | 'apoyo'

/** Las seis áreas, en el orden en que se pintan (el de la maqueta). */
export const AREAS: readonly Area[] = ['fiscal', 'contable', 'laboral', 'renta', 'general', 'mercantil']

export const NOMBRE_AREA: Record<Area, string> = {
  fiscal: 'Fiscal', contable: 'Contable', laboral: 'Laboral', renta: 'Renta', general: 'General', mercantil: 'Mercantil',
}

export const esArea = (v: unknown): v is Area => typeof v === 'string' && (AREAS as readonly string[]).includes(v)

/** Una persona en un área, tal como llega de la base. */
export interface AreaDePersona {
  area: Area
  /** null: lleva clientes en el área pero aún nadie la ha puesto en ella (sin papel ni capacidad). */
  papel: Papel | null
  capacidad: number | null
  vigentes: number
  a_la_espera: number
}

export interface AusenciaCorta { tipo: string; desde: string; hasta: string; suplente: string | null }

export interface PersonaOrg {
  id: string; nombre: string | null; cargo: string | null; foto_ruta: string | null; correo: string | null
  user_id: string | null; con_usuario: boolean; usuario_desde: string | null
  departamento_id: string | null; suplente_id: string | null; bitrix_id: string | null
  areas: AreaDePersona[]
  tareas_abiertas: number
  /** Tareas apartadas para ella en la cola de su área (aún sin usuario). */
  apartadas: number
  ausencia: AusenciaCorta | null
}

export interface EquipoOrg { id: string; nombre: string; area: Area | null; padre_id: string | null; responsable_id: string | null; orden: number | null }

export interface Organigrama {
  hoy: string
  despacho: string | null
  puedo: { admin: boolean; jefe_de: Area[] }
  equipos: EquipoOrg[]
  personas: PersonaOrg[]
  colas: { area: Area | null; tareas: number }[]
}

// ── La carga ─────────────────────────────────────────────────────────────────────────────────────────────────────

export const clientesDe = (a: Pick<AreaDePersona, 'vigentes' | 'a_la_espera'>): number => a.vigentes + a.a_la_espera

/** El porcentaje de carga (entero, redondeado), o null si no tiene capacidad (apoyo, o aún sin poner). */
export function cargaDe(a: AreaDePersona): number | null {
  if (a.papel === 'apoyo' || !a.capacidad || a.capacidad <= 0) return null
  return Math.round((clientesDe(a) / a.capacidad) * 100)
}

export type Tramo = 'cabe' | 'llena' | 'pasada'

/** Llena = 100 %: ya no recibe más. Pasada = más del 100 %: solo se llega moviendo a mano. */
export function tramoDe(pct: number | null): Tramo | null {
  if (pct == null) return null
  return pct > 100 ? 'pasada' : pct >= 100 ? 'llena' : 'cabe'
}

/** Cuántos clientes más le caben antes de llegar al 100 % (0 si ya está llena o pasada; null sin capacidad). */
export function lesCaben(a: AreaDePersona): number | null {
  if (a.papel === 'apoyo' || !a.capacidad) return null
  return Math.max(0, a.capacidad - clientesDe(a))
}

/** La carga de una persona entera: la suma de sus clientes de miembro ÷ la suma de sus capacidades (para el anillo). */
export function cargaTotal(p: PersonaOrg): { clientes: number; capacidad: number; pct: number | null } {
  const conCap = p.areas.filter((a) => a.papel !== 'apoyo' && a.capacidad && a.capacidad > 0)
  const clientes = conCap.reduce((s, a) => s + clientesDe(a), 0)
  const capacidad = conCap.reduce((s, a) => s + (a.capacidad ?? 0), 0)
  return { clientes, capacidad, pct: capacidad > 0 ? Math.round((clientes / capacidad) * 100) : null }
}

// ── Las áreas, como columnas del árbol ───────────────────────────────────────────────────────────────────────────

export interface Jefe { equipo: EquipoOrg; persona: PersonaOrg | null }
export interface Columna {
  area: Area
  jefes: Jefe[]
  /** Las personas del área que no son jefas, miembros primero y el apoyo al final. */
  gente: PersonaOrg[]
  personas: number
  clientes: number
  a_la_espera: number
  cola: number
}

const porNombre = (a: PersonaOrg, b: PersonaOrg) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es')

export const areaDe = (p: PersonaOrg, area: Area): AreaDePersona | null => p.areas.find((a) => a.area === area) ?? null

/** Las columnas del árbol: una por área que tiene algo (un equipo o alguien), en el orden de AREAS. */
export function columnas(o: Organigrama): Columna[] {
  const porId = new Map(o.personas.map((p) => [p.id, p]))
  return AREAS.map((area): Columna => {
    const equipos = o.equipos.filter((e) => e.area === area)
    const jefes = equipos.map((e) => ({ equipo: e, persona: e.responsable_id ? porId.get(e.responsable_id) ?? null : null }))
    const idsJefe = new Set(jefes.map((j) => j.persona?.id).filter(Boolean))
    const enArea = o.personas.filter((p) => areaDe(p, area))
    const gente = enArea.filter((p) => !idsJefe.has(p.id)).sort((a, b) =>
      Number(areaDe(a, area)?.papel === 'apoyo') - Number(areaDe(b, area)?.papel === 'apoyo') || porNombre(a, b))
    const filas = enArea.map((p) => areaDe(p, area)!)
    // Los jefes cuentan como gente del área aunque aún no estén puestos en ella.
    const personas = new Set([...enArea.map((p) => p.id), ...jefes.map((j) => j.persona?.id).filter(Boolean)]).size
    return {
      area, jefes, gente, personas,
      clientes: filas.reduce((s, a) => s + a.vigentes, 0) + filas.reduce((s, a) => s + a.a_la_espera, 0),
      a_la_espera: filas.reduce((s, a) => s + a.a_la_espera, 0),
      cola: o.colas.find((c) => c.area === area)?.tareas ?? 0,
    }
  }).filter((c) => c.jefes.length > 0 || c.personas > 0)
}

/** Las personas que no están en ningún área (ni llevan clientes en ninguna). */
export const sinArea = (o: Organigrama): PersonaOrg[] =>
  o.personas.filter((p) => p.areas.length === 0 && !o.equipos.some((e) => e.area && e.responsable_id === p.id)).sort(porNombre)

/** El papel con el que se ve a alguien en un área. */
export function papelEn(o: Organigrama, p: PersonaOrg, area: Area): 'jefe' | Papel | null {
  if (o.equipos.some((e) => e.area === area && e.responsable_id === p.id)) return 'jefe'
  return areaDe(p, area)?.papel ?? null
}

// ── El resumen de arriba ─────────────────────────────────────────────────────────────────────────────────────────

export interface Resumen {
  personas: number; areas: number; equipos: number
  conUsuario: number; sinUsuario: PersonaOrg[]
  /** Carga media de las cargas de miembro con capacidad (sin el apoyo). */
  cargaMedia: number | null
  llenas: PersonaOrg[]; pasadas: PersonaOrg[]
  enColas: number; colas: { area: Area | null; tareas: number }[]
  clientes: number; aLaEspera: number; apartadas: number
  /** Ausencias que empiezan hoy o en los próximos 14 días, o que siguen en curso. */
  ausentes: PersonaOrg[]
}

export function resumen(o: Organigrama): Resumen {
  const cargas: number[] = []
  const llenas = new Set<PersonaOrg>(); const pasadas = new Set<PersonaOrg>()
  for (const p of o.personas) for (const a of p.areas) {
    const pct = cargaDe(a)
    if (pct == null) continue
    cargas.push(pct)
    if (tramoDe(pct) === 'llena') llenas.add(p)
    if (tramoDe(pct) === 'pasada') pasadas.add(p)
  }
  const sinUsuario = o.personas.filter((p) => !p.con_usuario).sort(porNombre)
  const limite = sumarDias(o.hoy, 14)
  const filas = o.personas.flatMap((p) => p.areas)
  return {
    personas: o.personas.length,
    areas: columnas(o).length,
    equipos: o.equipos.filter((e) => e.area).length,
    conUsuario: o.personas.length - sinUsuario.length,
    sinUsuario,
    cargaMedia: cargas.length ? Math.round(cargas.reduce((s, x) => s + x, 0) / cargas.length) : null,
    llenas: [...llenas].sort(porNombre), pasadas: [...pasadas].sort(porNombre),
    enColas: o.colas.reduce((s, c) => s + c.tareas, 0),
    colas: [...o.colas].sort((a, b) => b.tareas - a.tareas),
    clientes: filas.reduce((s, a) => s + clientesDe(a), 0),
    aLaEspera: sinUsuario.reduce((s, p) => s + p.areas.reduce((t, a) => t + a.a_la_espera, 0), 0),
    apartadas: sinUsuario.reduce((s, p) => s + p.apartadas, 0),
    ausentes: o.personas.filter((p) => p.ausencia && p.ausencia.desde <= limite).sort(porNombre),
  }
}

// ── Fechas (siempre «AAAA-MM-DD», la fecha de Madrid que da la base) ────────────────────────────────────────────

export function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** «23/12». */
export const diaMes = (iso: string): string => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const mesCorto = (iso: string): string => MESES[Number(iso.slice(5, 7)) - 1] ?? ''

/** Las iniciales del despacho para el sello de la raíz: «Despacho Ejemplo» → «DE». */
export function sello(nombre: string | null): string {
  const w = (nombre ?? '').trim().split(/\s+/).filter((x) => x.length > 2 || /^\p{Lu}/u.test(x))
  return ((w[0]?.[0] ?? '') + (w[1]?.[0] ?? '')).toLocaleUpperCase('es-ES') || '·'
}

export const nombrePila = (n: string | null): string => (n ?? '').trim().split(/\s+/)[0] ?? ''

/** «Hugo y Paula» / «Ana, Bruno y Carla». */
export function listaNombres(ns: string[]): string {
  const v = ns.filter(Boolean)
  return v.length <= 1 ? (v[0] ?? '') : `${v.slice(0, -1).join(', ')} y ${v[v.length - 1]}`
}

/** «1.204». */
export const num = (n: number): string => {
  // es-ES no agrupa los de cuatro cifras («1204»); aquí siempre: «1.204».
  const [e, d] = String(Math.abs(n)).split('.')
  return `${n < 0 ? '-' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${d ? `,${d}` : ''}`
}

/** «1 llena (Jaime Modelo)» / «2 llenas». */
export function plural(n: number, uno: string, varios: string): string {
  return `${num(n)} ${n === 1 ? uno : varios}`
}

// ── La ficha de una persona (conta_crm_organigrama_persona) ─────────────────────────────────────────────────────

export interface ClienteFicha { party_id: string; nombre: string; area: Area; a_la_espera: boolean; tareas: number }
export interface Cambio { que: 'alta' | 'usuario' | 'aceptadas' | 'area'; cuando: string; bitrix?: boolean; area?: Area; clientes?: number; por?: string | null; papel?: Papel; capacidad?: number | null }
export interface FichaPersona {
  id: string; hoy: string; lunes: string; ve_nombres: boolean
  semanas: { lunes: string; tareas: number }[]
  /** Sus abiertas que vencen después de la octava semana (las semanas solo enseñan ocho). */
  despues: number
  ritmo: number | null
  clientes: ClienteFicha[]
  ausencias: { id: string; tipo: string; desde: string; hasta: string; suplente: string | null; nota: string | null }[]
  cambios: Cambio[]
}

export type MarcaSemana = 'ahora' | 'alta' | 'fuera' | null

/** Cómo se pinta cada semana: la de ahora, la que pasa de 1,5 veces su ritmo (alta) o en la que está fuera. */
export function marcaDeSemana(f: FichaPersona, i: number): MarcaSemana {
  const s = f.semanas[i]
  if (!s) return null
  const fin = sumarDias(s.lunes, 6)
  if (f.ausencias.some((a) => a.desde <= fin && a.hasta >= s.lunes)) return 'fuera'
  if (f.ritmo && f.ritmo > 0 && s.tareas > f.ritmo * 1.5) return 'alta'
  return i === 0 ? 'ahora' : null
}

const TIPO_AUSENCIA: Record<string, string> = {
  vacaciones: 'Vacaciones', baja: 'Baja', permiso: 'Permiso', formacion: 'Formación', festivo: 'Festivo', otra: 'Ausencia',
}
export const nombreAusencia = (tipo: string): string => TIPO_AUSENCIA[tipo] ?? 'Ausencia'

// ── La dirección de Equipo (D1: el organigrama sustituye a «Departamentos») ──────────────────────────────────────

export type PestanaEquipo = 'personas' | 'organigrama' | 'roles' | 'colas' | 'horarios'
export type VistaOrg = 'arbol' | 'lista' | 'equipos'

/** La pestaña y la vista que pide la dirección. La vieja «?pestana=departamentos» es el organigrama, en «Equipos». */
export function pestanaDeLaDireccion(search: string): { pestana: PestanaEquipo; vista: VistaOrg } {
  const u = new URLSearchParams(search)
  const p = u.get('pestana'); const v = u.get('vista')
  if (p === 'departamentos') return { pestana: 'organigrama', vista: 'equipos' }
  const vista: VistaOrg = v === 'lista' || v === 'equipos' ? v : 'arbol'
  return { pestana: p === 'organigrama' || p === 'roles' || p === 'colas' || p === 'horarios' ? p : 'personas', vista }
}
