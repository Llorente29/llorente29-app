// src/modules/conta/renta/pantalla/lista.ts
//
// Renta · R3 · La lógica pura de la lista: contadores por estado, las cuatro tarjetas de cifra, la tendencia, el ritmo de la
// campaña y el «último cálculo». Nada de esto lee la base ni inventa fechas: lo que no tiene fecha real (hoy, los ejemplos
// inventados) devuelve `null` y la pantalla no lo pinta (diseno_premium.md §5.1). «Desfasado» NO está aquí: es derivado y
// está A COMPROBAR contra la base antes de usarlo (§5.1).
import { ESTADOS, esEstado, type EstadoDeclaracion } from './estados'
import { sentido } from './formato'

/** Una fila de la lista, venga de donde venga (hoy los ejemplos; mañana `conta_renta_declaracion`). */
export interface FilaLista {
  id: string
  /** Quién declara: uno o dos nombres (la pareja). Vacío = sin declarante («?»). */
  quien: string[]
  /** Línea pequeña bajo el nombre. */
  subtitulo: string
  /** Una frase más, solo en ordenador (en los ejemplos, lo que enseñan del motor). */
  detalle?: string
  /** Cómo tributa, ya escrito. */
  tributacion: string
  /** `conta_renta_declaracion.estado`; `null` si la fila no tiene (los ejemplos inventados). */
  estado: EstadoDeclaracion | null
  /** Resultado en céntimos (0670: negativo = a devolver); `null` = sin calcular. */
  resultadoCents: number | null
  /** `conta_renta_calculo.calculado_at` del último cálculo; `null` = sin fecha real. */
  calculadoAt: string | null
  /** `conta_renta_declaracion.presentada_at`; `null` = sin fecha real. */
  presentadaAt: string | null
}

export type FiltroEstado = EstadoDeclaracion | 'todas'

/** `?estado=` → filtro. Lo que no sea uno de los seis estados vale «todas». */
export function leerFiltro(v: string | null | undefined): FiltroEstado {
  return v && esEstado(v) ? v : 'todas'
}

export function contarPorEstado(filas: readonly FilaLista[]): Record<EstadoDeclaracion, number> {
  const n = Object.fromEntries(ESTADOS.map((e) => [e, 0])) as Record<EstadoDeclaracion, number>
  for (const f of filas) if (f.estado) n[f.estado] += 1
  return n
}

export function filtrar(filas: readonly FilaLista[], filtro: FiltroEstado): FilaLista[] {
  return filtro === 'todas' ? [...filas] : filas.filter((f) => f.estado === filtro)
}

/** Lo que pide trabajo, primero (orden del estado); a igual estado, el orden de entrada. Sin estado, al final y sin tocar. */
export function ordenarPorTrabajo(filas: readonly FilaLista[]): FilaLista[] {
  const peso = (f: FilaLista) => (f.estado ? ESTADOS.indexOf(f.estado) : ESTADOS.length)
  return filas.map((f, i) => ({ f, i })).sort((a, b) => peso(a.f) - peso(b.f) || a.i - b.i).map((x) => x.f)
}

const DIA_MS = 86_400_000

/** El día (AAAA-MM-DD) de un instante, en Europe/Madrid: los instantes de la base están en UTC (regla 4). */
export function diaMadrid(iso: string): string {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' })
  return f.format(new Date(iso))
}

const tiempo = (iso: string | null): number | null => {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}

export interface Tarjetas {
  devolver: { n: number; totalCents: number; mayorCents: number | null; nuevas7d: number | null }
  ingresar: { n: number; totalCents: number; mayorCents: number | null; nuevas7d: number | null }
  porRevisar: { n: number; masParadaDias: number | null; faltanDatos: number; porCalcular: number } | null
  presentadas: { n: number; de: number; pct: number; rectificadas: number } | null
}

/** Cuántas de estas filas se calcularon en los últimos `dias` días; `null` si ninguna trae fecha (no se inventa). */
export function nuevasEnDias(filas: readonly FilaLista[], ahora: Date, dias = 7): number | null {
  const ts = filas.map((f) => tiempo(f.calculadoAt))
  if (ts.every((t) => t === null)) return null
  const desde = ahora.getTime() - dias * DIA_MS
  return ts.filter((t) => t !== null && t >= desde && t <= ahora.getTime()).length
}

