// src/modules/conta/crm/tareas/modelo.ts
//
// CRM05 · Las tareas del CRM y los comentarios internos (20261211T2010): los tipos de lo que devuelve la base y las
// cuentas de la pantalla, sin tocar la base (se prueban en tests/unit/modules/conta/crm/tareas/modelo.test.ts).

export type EstadoTarea = 'pendiente' | 'en_curso' | 'esperando' | 'revision' | 'hecha' | 'cancelada'
export type Vista = 'hago' | 'ayudo' | 'encargue' | 'observo' | 'sin_asignar' | 'cola_bandeja' | 'todas' | 'ficha' | 'conversacion' | 'subtareas'
export type Objeto = 'tarea' | 'conversacion' | 'registro' | 'chat' | 'cliente'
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
  // TAUTO · Las que no tienen responsable (las creadas solas sin nadie que lleve al cliente). Regla 7: todas, sin umbral.
  { clave: 'sin_asignar', nombre: 'Sin asignar' },
  // BCH · Las creadas solas que no tienen a nadie: ni quien lleva al cliente, ni quien lleva la conversación, ni el
  // responsable de la regla del buzón. Regla 7: todas, sin umbral.
  { clave: 'cola_bandeja', nombre: 'Cola de la bandeja' },
]

/** BCH · La vista se puede abrir desde la dirección (?vista=cola_bandeja), p. ej. desde el buscador. */
export function vistaDeDireccion(busqueda: string): Vista | null {
  const v = new URLSearchParams(busqueda).get('vista')
  return VISTAS.some((x) => x.clave === v) ? (v as Vista) : null
}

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
    ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(venceAt))
    : '18:00'
  return instanteMadrid(dia, hora)
}

/** «2026-12-14» + «18:00» de Madrid a un instante ISO (con el horario de verano que toque ese día). */
export function instanteMadrid(dia: string, hora: string): string {
  const supuesto = new Date(`${dia}T${hora}:00Z`)
  const enMadrid = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(supuesto)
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
  const hora = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)
  return `${diaMadrid(d)}T${hora}`
}

/** Del <input type="datetime-local"> (hora de Madrid) al instante ISO; vacío = sin fecha. */
export function deCampoFecha(valor: string): string | null {
  if (!valor) return null
  const [dia, hora] = valor.split('T')
  return instanteMadrid(dia, (hora ?? '18:00').slice(0, 5))
}

// ── TAR2 · La lista y la ficha de escritorio ────────────────────────────────────────────────────────────────────────

/** Las cinco vistas de la lista (en la dirección: `?vista=`). `ayudo` y `cola_bandeja` siguen abriéndose por dirección. */
export const VISTAS_LISTA: { clave: Vista; nombre: string }[] = [
  { clave: 'hago', nombre: 'Lo hago yo' },
  { clave: 'sin_asignar', nombre: 'Sin responsable' },
  { clave: 'encargue', nombre: 'Encargadas por mí' },
  { clave: 'observo', nombre: 'Sigo' },
  { clave: 'todas', nombre: 'Todas' },
]

/** Cuántas filas se enseñan de cada grupo antes de «Ver N más» (que las enseña todas: regla 7). */
export const FILAS_POR_GRUPO = 8

/** Los grupos de la lista: Vencidas, Esta semana (con «hoy»), Más adelante y Sin fecha. Las cerradas van aparte. */
export const GRUPOS_LISTA: { clave: 'vencidas' | 'semana' | 'despues' | 'sin_fecha' | 'cerradas'; nombre: string }[] = [
  { clave: 'vencidas', nombre: 'Vencidas' },
  { clave: 'semana', nombre: 'Esta semana' },
  { clave: 'despues', nombre: 'Más adelante' },
  { clave: 'sin_fecha', nombre: 'Sin fecha' },
  { clave: 'cerradas', nombre: 'Cerradas' },
]

export function agruparLista<T extends Pick<TareaFila, 'estado' | 'vence_at'>>(tareas: T[], ahora: Date = new Date()) {
  const grupos = new Map<string, T[]>()
  for (const t of tareas) {
    const p = plazo(t, ahora)
    const g = p === 'hoy' ? 'semana' : p
    grupos.set(g, [...(grupos.get(g) ?? []), t])
  }
  return GRUPOS_LISTA.filter((g) => grupos.has(g.clave)).map((g) => ({ ...g, tareas: grupos.get(g.clave)! }))
}

/** «mar 12 ene»: el día corto en Madrid. */
export const diaCorto = (iso: string | null): string => (iso
  ? new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso)).replace(/\./g, '').replace(',', '')
  : '')

/** «mar 12 ene, 18:00»: el día y la hora en Madrid. */
export const diaHora = (iso: string | null): string => (iso
  ? `${diaCorto(iso)}, ${new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))}`
  : '')

/** «12 dic · hace 8 días» para la lista, o «mar 12 ene» si no está vencida. */
export function plazoDeLista(t: Pick<TareaFila, 'estado' | 'vence_at'>, ahora: Date = new Date()): string {
  if (!t.vence_at) return ''
  const rel = relativoDias(t.vence_at, ahora)
  return plazo(t, ahora) === 'vencidas' ? `${diaCorto(t.vence_at)} · ${rel}` : diaCorto(t.vence_at)
}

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
