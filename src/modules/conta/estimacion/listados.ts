// src/modules/conta/estimacion/listados.ts
//
// LIB1 (19/12) · Los listados de un autónomo en estimación que ERP10 tiene y Sumied tenía apagados: libro de I.V.A.
// (expedidas y recibidas), libro de suplidos y cuenta de resultados, más los meses de actividad de cada año. Todo sale
// de los libros de ingresos y de gastos ya armados (armarLibro): las mismas anotaciones, así que cuadran con ellos y con
// el 130 por construcción. La API de ERP10 no da estos listados (medido 19/12, run 50514347241): el cuadre con ERP10 es
// contra sus PDF/Excel. En céntimos.

import { operacionRecibida } from './recibidas'
import { computaDe, computaPorGrupo, trimestreDe, type ActividadLibro, type Anotacion, type Grupo, type Libro, type Trimestre } from './libro'

export interface FilaIva { clase: 'expedida' | 'recibida'; fecha: string; numero: string; tercero: string; nif: string; base: number; iva: number; total: number; trimestre: Trimestre }
export interface LibroIva {
  filas: FilaIva[]
  repercutido: number; soportado: number; diferencia: number
  porTrimestre: { trimestre: Trimestre; repercutido: number; soportado: number }[]
}

/** Solo documentos (facturas): ni «otros», ni la amortización, ni el personal llevan I.V.A. en el libro. */
const esDocumento = (o: string) => o === 'emitida' || o === 'recibida'

/**
 * Como el listado de ERP10 (cuadre 19/12): el total de una fila es base + cuota; una emitida anulada (todo a 0) no sale;
 * y las autofacturas de la UE o de inversión del sujeto pasivo (recibidas autoliquidadas) salen TAMBIÉN en expedidas,
 * con su base y su cuota, además de en recibidas.
 */
export function libroIva(ingresos: Libro, gastos: Libro): LibroIva {
  const filas: FilaIva[] = []
  const fila = (clase: FilaIva['clase'], a: Libro['anotaciones'][number]): FilaIva => ({ clase, fecha: a.fecha, numero: a.numero, tercero: a.tercero, nif: a.nif, base: a.base, iva: a.iva, total: a.base + a.iva, trimestre: trimestreDe(a.fecha) })
  for (const a of ingresos.anotaciones) if (esDocumento(a.origen) && !(a.base === 0 && a.iva === 0 && a.total === 0)) filas.push(fila('expedida', a))
  // Una factura repartida en varios grupos da una anotación por parte: se decide por la factura entera, no por parte.
  const enteras = new Map<string, { nif: string; base: number; iva: number; retencion: number; total: number }>()
  for (const a of gastos.anotaciones) {
    if (a.origen !== 'recibida') continue
    const x = enteras.get(a.id) ?? { nif: a.nif, base: 0, iva: 0, retencion: 0, total: 0 }
    x.base += a.base; x.iva += a.iva; x.retencion += a.retencion; x.total += a.total
    enteras.set(a.id, x)
  }
  for (const a of gastos.anotaciones) {
    if (!esDocumento(a.origen)) continue
    filas.push(fila('recibida', a))
    const e = enteras.get(a.id)
    if (e && operacionRecibida(e) !== 'Operaciones interiores') filas.push(fila('expedida', a))
  }
  filas.sort((x, y) => x.clase.localeCompare(y.clase) || x.fecha.localeCompare(y.fecha) || x.numero.localeCompare(y.numero, 'es', { numeric: true }))
  const q = new Map<Trimestre, { trimestre: Trimestre; repercutido: number; soportado: number }>()
  for (const f of filas) {
    const x = q.get(f.trimestre) ?? { trimestre: f.trimestre, repercutido: 0, soportado: 0 }
    if (f.clase === 'expedida') x.repercutido += f.iva; else x.soportado += f.iva
    q.set(f.trimestre, x)
  }
  const repercutido = filas.filter((f) => f.clase === 'expedida').reduce((s, f) => s + f.iva, 0)
  const soportado = filas.filter((f) => f.clase === 'recibida').reduce((s, f) => s + f.iva, 0)
  return { filas, repercutido, soportado, diferencia: repercutido - soportado, porTrimestre: [...q.values()].sort((a, b) => a.trimestre - b.trimestre) }
}