function porSentido(filas: readonly FilaLista[], s: 'devolver' | 'ingresar', ahora: Date) {
  const con = filas.filter((f) => f.resultadoCents !== null && sentido(f.resultadoCents) === s)
  const abs = con.map((f) => Math.abs(f.resultadoCents!))
  return {
    n: con.length,
    totalCents: abs.reduce((a, b) => a + b, 0),
    mayorCents: abs.length ? Math.max(...abs) : null,
    nuevas7d: nuevasEnDias(con, ahora),
  }
}

/**
 * Las cuatro tarjetas. «Por revisar» y «Presentadas» son de estado: sin estado en ninguna fila (los ejemplos) valen `null`
 * y la pantalla dice por qué en vez de poner un cero que parezca un dato.
 */
export function tarjetas(filas: readonly FilaLista[], ahora: Date): Tarjetas {
  const hayEstado = filas.some((f) => f.estado !== null)
  const por = contarPorEstado(filas)
  let porRevisar: Tarjetas['porRevisar'] = null
  let presentadas: Tarjetas['presentadas'] = null
  if (hayEstado) {
    const paradas = filas.filter((f) => f.estado === 'calculada').map((f) => tiempo(f.calculadoAt)).filter((t): t is number => t !== null)
    porRevisar = {
      n: por.calculada,
      masParadaDias: paradas.length ? Math.max(0, Math.floor((ahora.getTime() - Math.min(...paradas)) / DIA_MS)) : null,
      faltanDatos: por.borrador,
      porCalcular: por.datos_completos,
    }
    const de = filas.length
    presentadas = { n: por.presentada, de, pct: de ? Math.round((por.presentada / de) * 100) : 0, rectificadas: por.rectificada }
  }
  return { devolver: porSentido(filas, 'devolver', ahora), ingresar: porSentido(filas, 'ingresar', ahora), porRevisar, presentadas }
}

export interface PuntoRitmo { dia: string; calculadas: number; presentadas: number }

const sumaDia = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10)

/**
 * «Ritmo de la campaña»: calculadas y presentadas, acumulado por día (Europe/Madrid), desde el primer día con fecha hasta
 * `hasta`. Sin ninguna fecha real devuelve `[]` y el gráfico no se pinta.
 */
export function ritmo(filas: readonly FilaLista[], hasta: Date): PuntoRitmo[] {
  const calc = filas.map((f) => f.calculadoAt).filter((v): v is string => tiempo(v) !== null).map(diaMadrid)
  const pres = filas.map((f) => f.presentadaAt).filter((v): v is string => tiempo(v) !== null).map(diaMadrid)
  const todos = [...calc, ...pres].sort()
  if (!todos.length) return []
  const fin = diaMadrid(hasta.toISOString())
  const ultimo = todos[todos.length - 1] > fin ? todos[todos.length - 1] : fin
  const out: PuntoRitmo[] = []
  for (let d = todos[0]; d <= ultimo; d = sumaDia(d, 1)) {
    out.push({ dia: d, calculadas: calc.filter((x) => x <= d).length, presentadas: pres.filter((x) => x <= d).length })
  }
  return out
}

/** Los últimos `dias` días del ritmo (acumulado absoluto, no se reinicia); `null` = toda la campaña. */
export function recortarRitmo(puntos: readonly PuntoRitmo[], dias: number | null): PuntoRitmo[] {
  return dias === null ? [...puntos] : puntos.slice(-dias)
}

/** «Último cálculo» de una fila: «17/12/2026 10:31» en hora de Madrid; sin fecha real, `null` (no se escribe nada). */
export function textoUltimoCalculo(iso: string | null): string | null {
  const t = tiempo(iso)
  if (t === null) return null
  const f = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  return f.format(new Date(t)).replace(',', '')
}

export function hayFechasReales(filas: readonly FilaLista[]): boolean {
  return filas.some((f) => tiempo(f.calculadoAt) !== null || tiempo(f.presentadaAt) !== null)
}
