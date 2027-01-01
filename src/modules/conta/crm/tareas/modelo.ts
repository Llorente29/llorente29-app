// src/modules/conta/crm/tareas/modelo.ts
//
// CRM05 · Las tareas del CRM y los comentarios internos (20261211T2010): los tipos de lo que devuelve la base y las
// cuentas de la pantalla, sin tocar la base (se prueban en tests/unit/modules/conta/crm/tareas/modelo.test.ts).

import type { Horarios } from '@/modules/conta/crm/equipo/horarios'

export type EstadoTarea = 'pendiente' | 'en_curso' | 'esperando' | 'revision' | 'hecha' | 'cancelada'
export type Vista = 'hago' | 'ayudo' | 'encargue' | 'observo' | 'sin_asignar' | 'cola_bandeja' | 'todas' | 'ficha' | 'conversacion' | 'subtareas'
export type Objeto = 'tarea' | 'conversacion' | 'registro' | 'chat' | 'cliente' | 'notificacion'
export type Papel = 'responsable' | 'colaborador' | 'observador' | 'encargo' | null

export interface Repetir { cada: 'dia' | 'semana' | 'mes' | 'anio'; intervalo?: number; hasta?: string }

/** Una fila de conta_crm_tareas. */
export interface TareaFila {
  id: string
  titulo: string
  estado: EstadoTarea
  prioridad: number
  vence_at: string | null
  empieza_at: string | null
  responsable_id: string | null
  /** HOY3 · Sin responsable: quien lleva a su cliente en la cartera (solo lo rellena lo que lee Hoy). */
  cartera_responsable?: string | null
  creada_por: string | null
  registro_id: string | null
  registro_titulo: string | null
  conversacion_id: string | null
  padre_id: string | null
  etiquetas: string[]
  pide_aprobacion: boolean
  repetir: Repetir | null
  orden: number | null
  creado_at: string
  hecha_at: string | null
  esperando_motivo: string | null
  esperando_hasta: string | null
  mi_papel: Papel
  puntos_total: number
  puntos_hechos: number
  subtareas_total: number
  subtareas_hechas: number
  bloqueada: boolean
  archivos: number
  sin_leer: number
  minutos: number
  estimado_min: number | null
  siguiente_paso?: string | null
}

export interface FiltroTareas {
  registro_id?: string
  conversacion_id?: string
  padre_id?: string
  estados?: EstadoTarea[]
  hechas?: boolean
  desde?: string
  hasta?: string
  texto?: string
  etiqueta?: string
  responsable_id?: string
}

/** Lo que admite conta_crm_tarea_crear. */
export interface NuevaTarea {
  titulo: string
  detalle?: string
  registro_id?: string
  conversacion_id?: string
  padre_id?: string
  responsable_id?: string
  vence_at?: string
  empieza_at?: string
  estado?: EstadoTarea
  prioridad?: number
  etiquetas?: string[]
  estimado_min?: number
  pide_aprobacion?: boolean
  repetir?: Repetir
  puntos?: (string | { texto: string; lista?: string; responsable_id?: string; vence_at?: string })[]
  colaboradores?: string[]
  observadores?: string[]
  depende_de?: string[]
  recordatorio_at?: string
  /** BTAR · No se crea en Bitrix24. */
  solo_sumied?: boolean
}

export interface ArchivoAdjunto { id: string; nombre: string; ruta: string; tipo_mime: string | null; bytes: number | null }

/** Una fila de conta_crm_comentarios. */
export interface Comentario {
  id: string
  tipo: 'mensaje' | 'sistema'
  autor_id: string | null
  autor: string
  texto: string
  menciones: string[]
  menciona_equipos: string[]
  respuesta_a: string | null
  reacciones: Record<string, string[]>
  datos: Record<string, unknown>
  editado_at: string | null
  borrado_at: string | null
  creado_at: string
  archivos: ArchivoAdjunto[]
  objeto: Objeto
  objeto_id: string
  leido_hasta: string | null
}

export const ESTADOS: { clave: EstadoTarea; nombre: string }[] = [
  { clave: 'pendiente', nombre: 'Pendiente' },
  { clave: 'en_curso', nombre: 'En curso' },
  { clave: 'esperando', nombre: 'Esperando' },
  { clave: 'revision', nombre: 'En revisión' },
  { clave: 'hecha', nombre: 'Hecha' },
  { clave: 'cancelada', nombre: 'Cancelada' },
]
export const PRIORIDADES = ['Sin prioridad', 'Baja', 'Media', 'Alta', 'Urgente'] as const

export const VISTAS: { clave: Vista; nombre: string }[] = [
  { clave: 'hago', nombre: 'Lo hago' },
  { clave: 'ayudo', nombre: 'Ayudo' },
  { clave: 'encargue', nombre: 'Encargué' },
  { clave: 'observo', nombre: 'Observo' },
  // TAUTO · Las que no tienen responsable (las creadas solas sin nadie que lleve al cliente). Regla 7: todas, sin umbral.
  { clave: 'sin_asignar', nombre: 'Sin asignar' },
  // BCH · Las creadas solas que no tienen a nadie: ni quien lleva al cliente, ni quien lleva la conversación, ni el
  // responsable de la regla del buzón. Regla 7: todas, sin umbral.
  { clave: 'cola_bandeja', nombre: 'Cola de la bandeja' },
]