export interface FilaSuplido { fecha: string; numero: string; tercero: string; nif: string; suplido: number }
/** Los suplidos de las emitidas (fuera de la base y del I.V.A.; cuentan en la 01 del 130, como ERP10, salvo los `suplidoFuera`, que ERP10 lleva en un grupo que no computa). */
export function libroSuplidos(ingresos: Libro): { filas: FilaSuplido[]; total: number } {
  const filas = ingresos.anotaciones.filter((a) => a.origen === 'emitida' && (a.suplido ?? a.suplidoFuera ?? 0) !== 0)
    .map((a) => ({ fecha: a.fecha, numero: a.numero, tercero: a.tercero, nif: a.nif, suplido: a.suplido ?? a.suplidoFuera ?? 0 }))
  return { filas, total: filas.reduce((s, f) => s + f.suplido, 0) }
}

export interface FilaResultado { trimestre: Trimestre; ingresos: number; gastos: number; rendimiento: number }
/** Cuenta de resultados: ingresos computables (casilla 01, con suplidos) menos gastos deducibles (02), por trimestre y en total. */
export function cuentaResultados(ingresos: Libro, gastos: Libro): { porTrimestre: FilaResultado[]; total: Omit<FilaResultado, 'trimestre'> } {
  const computan = (l: Libro) => new Set(l.porGrupo.filter((g) => g.casilla130).map((g) => g.grupo))
  const porQ = (l: Libro) => {
    const ok = computan(l); const m = new Map<Trimestre, number>()
    const sumar = (a: Anotacion, x: number) => m.set(trimestreDe(a.fecha), (m.get(trimestreDe(a.fecha)) ?? 0) + x)
    for (const a of l.anotaciones) {
      for (const c of computaPorGrupo(a)) if (c.grupo && ok.has(c.grupo)) sumar(a, c.importe)  // REQ3, COM1
      if (a.suplido && a.grupo && ok.has(a.grupo)) sumar(a, a.suplido)
    }
    return m
  }
  const i = porQ(ingresos), g = porQ(gastos)
  const porTrimestre = ([1, 2, 3, 4] as Trimestre[]).filter((q) => i.has(q) || g.has(q))
    .map((q) => ({ trimestre: q, ingresos: i.get(q) ?? 0, gastos: g.get(q) ?? 0, rendimiento: (i.get(q) ?? 0) - (g.get(q) ?? 0) }))
  return { porTrimestre, total: { ingresos: ingresos.computable, gastos: gastos.computable, rendimiento: ingresos.computable - gastos.computable } }
}

/** Los meses (1–12) en que una actividad estuvo viva en un año, por su fecha de inicio y de fin (ERP10 no da otra cosa por API). */
export function mesesDeActividad(a: Pick<ActividadLibro, 'inicio' | 'fin'>, anio: number): number[] {
  const m: number[] = []
  for (let k = 1; k <= 12; k++) {
    const primero = `${anio}-${String(k).padStart(2, '0')}-01`
    const ultimo = `${anio}-${String(k).padStart(2, '0')}-31`
    if ((!a.inicio || a.inicio <= ultimo) && (!a.fin || a.fin >= primero)) m.push(k)
  }
  return m
}
const NOMBRES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export function textoMeses(meses: readonly number[]): string {
  if (meses.length === 0) return 'sin actividad'
  if (meses.length === 12) return 'todo el año'
  const tramos: string[] = []; let ini = meses[0], prev = meses[0]
  for (const k of [...meses.slice(1), 99]) {
    if (k === prev + 1) { prev = k; continue }
    tramos.push(ini === prev ? NOMBRES[ini - 1] : `${NOMBRES[ini - 1]}–${NOMBRES[prev - 1]}`); ini = prev = k
  }
  return tramos.join(', ')
}


// ── Cuenta de resultados con detalle (como ERP10): una línea por concepto oficial y una columna por mes ────────────────

export interface LineaResultado { codigo: string; concepto: string; /** Céntimos, enero..diciembre. */ meses: number[]; total: number }
export interface ResultadosMensual {
  ingresos: LineaResultado[]; gastos: LineaResultado[]
  totalIngresos: LineaResultado; totalGastos: LineaResultado; rendimiento: LineaResultado
  /** Lo que el libro tiene sin grupo (o con uno que no está en el catálogo): sale aparte, nunca se esconde (regla 7). */
  sinClasificar: LineaResultado[]
}

