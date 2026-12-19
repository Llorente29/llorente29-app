// src/modules/conta/estimacion/listados.ts
//
// LIB1 (19/12) · Los listados de un autónomo en estimación que ERP10 tiene y Sumied tenía apagados: libro de I.V.A.
// (expedidas y recibidas), libro de suplidos y cuenta de resultados, más los meses de actividad de cada año. Todo sale
// de los libros de ingresos y de gastos ya armados (armarLibro): las mismas anotaciones, así que cuadran con ellos y con
// el 130 por construcción. La API de ERP10 no da estos listados (medido 19/12, run 50514347241): el cuadre con ERP10 es
// contra sus PDF/Excel. En céntimos.

import { trimestreDe, type ActividadLibro, type Libro, type Trimestre } from './libro'

export interface FilaIva { clase: 'expedida' | 'recibida'; fecha: string; numero: string; tercero: string; nif: string; base: number; iva: number; total: number; trimestre: Trimestre }
export interface LibroIva {
  filas: FilaIva[]
  repercutido: number; soportado: number; diferencia: number
  porTrimestre: { trimestre: Trimestre; repercutido: number; soportado: number }[]
}

/** Solo documentos (facturas): ni «otros», ni la amortización, ni el personal llevan I.V.A. en el libro. */
const esDocumento = (o: string) => o === 'emitida' || o === 'recibida'

export function libroIva(ingresos: Libro, gastos: Libro): LibroIva {
  const filas: FilaIva[] = []
  for (const a of ingresos.anotaciones) if (esDocumento(a.origen)) filas.push({ clase: 'expedida', fecha: a.fecha, numero: a.numero, tercero: a.tercero, nif: a.nif, base: a.base, iva: a.iva, total: a.total, trimestre: trimestreDe(a.fecha) })
  for (const a of gastos.anotaciones) if (esDocumento(a.origen)) filas.push({ clase: 'recibida', fecha: a.fecha, numero: a.numero, tercero: a.tercero, nif: a.nif, base: a.base, iva: a.iva, total: a.total, trimestre: trimestreDe(a.fecha) })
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
/** Los suplidos de las emitidas (fuera de la base y del I.V.A.; cuentan en la 01 del 130, como ERP10). */
export function libroSuplidos(ingresos: Libro): { filas: FilaSuplido[]; total: number } {
  const filas = ingresos.anotaciones.filter((a) => a.origen === 'emitida' && (a.suplido ?? 0) !== 0)
    .map((a) => ({ fecha: a.fecha, numero: a.numero, tercero: a.tercero, nif: a.nif, suplido: a.suplido ?? 0 }))
  return { filas, total: filas.reduce((s, f) => s + f.suplido, 0) }
}

export interface FilaResultado { trimestre: Trimestre; ingresos: number; gastos: number; rendimiento: number }
/** Cuenta de resultados: ingresos computables (casilla 01, con suplidos) menos gastos deducibles (02), por trimestre y en total. */
export function cuentaResultados(ingresos: Libro, gastos: Libro): { porTrimestre: FilaResultado[]; total: Omit<FilaResultado, 'trimestre'> } {
  const computan = (l: Libro) => new Set(l.porGrupo.filter((g) => g.casilla130).map((g) => g.grupo))
  const porQ = (l: Libro) => {
    const ok = computan(l); const m = new Map<Trimestre, number>()
    for (const a of l.anotaciones) if (a.grupo && ok.has(a.grupo)) m.set(trimestreDe(a.fecha), (m.get(trimestreDe(a.fecha)) ?? 0) + a.base + (a.suplido ?? 0))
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