/** BCH · La vista se puede abrir desde la dirección (?vista=cola_bandeja), p. ej. desde el buscador. */
export function vistaDeDireccion(busqueda: string): Vista | null {
  const v = new URLSearchParams(busqueda).get('vista')
  return [...VISTAS, ...VISTAS_LISTA].some((x) => x.clave === v) ? (v as Vista) : null
}

export const nombreEstado = (e: EstadoTarea): string => ESTADOS.find((x) => x.clave === e)?.nombre ?? e
export const nombrePrioridad = (p: number): string => PRIORIDADES[Math.max(0, Math.min(4, p))]
export const estaAbierta = (e: EstadoTarea): boolean => e !== 'hecha' && e !== 'cancelada'

// Se crean una vez: hacerlo en cada llamada es lo que tarda, y una lista larga pregunta el día de cada tarea varias veces.
const FORMATO_DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' })
const FORMATO_HORA = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** El día (AAAA-MM-DD) de un instante en Madrid. */
export function diaMadrid(instante: Date): string {
  return FORMATO_DIA.format(instante)
}

export const sumarDias = (dia: string, n: number): string => {
  const d = new Date(`${dia}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export type Plazo = 'vencidas' | 'hoy' | 'semana' | 'despues' | 'sin_fecha' | 'cerradas'
export const PLAZOS: { clave: Plazo; nombre: string }[] = [
  { clave: 'vencidas', nombre: 'Vencidas' },
  { clave: 'hoy', nombre: 'Hoy' },
  { clave: 'semana', nombre: 'Esta semana' },
  { clave: 'despues', nombre: 'Más adelante' },
  { clave: 'sin_fecha', nombre: 'Sin fecha' },
  { clave: 'cerradas', nombre: 'Cerradas' },
]

/**
 * El grupo de «Mis tareas» de una tarea, en Madrid. «Esta semana» acaba el domingo. Una vencida es la que pasó su hora
 * (no la de mañana a primera hora: esa es «Hoy» si vence hoy).
 */
export function plazo(t: Pick<TareaFila, 'estado' | 'vence_at'>, ahora: Date = new Date()): Plazo {
  if (!estaAbierta(t.estado)) return 'cerradas'
  if (!t.vence_at) return 'sin_fecha'
  const vence = new Date(t.vence_at)
  if (vence.getTime() < ahora.getTime()) return 'vencidas'
  const hoy = diaMadrid(ahora)
  const dia = diaMadrid(vence)
  if (dia === hoy) return 'hoy'
  const diaSemana = new Date(`${hoy}T12:00:00Z`).getUTCDay() // 0 domingo
  const domingo = sumarDias(hoy, diaSemana === 0 ? 0 : 7 - diaSemana)
  return dia <= domingo ? 'semana' : 'despues'
}

/** Las tareas agrupadas por plazo, en el orden de PLAZOS, sin grupos vacíos. Dentro, como vienen de la base. */
export function agruparPorPlazo<T extends Pick<TareaFila, 'estado' | 'vence_at'>>(tareas: T[], ahora: Date = new Date()) {
  const grupos = new Map<Plazo, T[]>()
  for (const t of tareas) {
    const p = plazo(t, ahora)
    grupos.set(p, [...(grupos.get(p) ?? []), t])
  }
  return PLAZOS.filter((p) => grupos.has(p.clave)).map((p) => ({ ...p, tareas: grupos.get(p.clave)! }))
}

/** «5 de 14», y el porcentaje para la barra. */
export function progreso(hechos: number, total: number): { texto: string; porcentaje: number } {
  if (total <= 0) return { texto: '', porcentaje: 0 }
  return { texto: `${hechos} de ${total}`, porcentaje: Math.round((100 * hechos) / total) }
}

/** El siguiente paso pendiente: el primero sin hacer, por fase (en su orden de aparición) y por orden. */
export function siguientePaso<P extends { lista: string; orden: number; hecho_at: string | null }>(puntos: P[]): P | null {
  return agruparPorFase(puntos).flatMap((f) => f.puntos).find((p) => !p.hecho_at) ?? null
}

/** Los pasos agrupados por fase (`lista`), en el orden en que aparece cada fase por primera vez según `orden`; dentro, por `orden`. */
export function agruparPorFase<P extends { lista: string; orden: number; hecho_at: string | null }>(puntos: P[]) {
  const ordenados = [...puntos].sort((a, b) => a.orden - b.orden)
  const fases = new Map<string, P[]>()
  for (const p of ordenados) fases.set(p.lista, [...(fases.get(p.lista) ?? []), p])
  return [...fases.entries()].map(([nombre, ps]) => ({ nombre, puntos: ps, hechos: ps.filter((p) => p.hecho_at).length }))
}

/** «hoy», «mañana», «en 3 días», «hace 2 días»: días de Madrid entre hoy y el plazo. */
export function relativoDias(vence: string | null, ahora: Date = new Date()): string {
  if (!vence) return ''
  const a = Date.parse(`${diaMadrid(ahora)}T12:00:00Z`)
  const b = Date.parse(`${diaMadrid(new Date(vence))}T12:00:00Z`)
  const n = Math.round((b - a) / 86400000)
  if (n === 0) return 'hoy'
  if (n === 1) return 'mañana'
  if (n === -1) return 'ayer'
  return n > 0 ? `en ${n} días` : `hace ${-n} días`
}

/** Minutos a «1 h 25 min». */
export function tiempo(minutos: number): string {
  if (!minutos || minutos < 1) return '0 min'
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ')
}

/** La ruta de un archivo en el bucket conta-crm: <cuenta>/<objeto>/<id>/<uuid>-<nombre limpio>. */
export function rutaArchivo(cuenta: string, objeto: Objeto, id: string, nombre: string, uuid: string): string {
  const limpio = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(-120) || 'archivo'
  return `${cuenta}/${objeto}/${id}/${uuid}-${limpio}`
}

/** Dónde va la raya «Nuevos mensajes»: el primer comentario de otro después de lo leído (la lista viene del más nuevo). */
export function primeroSinLeer(comentarios: Comentario[], yo: string): string | null {
  const leido = comentarios[0]?.leido_hasta
  const desde = leido ? new Date(leido).getTime() : -Infinity
  const nuevos = comentarios.filter((c) => c.tipo === 'mensaje' && c.autor_id !== yo && !c.borrado_at && new Date(c.creado_at).getTime() > desde)
  return nuevos.length ? nuevos[nuevos.length - 1].id : null
}

// ── Menciones en el chat (entrega 2) ──────────────────────────────────────────────────────────────────────────────

/** Si justo antes del cursor hay «@algo» (sin espacio), lo que se está buscando y dónde empieza la arroba. */
export function mencionEnCurso(texto: string, cursor: number): { desde: number; busca: string } | null {
  const antes = texto.slice(0, cursor)
  const m = /(^|\s)@([\p{L}\p{N}._-]{0,30})$/u.exec(antes)
  if (!m) return null
  return { desde: cursor - m[2].length - 1, busca: m[2] }
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Las personas que encajan con lo buscado tras la arroba (por cualquier palabra del nombre o el correo), como mucho 6. */
export function candidatas<P extends { nombre: string; correo?: string | null }>(personas: P[], busca: string): P[] {
  const b = sinTildes(busca)
  return personas.filter((p) => !b || sinTildes(`${p.nombre} ${p.correo ?? ''}`).split(/[\s@.]+/).some((w) => w.startsWith(b))).slice(0, 6)
}

/** Las menciones que siguen en el texto: se elige a alguien («@Ana Pérez») y, si luego se borra, ya no se le avisa. */
export function mencionesVigentes(texto: string, elegidas: { user_id: string; nombre: string }[]): string[] {
  return [...new Set(elegidas.filter((p) => texto.includes(`@${p.nombre}`)).map((p) => p.user_id))]
}

/** El texto partido en trozos para pintar las menciones resaltadas. */
export function trozosConMenciones(texto: string, nombres: string[]): { texto: string; mencion: boolean }[] {
  const validos = [...new Set(nombres.filter(Boolean))].sort((a, b) => b.length - a.length)
  if (!validos.length) return [{ texto, mencion: false }]
  const re = new RegExp(`@(${validos.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g')
  const out: { texto: string; mencion: boolean }[] = []
  let i = 0
  for (const m of texto.matchAll(re)) {
    if (m.index! > i) out.push({ texto: texto.slice(i, m.index), mencion: false })
    out.push({ texto: m[0], mencion: true })
    i = m.index! + m[0].length
  }
  if (i < texto.length) out.push({ texto: texto.slice(i), mencion: false })
  return out
}

/** Los días del mes de un calendario (semanas de lunes a domingo), en AAAA-MM-DD, con si son de ese mes. */
export function diasDelMes(anio: number, mes: number): { dia: string; delMes: boolean }[] {
  const primero = new Date(Date.UTC(anio, mes - 1, 1, 12))
  const desfase = (primero.getUTCDay() + 6) % 7 // lunes = 0
  const inicio = new Date(primero); inicio.setUTCDate(1 - desfase)
  const ultimo = new Date(Date.UTC(anio, mes, 0, 12))
  const total = Math.ceil((desfase + ultimo.getUTCDate()) / 7) * 7
  return Array.from({ length: total }, (_, k) => {
    const d = new Date(inicio); d.setUTCDate(inicio.getUTCDate() + k)
    return { dia: d.toISOString().slice(0, 10), delMes: d.getUTCMonth() === mes - 1 }
  })
}

/** Al mover una tarea a otro día en el calendario, conserva su hora de Madrid (o las 18:00 si no tenía). */
export function moverAlDia(venceAt: string | null, dia: string): string {
  const hora = venceAt
    ? FORMATO_HORA.format(new Date(venceAt))
    : '18:00'
  return instanteMadrid(dia, hora)
}

/** «2026-12-14» + «18:00» de Madrid a un instante ISO (con el horario de verano que toque ese día). */
export function instanteMadrid(dia: string, hora: string): string {
  const supuesto = new Date(`${dia}T${hora}:00Z`)
  const enMadrid = FORMATO_HORA.format(supuesto)
  const [h1, m1] = hora.split(':').map(Number)
  const [h2, m2] = enMadrid.split(':').map(Number)
  let dif = (h2 * 60 + m2) - (h1 * 60 + m1)
  if (dif < -720) dif += 1440
  if (dif > 720) dif -= 1440
  return new Date(supuesto.getTime() - dif * 60_000).toISOString()
}

/** Para un <input type="datetime-local">: el instante en hora de Madrid, «AAAA-MM-DDTHH:MM». */
export function aCampoFecha(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const hora = FORMATO_HORA.format(d)
  return `${diaMadrid(d)}T${hora}`
}

/** Del <input type="datetime-local"> (hora de Madrid) al instante ISO; vacío = sin fecha. */
export function deCampoFecha(valor: string): string | null {
  if (!valor) return null
  const [dia, hora] = valor.split('T')
  return instanteMadrid(dia, (hora ?? '18:00').slice(0, 5))
}

// ── TAR2 · La lista y la ficha de escritorio ────────────────────────────────────────────────────────────────────────

/** Las vistas de la lista (en la dirección: `?vista=`). `cola_bandeja` sigue abriéndose por dirección. */
export const VISTAS_LISTA: { clave: Vista; nombre: string }[] = [
  { clave: 'hago', nombre: 'Mías' },
  { clave: 'encargue', nombre: 'Encargué' },
  { clave: 'ayudo', nombre: 'Ayudo' },
  { clave: 'observo', nombre: 'Sigo' },
  { clave: 'sin_asignar', nombre: 'Sin responsable' },
  { clave: 'todas', nombre: 'Todo el equipo' },
]

/** Cuántas filas se enseñan de cada grupo antes de «Ver N más» (que las enseña todas: regla 7). */
export const FILAS_POR_GRUPO = 25

// ── TAR3 · Plazos de un vistazo: los grupos de la lista y las columnas del tablero por plazos ───────────────────────

export type Columna = 'vencidas' | 'hoy' | 'manana' | 'semana' | 'proxima' | 'despues' | 'sin_fecha' | 'cerradas'
export const COLUMNAS: { clave: Columna; nombre: string }[] = [
  { clave: 'vencidas', nombre: 'Vencidas' },
  { clave: 'hoy', nombre: 'Hoy' },
  { clave: 'manana', nombre: 'Mañana' },
  { clave: 'semana', nombre: 'Esta semana' },
  { clave: 'proxima', nombre: 'Próxima semana' },
  { clave: 'despues', nombre: 'Más adelante' },
  { clave: 'sin_fecha', nombre: 'Sin fecha' },
  { clave: 'cerradas', nombre: 'Cerradas' },
]

/** El domingo de la semana de un día (AAAA-MM-DD). */
const domingoDe = (dia: string): string => {
  const n = new Date(`${dia}T12:00:00Z`).getUTCDay()
  return sumarDias(dia, n === 0 ? 0 : 7 - n)
}

/** La columna de una tarea, en días de Madrid. Vencida es la que pasó su hora, también si era hoy. */
export function columna(t: Pick<TareaFila, 'estado' | 'vence_at'>, ahora: Date = new Date()): Columna {
  const p = plazo(t, ahora)
  if (p !== 'semana' && p !== 'despues') return p
  const hoy = diaMadrid(ahora)
  const dia = diaMadrid(new Date(t.vence_at!))
  if (dia === sumarDias(hoy, 1)) return 'manana'
  if (p === 'semana') return 'semana'
  return dia <= sumarDias(domingoDe(hoy), 7) ? 'proxima' : 'despues'
}

/** Las tareas por columna, en el orden de COLUMNAS y sin columnas vacías. */
export function agruparPorColumna<T extends Pick<TareaFila, 'estado' | 'vence_at'>>(tareas: T[], ahora: Date = new Date()) {
  const grupos = new Map<Columna, T[]>()
  for (const t of tareas) {
    const c = columna(t, ahora)
    grupos.set(c, [...(grupos.get(c) ?? []), t])
  }
  return COLUMNAS.filter((c) => grupos.has(c.clave)).map((c) => ({ ...c, tareas: grupos.get(c.clave)! }))
}

/**
 * El día que se pone al soltar una tarea en una columna: null quita la fecha; undefined, ahí no se puede soltar
 * (Vencidas, Cerradas y «Esta semana» cuando ya no le quedan días después de mañana).
 */
export function diaDeColumna(c: Columna, ahora: Date = new Date()): string | null | undefined {
  const hoy = diaMadrid(ahora)
  const manana = sumarDias(hoy, 1)
  const domingo = domingoDe(hoy)
  switch (c) {
    case 'hoy': return hoy
    case 'manana': return manana
    case 'semana': {
      const viernes = sumarDias(domingo, -2)
      return viernes > manana ? viernes : domingo > manana ? domingo : undefined
    }
    case 'proxima': return sumarDias(domingo, 1) > manana ? sumarDias(domingo, 1) : sumarDias(domingo, 2)
    case 'despues': return sumarDias(domingo, 8)
    case 'sin_fecha': return null
    default: return undefined
  }
}

/** La fecha límite al llevar una tarea a un día: conserva su hora; si hoy esa hora ya pasó, el final del día. */
export function venceElDia(venceAt: string | null, dia: string, ahora: Date = new Date()): string {
  const vence = moverAlDia(venceAt, dia)
  return dia === diaMadrid(ahora) && new Date(vence).getTime() <= ahora.getTime() ? instanteMadrid(dia, '23:59') : vence
}

/** Las fechas de un clic: hoy, mañana, el viernes y los dos lunes que vienen (sin repetir días) y sin fecha. */
export function opcionesDeFecha(ahora: Date = new Date()): { nombre: string; dia: string | null }[] {
  const hoy = diaMadrid(ahora)
  const manana = sumarDias(hoy, 1)
  const domingo = domingoDe(hoy)
  const viernes = sumarDias(domingo, -2)
  const lunes = sumarDias(domingo, 1)
  return [
    { nombre: 'Hoy', dia: hoy },
    { nombre: 'Mañana', dia: manana },
    ...(viernes > manana ? [{ nombre: 'El viernes', dia: viernes }] : []),
    ...(lunes > manana ? [{ nombre: 'El lunes', dia: lunes }] : []),
    { nombre: 'El lunes siguiente', dia: sumarDias(lunes, 7) },
    { nombre: 'Sin fecha', dia: null },
  ]
}

/** La fecha de una fila: «Ayer», «Hoy», «Mañana», «mar 12 ene» o «Sin fecha». */
export function fechaDeFila(vence: string | null, ahora: Date = new Date()): string {
  if (vence && ahora.getTime() - Date.parse(vence) > 180 * 864e5) return new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(vence))
  if (!vence) return 'Sin fecha'
  const rel = relativoDias(vence, ahora)
  return rel === 'hoy' || rel === 'mañana' || rel === 'ayer' ? rel[0].toUpperCase() + rel.slice(1) : diaCorto(vence)
}

export interface FiltroLista { texto: string; ficha: string; persona: string; vencidas: boolean; sinLeer: boolean; cerradas: boolean; estado?: EstadoTarea | '' }
/** En `persona`, las que no lleva nadie. */
export const NADIE = 'nadie'

/** Lo que se ve de lo leído: por texto (título, cliente o etiqueta, sin tildes), cliente, persona, vencidas, sin leer y estado. */
export function filtrarTareas(tareas: TareaFila[], f: FiltroLista, ahora: Date = new Date()): TareaFila[] {
  const palabras = sinTildes(f.texto).split(/\s+/).filter(Boolean)
  return tareas.filter((t) => {
    if (!f.cerradas && !estaAbierta(t.estado)) return false
    if (f.ficha && t.registro_id !== f.ficha) return false
    if (f.persona && quienTarea(t) !== (f.persona === NADIE ? null : f.persona)) return false
    if (f.vencidas && plazo(t, ahora) !== 'vencidas') return false
    if (f.sinLeer && !t.sin_leer) return false
    if (f.estado && t.estado !== f.estado) return false
    if (!palabras.length) return true
    const donde = sinTildes([t.titulo, t.registro_titulo ?? '', ...t.etiquetas].join(' '))
    return palabras.every((p) => donde.includes(p))
  })
}

export type Agrupar = 'plazo' | 'cliente' | 'persona'
export interface GrupoTareas { clave: string; nombre: string; tareas: TareaFila[] }

/** Los grupos de la lista, en su orden: por plazo, por cliente (alfabético, «Sin cliente» al final) o por persona («Sin responsable» primero). */
export function gruposDe(tareas: TareaFila[], agrupar: Agrupar, nombreDe: (u: string | null) => string): GrupoTareas[] {
  if (agrupar === 'plazo') return gruposPorTramo(tareas)
  const grupos = new Map<string, GrupoTareas>()
  for (const t of tareas) {
    const clave = (agrupar === 'cliente' ? t.registro_id : quienTarea(t)) ?? ''
    const nombre = agrupar === 'cliente' ? (t.registro_id ? t.registro_titulo ?? 'Cliente sin nombre' : 'Sin cliente') : nombreDe(quienTarea(t))
    const g = grupos.get(clave) ?? { clave, nombre, tareas: [] }
    g.tareas.push(t)
    grupos.set(clave, g)
  }
  const sinNada = agrupar === 'cliente' ? 1 : -1
  return [...grupos.values()].sort((a, b) => (!a.clave ? sinNada : !b.clave ? -sinNada : a.nombre.localeCompare(b.nombre, 'es')))
}

/** «mar 12 ene»: el día corto en Madrid. */
export const diaCorto = (iso: string | null): string => (iso
  ? new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso)).replace(/\./g, '').replace(',', '')
  : '')