const MESES_12 = () => new Array<number>(12).fill(0)
const sumaMeses = (xs: readonly number[][]) => MESES_12().map((_, m) => xs.reduce((s, x) => s + x[m], 0))
const linea = (codigo: string, concepto: string, meses: number[]): LineaResultado => ({ codigo, concepto, meses, total: meses.reduce((s, x) => s + x, 0) })

/** Reparte `importe` en `n` partes enteras; el resto de céntimos, en la última. */
function repartir(importe: number, n: number): number[] {
  const base = Math.trunc(importe / n)
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? importe - base * (n - 1) : base))
}

/** Grupo de «Otros ingresos» en el catálogo oficial: ahí caen los suplidos (cuadre ERP10 19/12). */
const GRUPO_SUPLIDOS = '07'

function porMeses(l: Libro, grupos: readonly Grupo[]) {
  const mapa = new Map<string, number[]>(); const sin = MESES_12()
  const cat = new Map(grupos.map((g) => [g.codigo, g]))
  // COM1 · El I.V.A. que va al gasto, en su línea (el grupo 19), como ERP10.
  const apuntes = l.anotaciones.flatMap((a) => (a.ivaGasto ? computaPorGrupo(a).map((c) => ({ ...a, grupo: c.grupo, gasto: c.importe, ivaGasto: undefined })) : [a]))
  for (const a of apuntes) {
    const g = a.grupo ? cat.get(a.grupo) : undefined
    const m = Number(a.fecha.slice(5, 7)) - 1
    // Los suplidos van a «Otros ingresos» (grupo 07), como ERP10; la base, a su grupo.
    const suplido = a.suplido ?? 0
    const g07 = suplido !== 0 ? cat.get(GRUPO_SUPLIDOS) : undefined
    if (g07?.casilla130) { const v7 = mapa.get(GRUPO_SUPLIDOS) ?? MESES_12(); v7[m] += suplido; mapa.set(GRUPO_SUPLIDOS, v7) }
    const importe = computaDe(a) + (g07?.casilla130 ? 0 : suplido)  // REQ3: el gasto de ERP10 de una traída
    // La amortización del libro es trimestral (último día del trimestre); ERP10 la lleva mensual: sus tres meses.
    const reparto: Array<[number, number]> = a.origen === 'amortizacion'
      ? repartir(importe, 3).map((x, i) => [Math.floor(m / 3) * 3 + i, x] as [number, number])
      : [[m, importe]]
    if (!g) { for (const [i, x] of reparto) sin[i] += x; continue }
    if (!g.casilla130) continue // IVA y bien de inversión: no son línea de la cuenta de resultados
    const v = mapa.get(g.codigo) ?? MESES_12()
    for (const [i, x] of reparto) v[i] += x
    mapa.set(g.codigo, v)
  }
  return { mapa, sin }
}

/**
 * Cuenta de resultados como la de ERP10: todos los conceptos oficiales (también a cero) y los doce meses. Los grupos que no
 * computan (el I.V.A. devengado) salen a cero como en ERP10; el bien de inversión (29) no es una línea. Incluye amortización, personal y
 * existencias (grupos 02 y 09) si vienen en los libros como anotaciones.
 */
export function cuentaResultadosMensual(ingresos: Libro, gastos: Libro, gruposI: readonly Grupo[], gruposG: readonly Grupo[]): ResultadosMensual {
  const arma = (l: Libro, gs: readonly Grupo[]) => {
    const { mapa, sin } = porMeses(l, gs)
    const lineas = gs.filter((g) => g.casilla130 || g.noComputa).map((g) => linea(g.codigo, g.tipoOficial.toUpperCase(), mapa.get(g.codigo) ?? MESES_12()))
    return { lineas, sin }
  }
  const i = arma(ingresos, gruposI), g = arma(gastos, gruposG)
  const totI = linea('', 'TOTAL INGRESOS', sumaMeses(i.lineas.map((x) => x.meses)))
  const totG = linea('', 'TOTAL GASTOS', sumaMeses(g.lineas.map((x) => x.meses)))
  return {
    ingresos: i.lineas, gastos: g.lineas, totalIngresos: totI, totalGastos: totG,
    rendimiento: linea('', 'RENDIMIENTO NETO', totI.meses.map((x, m) => x - totG.meses[m])),
    sinClasificar: [linea('', 'INGRESOS SIN CLASIFICAR (no entran en el rendimiento)', i.sin), linea('', 'GASTOS SIN CLASIFICAR (no entran en el rendimiento)', g.sin)].filter((l) => l.meses.some((x) => x !== 0)),
  }
}
