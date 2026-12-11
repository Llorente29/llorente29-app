// src/modules/conta/crm/tareas/modelo.ts
//
// CRM05 · Las tareas del CRM y los comentarios internos (20261211T2010): los tipos de lo que devuelve la base y las
// cuentas de la pantalla, sin tocar la base (se prueban en tests/unit/modules/conta/crm/tareas/modelo.test.ts).

export type EstadoTarea = 'pendiente' | 'en_curso' | 'esperando' | 'revision' | 'hecha' | 'cancelada'
export type Vista = 'hago' | 'ayudo' | 'encargue' | 'observo' | 'todas' | 'ficha' | 'conversacion' | 'subtareas'
export type Objeto = 'tarea' | 'conversacion' | 'registro'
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
]

export const nombreEstado = (e: EstadoTarea): string => ESTADOS.find((x) => x.clave === e)?.nombre ?? e
export const nombrePrioridad = (p: number): string => PRIORIDADES[Math.max(0, Math.min(4, p))]
export const estaAbierta = (e: EstadoTarea): boolean => e !== 'hecha' && e !== 'cancelada'

/** El día (AAAA-MM-DD) de un instante en Madrid. */
export function diaMadrid(instante: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(instante)
}

const sumarDias = (dia: string, n: number): string => {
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