/** «mar 12 ene, 18:00»: el día y la hora en Madrid. */
export const diaHora = (iso: string | null): string => (iso
  ? `${diaCorto(iso)}, ${new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))}`
  : '')

/** Los pasos con su número (el de la pantalla: fases en su orden y, dentro, por `orden`). */
export function pasosNumerados<P extends { lista: string; orden: number; hecho_at: string | null }>(puntos: P[]): (P & { numero: number })[] {
  return agruparPorFase(puntos).flatMap((f) => f.puntos).map((p, i) => ({ ...p, numero: i + 1 }))
}

/** Los hitos de la línea de tiempo: el último paso de cada fase que tiene fecha, en el orden de las fases. */
export function hitosDe<P extends { lista: string; orden: number; hecho_at: string | null; vence_at: string | null }>(puntos: P[]) {
  const numerados = pasosNumerados(puntos)
  return agruparPorFase(numerados).flatMap((f) => {
    const ultimo = f.puntos.at(-1)
    return ultimo && ultimo.vence_at ? [{ fase: f.nombre, numero: ultimo.numero, vence_at: ultimo.vence_at, hecho: !!ultimo.hecho_at }] : []
  })
}

/** Dónde pone el paso: ¿existe esa pantalla en el mapa? (si no, «Pantalla en construcción»). `pantallas`: las rutas del mapa, relativas al módulo. */
export function rutaExiste(ruta: string | null, pantallas: readonly string[]): boolean {
  if (!ruta) return true
  const limpia = ruta.replace(/^\/[^/]+\//, '').split(/[?#]/)[0].replace(/\/+$/, '')
  return pantallas.some((r) => r === limpia || limpia.startsWith(`${r}/`))
}

/** El resumen del plazo de una tarea guía: «Siguiente: paso 3, mañana · Termina el 12 ene». */
export function resumenPlazo(siguiente: { numero: number; vence_at: string | null } | null, termina: string | null, ahora: Date = new Date()): string {
  if (!siguiente) return 'Todo hecho'
  const sig = `Siguiente: paso ${siguiente.numero}${siguiente.vence_at ? `, ${relativoDias(siguiente.vence_at, ahora)}` : ''}`
  return termina ? `${sig} · Termina el ${new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' }).format(new Date(termina)).replace(/\./g, '')}` : sig
}

// ── TAR4 · Repetir y recordar ───────────────────────────────────────────────────────────────────────────────────────

const PERIODO: Record<Repetir['cada'], [string, string]> = { dia: ['día', 'días'], semana: ['semana', 'semanas'], mes: ['mes', 'meses'], anio: ['año', 'años'] }

/** «Cada semana», «Cada 2 semanas», «Cada trimestre»… con su final si lo tiene. */
export function textoRepetir(r: Repetir | null | undefined): string {
  if (!r) return 'No se repite'
  const n = Math.max(1, r.intervalo ?? 1)
  const [uno, varios] = PERIODO[r.cada] ?? ['vez', 'veces']
  const texto = r.cada === 'mes' && n === 3 ? 'Cada trimestre' : n === 1 ? `Cada ${uno}` : `Cada ${n} ${varios}`
  return r.hasta ? `${texto}, hasta el ${diaCorto(`${r.hasta}T12:00:00Z`)}` : texto
}
const claveRepetir = (r: Repetir | null | undefined) => (r ? `${r.cada}-${Math.max(1, r.intervalo ?? 1)}-${r.hasta ?? ''}` : '')

/** Lo que se ofrece al elegir cada cuánto; si la tarea trae otra cosa (de una plantilla o de antes), también sale. */
export function opcionesDeRepetir(actual?: Repetir | null): { clave: string; nombre: string; valor: Repetir | null }[] {
  const valores: (Repetir | null)[] = [null, { cada: 'dia' }, { cada: 'semana' }, { cada: 'semana', intervalo: 2 }, { cada: 'mes' }, { cada: 'mes', intervalo: 3 }, { cada: 'anio' }]
  if (actual && !valores.some((v) => claveRepetir(v) === claveRepetir(actual))) valores.push(actual)
  return valores.map((valor) => ({ clave: claveRepetir(valor), nombre: textoRepetir(valor), valor }))
}
export { claveRepetir }

/** Cuándo avisar, con un clic: solo lo que aún no ha pasado. */
export function opcionesDeRecordatorio(vence: string | null, ahora: Date = new Date()): { nombre: string; at: string }[] {
  const hoy = diaMadrid(ahora)
  const r = [{ nombre: 'Dentro de una hora', at: new Date(ahora.getTime() + 3_600_000).toISOString() }, { nombre: 'Mañana a las 9:00', at: instanteMadrid(sumarDias(hoy, 1), '09:00') }]
  if (vence) {
    const dia = diaMadrid(new Date(vence))
    r.push({ nombre: 'El día antes, a las 9:00', at: instanteMadrid(sumarDias(dia, -1), '09:00') }, { nombre: 'Ese día, a las 9:00', at: instanteMadrid(dia, '09:00') }, { nombre: 'Una hora antes', at: new Date(new Date(vence).getTime() - 3_600_000).toISOString() })
  }
  return r.filter((o, i) => new Date(o.at) > ahora && r.findIndex((x) => x.at === o.at) === i)
}

// ── TAR5 · Alta rápida y plan del equipo ───────────────────────────────────────────────────────────────────────────

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']

/**
 * Lo que se escribe de un tirón: «Llamar a Hacienda mañana @Ana» → título, día y persona. Solo se entiende la fecha si va
 * al FINAL (antes o después de la persona): «Preparar la reunión del lunes con Ana» se queda como está.
 */
export function entenderRapida<P extends { user_id: string; nombre: string }>(texto: string, personas: readonly P[], ahora: Date = new Date()): { titulo: string; dia: string | null; persona: P | null } {
  let titulo = texto.trim().replace(/\s+/g, ' ')
  let dia: string | null = null
  let persona: P | null = null
  const hoy = diaMadrid(ahora)
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    const arroba = / @(\S+)$/.exec(titulo)
    if (arroba && !persona) {
      const busca = sinTildes(arroba[1])
      const suyas = personas.filter((p) => sinTildes(p.nombre).split(' ')[0] === busca)
      // Con dos personas del mismo nombre no se elige por nadie: se queda escrito.
      if (suyas.length === 1) { persona = suyas[0]; titulo = titulo.slice(0, arroba.index) }
    }
    const fecha = / (?:(pasado mañana|mañana|hoy)|(?:el )?(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo))$/i.exec(titulo)
    if (fecha && !dia) {
      if (fecha[1]) dia = sumarDias(hoy, { hoy: 0, mañana: 1, 'pasado mañana': 2 }[fecha[1].toLowerCase()] ?? 0)
      else {
        const faltan = (DIAS_SEMANA.indexOf(sinTildes(fecha[2])) - new Date(`${hoy}T12:00:00Z`).getUTCDay() + 7) % 7
        dia = sumarDias(hoy, faltan || 7)
      }
      titulo = titulo.slice(0, fecha.index)
    }
  }
  return { titulo, dia, persona }
}

