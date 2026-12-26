// src/modules/conta/crm/tareas/gantt.ts
//
// GAN1 · Las cuentas del Gantt, sin pantalla: qué días se dibujan, dónde cae cada barra, qué tareas empiezan antes de que
// acabe la que esperan y cómo colocarlas detrás. Los días son de Madrid. Pruebas: tests/unit/modules/conta/crm/tareas/gantt.test.ts.
import { diaMadrid, estaAbierta, instanteMadrid, moverAlDia, plazo, sumarDias, type GrupoTareas, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

export type Escala = 'dia' | 'semana' | 'mes'
export const ESCALAS: { clave: Escala; nombre: string; px: number; /** Los días por delante que se dibujan como poco: que la pantalla quede llena. */ delante: number }[] = [
  { clave: 'dia', nombre: 'Días', px: 44, delante: 35 },
  { clave: 'semana', nombre: 'Semanas', px: 20, delante: 90 },
  { clave: 'mes', nombre: 'Meses', px: 7, delante: 270 },
]

/** «tarea_id» no empieza hasta que acabe «depende_de». */
export interface Lazo { tarea_id: string; depende_de: string }
type ConFechas = Pick<TareaFila, 'empieza_at' | 'vence_at'>
export type CambioFechas = { vence_at?: string; empieza_at?: string }

const deDia = (d: string) => Date.parse(`${d}T12:00:00Z`)
export const diasEntre = (a: string, b: string) => Math.round((deDia(b) - deDia(a)) / 86_400_000)
const pasa = (a: string, b: string) => Date.parse(a) > Date.parse(b)
const finde = (d: string) => [0, 6].includes(new Date(deDia(d)).getUTCDay())

/** El primer y el último día de una tarea; con una sola fecha, los dos son ese día. Sin fechas, null. */
export function tramo(t: ConFechas): { desde: string; hasta: string } | null {
  const e = t.empieza_at ? diaMadrid(new Date(t.empieza_at)) : null
  const v = t.vence_at ? diaMadrid(new Date(t.vence_at)) : null
  if (!e && !v) return null
  const desde = e && v ? (e < v ? e : v) : (e ?? v)!
  return { desde, hasta: v ?? desde }
}

/**
 * Los días que se dibujan: desde el lunes de lo primero hasta una semana después de lo último, con `delante` días por
 * delante como poco. Hacia atrás, 60 días y hacia delante, un año: lo que cae fuera se ve pegado al borde y con su fecha escrita.
 */
export function rangoGantt(tareas: readonly ConFechas[], ahora: Date = new Date(), delante = 35): { inicio: string; dias: number } {
  const hoy = diaMadrid(ahora)
  let primero = hoy, ultimo = sumarDias(hoy, delante)
  for (const t of tareas) {
    const x = tramo(t)
    if (!x) continue
    if (x.desde < primero) primero = x.desde
    if (x.hasta > ultimo) ultimo = x.hasta
  }
  const suelo = sumarDias(hoy, -60), techo = sumarDias(hoy, 365)
  if (primero < suelo) primero = suelo
  if (ultimo > techo) ultimo = techo
  const inicio = sumarDias(primero, -((new Date(deDia(primero)).getUTCDay() + 6) % 7))
  return { inicio, dias: diasEntre(inicio, ultimo) + 8 }
}

export interface BarraGantt { desde: number; dias: number; /** Empieza antes de lo dibujado. */ antes: boolean; /** Acaba después. */ despues: boolean }
export function barraDe(t: ConFechas, rango: { inicio: string; dias: number }): BarraGantt | null {
  const x = tramo(t)
  if (!x) return null
  const a = diasEntre(rango.inicio, x.desde), b = diasEntre(rango.inicio, x.hasta), tope = rango.dias - 1
  const desde = Math.min(Math.max(a, 0), tope), hasta = Math.min(Math.max(b, 0), tope)
  return { desde, dias: hasta - desde + 1, antes: a < 0, despues: b > tope }
}

export type RenglonGantt =
  | { que: 'grupo'; clave: string; nombre: string; cuantas: number; plegado: boolean }
  | { que: 'tarea'; t: TareaFila; hija: boolean; barra: BarraGantt | null; vencida: boolean }

/** Los renglones en su orden: cada grupo con las suyas por cuándo empiezan, cada subtarea debajo de su tarea y lo que no tiene fecha, al final. */
export function renglones(grupos: readonly GrupoTareas[], rango: { inicio: string; dias: number }, plegados: ReadonlySet<string>, ahora: Date = new Date()): RenglonGantt[] {
  const filas: RenglonGantt[] = []
  const orden = (a: TareaFila, b: TareaFila) => {
    const x = tramo(a), y = tramo(b)
    if (!x || !y) return Number(!x) - Number(!y) || a.titulo.localeCompare(b.titulo, 'es')
    return x.desde.localeCompare(y.desde) || x.hasta.localeCompare(y.hasta) || a.titulo.localeCompare(b.titulo, 'es')
  }
  for (const g of grupos) {
    if (!g.tareas.length) continue
    const plegado = plegados.has(g.clave)
    filas.push({ que: 'grupo', clave: g.clave, nombre: g.nombre, cuantas: g.tareas.length, plegado })
    if (plegado) continue
    const aqui = new Set(g.tareas.map((t) => t.id))
    const poner = (t: TareaFila, hija: boolean) => filas.push({ que: 'tarea', t, hija, barra: barraDe(t, rango), vencida: plazo(t, ahora) === 'vencidas' })
    const ordenadas = [...g.tareas].sort(orden)
    for (const t of ordenadas) {
      if (t.padre_id && aqui.has(t.padre_id)) continue
      poner(t, false)
      for (const h of ordenadas) if (h.padre_id === t.id) poner(h, true)
    }
  }
  return filas
}

/** Mover la barra entera: lo que tenga puesto se mueve los mismos días y conserva su hora. */
export function correr(t: ConFechas, dias: number): CambioFechas {
  const mover = (iso: string) => moverAlDia(iso, sumarDias(diaMadrid(new Date(iso)), dias))
  return { ...(t.empieza_at ? { empieza_at: mover(t.empieza_at) } : {}), ...(t.vence_at ? { vence_at: mover(t.vence_at) } : {}) }
}

/** Tirar de una punta de la barra: el principio nunca pasa del final, ni al revés. */
export function estirar(t: ConFechas, punta: 'inicio' | 'fin', dias: number): CambioFechas {
  const x = tramo(t)
  if (!x) return {}
  if (punta === 'fin') {
    const dia = sumarDias(x.hasta, dias)
    const vence = moverAlDia(t.vence_at, dia < x.desde ? x.desde : dia)
    // La que solo tenía vencimiento gana un principio, para que la barra dure lo que se ve.
    if (t.empieza_at && !pasa(t.empieza_at, vence)) return { vence_at: vence }
    const empieza = instanteMadrid(x.desde, '09:00')
    return { empieza_at: pasa(empieza, vence) ? instanteMadrid(x.desde, '00:00') : empieza, vence_at: vence }
  }
  const dia = sumarDias(x.desde, dias)
  const elegido = dia > x.hasta ? x.hasta : dia
  const empieza = t.empieza_at ? moverAlDia(t.empieza_at, elegido) : instanteMadrid(elegido, '09:00')
  return { empieza_at: t.vence_at && pasa(empieza, t.vence_at) ? instanteMadrid(elegido, '00:00') : empieza }
}

/** Una tarea abierta choca si empieza antes del día en que acaba la que espera (y esa sigue abierta). El mismo día vale. */
export function choca(t: TareaFila | undefined, previa: TareaFila | undefined): boolean {
  if (!t || !previa || !estaAbierta(t.estado) || !estaAbierta(previa.estado)) return false
  const a = tramo(t), b = tramo(previa)
  return !!a && !!b && a.desde < b.hasta
}

/**
 * Coloca cada tarea que choca al día laborable siguiente al que acaba la que espera, con la misma duración, y arrastra a las
 * que esperan a esta. Devuelve solo lo que cambia. Un círculo antiguo no la deja dando vueltas: cada tarea se mueve, como
 * mucho, tantas veces como tareas hay.
 */
export function colocarDetras(tareas: readonly TareaFila[], lazos: readonly Lazo[]): Map<string, CambioFechas> {
  const ahora = new Map(tareas.map((t) => [t.id, t] as const))
  const cambios = new Map<string, CambioFechas>()
  for (let vuelta = 0, movida = true; movida && vuelta < tareas.length; vuelta++) {
    movida = false
    for (const l of lazos) {
      const t = ahora.get(l.tarea_id), previa = ahora.get(l.depende_de)
      if (!choca(t, previa)) continue
      let dia = sumarDias(tramo(previa!)!.hasta, 1)
      while (finde(dia)) dia = sumarDias(dia, 1)
      const c = correr(t!, diasEntre(tramo(t!)!.desde, dia))
      cambios.set(t!.id, { ...cambios.get(t!.id), ...c })
      ahora.set(t!.id, { ...t!, ...c })
      movida = true
    }
  }
  return cambios
}

/** Por qué no se puede poner que «tarea» espere a «previa», o null si se puede. */
export function pegaDelLazo(tarea: string, previa: string, lazos: readonly Lazo[]): string | null {
  if (tarea === previa) return 'Una tarea no puede esperarse a sí misma.'
  if (lazos.some((l) => l.tarea_id === tarea && l.depende_de === previa)) return 'Ya la estaba esperando.'
  const vistas = new Set<string>()
  const cola = [previa]
  while (cola.length) {
    const x = cola.pop()!
    if (x === tarea) return 'Se esperarían la una a la otra y ninguna podría empezar.'
    if (vistas.has(x)) continue
    vistas.add(x)
    for (const l of lazos) if (l.tarea_id === x) cola.push(l.depende_de)
  }
  return null
}

/** Lo hecho de una tarea, de 0 a 100, por sus pasos y sus subtareas. */
export function avance(t: Pick<TareaFila, 'estado' | 'puntos_total' | 'puntos_hechos' | 'subtareas_total' | 'subtareas_hechas'>): number {
  if (t.estado === 'hecha') return 100
  const total = t.puntos_total + t.subtareas_total
  return total ? Math.round((100 * (t.puntos_hechos + t.subtareas_hechas)) / total) : 0
}