/** Los próximos `n` días laborables (de lunes a viernes) desde hoy; si hoy es fin de semana, desde el lunes. */
export function diasDelPlan(n = 10, ahora: Date = new Date()): string[] {
  const dias: string[] = []
  for (let d = diaMadrid(ahora); dias.length < n; d = sumarDias(d, 1)) if (![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) dias.push(d)
  return dias
}

export interface BarraPlan { t: TareaFila; desde: number; hasta: number; fila: number; vencida: boolean; sigue: boolean }
export interface PersonaPlan { userId: string | null; barras: BarraPlan[]; filas: number; fuera: TareaFila[]; sinFecha: TareaFila[]; previstos: number; sinPrever: number }

/**
 * El plan: por persona, sus tareas abiertas como barras de «empieza» a «vence» sobre los días dados. Sin inicio, la barra
 * ocupa solo el día en que vence; una vencida, el primero. Lo que cae después de los días (`fuera`) y lo que no tiene
 * fecha se cuentan aparte, para que nada se esconda (regla 7). `previstos`: los minutos que faltan de lo que se ve.
 */
export function planDe(tareas: readonly TareaFila[], dias: readonly string[], ahora: Date = new Date()): PersonaPlan[] {
  const personas = new Map<string | null, PersonaPlan>()
  for (const t of tareas) {
    if (!estaAbierta(t.estado)) continue
    const suya = quienTarea(t)
    const p = personas.get(suya) ?? { userId: suya, barras: [], filas: 0, fuera: [], sinFecha: [], previstos: 0, sinPrever: 0 }
    personas.set(suya, p)
    if (!t.vence_at) { p.sinFecha.push(t); continue }
    const vence = diaMadrid(new Date(t.vence_at))
    const empieza = t.empieza_at ? diaMadrid(new Date(t.empieza_at)) : vence
    const primero = dias.findIndex((d) => d >= empieza)
    if (primero < 0) { p.fuera.push(t); continue }
    let ultimo = dias.length - 1
    while (ultimo > 0 && dias[ultimo] > vence) ultimo--
    // Un vencimiento en sábado o domingo se ve el viernes de antes, nunca antes del primer día.
    const hasta = Math.max(0, ultimo)
    p.barras.push({ t, desde: Math.min(primero, hasta), hasta, fila: 0, vencida: plazo(t, ahora) === 'vencidas', sigue: vence > dias[dias.length - 1] })
    if (t.estimado_min) p.previstos += Math.max(0, t.estimado_min - t.minutos)
    else p.sinPrever++
  }
  for (const p of personas.values()) {
    p.barras.sort((a, b) => a.desde - b.desde || b.hasta - a.hasta || a.t.titulo.localeCompare(b.t.titulo, 'es'))
    const finales: number[] = []
    for (const b of p.barras) {
      let f = finales.findIndex((x) => x < b.desde)
      if (f < 0) f = finales.length
      finales[f] = b.hasta
      b.fila = f
    }
    p.filas = finales.length
  }
  return [...personas.values()]
}

/** Soltar una tarea en un día del plan: empieza ahí y dura lo mismo; sin inicio, vence ese día. */
export function moverEnPlan(t: Pick<TareaFila, 'vence_at' | 'empieza_at'>, dia: string): { vence_at: string; empieza_at?: string } {
  if (!t.empieza_at || !t.vence_at) return { vence_at: venceElDia(t.vence_at, dia) }
  const dias = Math.max(0, Math.round((Date.parse(`${diaMadrid(new Date(t.vence_at))}T12:00:00Z`) - Date.parse(`${diaMadrid(new Date(t.empieza_at))}T12:00:00Z`)) / 86_400_000))
  return { empieza_at: moverAlDia(t.empieza_at, dia), vence_at: moverAlDia(t.vence_at, sumarDias(dia, dias)) }
}

/** Los minutos que una persona tiene cada uno de esos días: su horario, y cero si está fuera o el despacho cierra. */
export function capacidadDe(userId: string, dias: readonly string[], h: Pick<Horarios, 'despacho' | 'propios' | 'ausencias'>): number[] {
  const tramos = h.propios[userId] ?? h.despacho
  const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5))
  return dias.map((d) => {
    if (h.ausencias.some((a) => (a.user_id === null || a.user_id === userId) && a.desde <= d && a.hasta >= d)) return 0
    const semana = new Date(`${d}T12:00:00Z`).getUTCDay() || 7
    return tramos.filter((t) => t.dia === semana).reduce((s, t) => s + minutos(t.hasta) - minutos(t.desde), 0)
  })
}

// ── De quién es y qué cuenta. Lo usan «Tareas» y «Hoy»: el mismo concepto da el mismo número (regla 9) ──
/** HOY3 · De quién es una tarea: su responsable; si no, quien lleva a ese cliente en su cartera. */
export const quienTarea = (t: Pick<TareaFila, 'responsable_id' | 'cartera_responsable'>): string | null => t.responsable_id ?? t.cartera_responsable ?? null

/** Sin las partes cuya tarea también está en la lista: van dentro de ella. Una parte cuya tarea no está (es de otro, o se cerró) se queda. */
export function sinPartes<T extends Pick<TareaFila, 'id' | 'padre_id'>>(tareas: readonly T[]): T[] {
  const ids = new Set(tareas.map((t) => t.id))
  return tareas.filter((t) => !t.padre_id || !ids.has(t.padre_id))
}

/**
 * Las de una vista, con la cartera puesta: «Mías» son las de mi nombre y las que nadie lleva de un cliente de mi cartera;
 * «Sin responsable», solo las que no son de nadie de las dos maneras. `sueltas` son las que no tienen responsable puesto.
 */
export function deLaVista(vista: Vista, filas: readonly TareaFila[], sueltas: readonly TareaFila[], cartera: ReadonlyMap<string, string>, yo: string | null): TareaFila[] {
  const con = (t: TareaFila): TareaFila => ({ ...t, cartera_responsable: t.responsable_id ? null : cartera.get(t.id) ?? null })
  if (vista === 'sin_asignar') return filas.map(con).filter((t) => !quienTarea(t))
  if (vista !== 'hago' || !yo) return filas.map(con)
  const ya = new Set(filas.map((t) => t.id))
  return [...filas.map(con), ...sueltas.map(con).filter((t) => !ya.has(t.id) && quienTarea(t) === yo)]
}

// ── Tramos: lo que se elige arriba de la lista. Cada tarea abierta está en UNO; sumados dan el número de la pestaña (regla 9) ──
export type Tramo = 'hoy' | 'siete' | 'despues' | 'sin_fecha' | 'antiguas' | 'todas'
export const TRAMOS: { clave: Tramo; nombre: string }[] = [
  { clave: 'hoy', nombre: 'Para hoy' }, { clave: 'siete', nombre: 'Próximos 7 días' }, { clave: 'despues', nombre: 'Más adelante' },
  { clave: 'sin_fecha', nombre: 'Sin fecha' }, { clave: 'antiguas', nombre: 'Antiguas' }, { clave: 'todas', nombre: 'Todas' },
]
/** Lo que casi seguro ya no vale. La misma vara en «Tareas» y en «Hoy». */
export const DIAS_ANTIGUA = 60
const retraso = (t: Pick<TareaFila, 'vence_at'>, hoy: string) => Math.round((Date.parse(hoy) - Date.parse(diaMadrid(new Date(t.vence_at!)))) / 864e5)
/** Antigua: nadie la ha empezado y venció (o, sin fecha, se creó) hace más de 60 días. Lo empezado nunca lo es. */
export const esAntigua = (t: Pick<TareaFila, 'estado' | 'vence_at' | 'creado_at'>, ahora: Date = new Date()): boolean =>
  t.estado === 'pendiente' && retraso({ vence_at: t.vence_at ?? t.creado_at }, diaMadrid(ahora)) > DIAS_ANTIGUA
export function tramoDe(t: Pick<TareaFila, 'estado' | 'vence_at' | 'creado_at'>, ahora: Date = new Date()): Exclude<Tramo, 'todas'> {
  if (esAntigua(t, ahora)) return 'antiguas'
  if (!t.vence_at) return 'sin_fecha'
  const edad = retraso(t, diaMadrid(ahora))
  return edad >= 0 ? 'hoy' : edad >= -7 ? 'siete' : 'despues'
}
/** Por fecha; las que no la tienen, al final y la recién creada primero. */
const porFecha = (a: TareaFila, b: TareaFila) => (a.vence_at ?? '9').localeCompare(b.vence_at ?? '9')
  || (a.vence_at ? a.titulo.localeCompare(b.titulo, 'es') : (b.creado_at ?? '').localeCompare(a.creado_at ?? ''))
function gruposPorTramo(tareas: TareaFila[], ahora: Date = new Date()): GrupoTareas[] {
  const hoy = diaMadrid(ahora)
  const veces = new Map<string, number>()
  for (const t of tareas) if (tramoDe(t, ahora) === 'antiguas') veces.set(t.titulo, (veces.get(t.titulo) ?? 0) + 1)
  const de = (t: TareaFila): [string, string, number] => {
    if (!estaAbierta(t.estado)) return ['cerradas', 'Cerradas', 99]
    const tr = tramoDe(t, ahora)
    if (tr === 'hoy') { const r = retraso(t, hoy); return r === 0 ? ['hoy', 'Vencen hoy', 0] : r <= 7 ? ['tarde', 'De 1 a 7 días de retraso', 1] : ['muy', 'Más de 7 días de retraso', 2] }
    if (tr === 'antiguas') return (veces.get(t.titulo) ?? 0) >= 5 ? [`r-${t.titulo}`, `«${t.titulo}», repetida`, 20 - veces.get(t.titulo)! / 1000] : ['antiguas', 'Antiguas', 30]
    return tr === 'siete' ? ['siete', 'Próximos 7 días', 3] : tr === 'despues' ? ['despues', 'Más adelante', 4] : ['sin_fecha', 'Sin fecha', 5]
  }
  const g = new Map<string, GrupoTareas & { n: number }>()
  for (const t of tareas) { const [clave, nombre, n] = de(t); const x = g.get(clave) ?? { clave, nombre, n, tareas: [] }; x.tareas.push(t); g.set(clave, x) }
  return [...g.values()].sort((a, b) => a.n - b.n).map((x) => ({ clave: x.clave, nombre: x.nombre, tareas: [...x.tareas].sort(porFecha) }))
}
