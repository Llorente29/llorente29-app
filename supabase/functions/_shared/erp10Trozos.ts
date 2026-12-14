// supabase/functions/_shared/erp10Trozos.ts
//
// IMP3 (14/12) · «IMPORTACIÓN EMPRESA» POR TROZOS. El 14/12 Julio importó el fichero de la autónoma (21.176 emitidas, 1.246
// recibidas, 760 otros gastos, de 2018 a 2026) y la función se cayó a los 4 segundos con «CPU Time exceeded»: cada llamada leía
// el .SDB entero, montaba los cuatro libros y los mandaba a la base de una vez. Ahora los libros entran en TROZOS de filas, cada
// uno en su propia llamada: el trozo N de un libro es siempre el mismo (las filas en el orden de su clave de ERP10), así que
// una importación que se para se reanuda en el trozo en que paró, y si se repite uno, la clave de ERP10 (ejercicio, actividad,
// número) hace que lo ya traído no entre dos veces.
//
// Aquí, lo puro: el plan de trozos, el texto de cada uno, y lo que devuelve la base sumado trozo a trozo (las frases del final,
// las mismas que daba la base cuando todo iba en una llamada). Lo prueba tests/conta/imp3/trozos.test.ts.

import type { Libro } from './erp10Libros.ts'
import { ORDEN_LIBROS } from './erp10Libros.ts'

/**
 * Filas por trozo. Medido en local el 14/12 con el fichero de la autónoma (supabase/conta/imp3/importar-local.ts; el fichero,
 * fuera del repositorio): 49 trozos de 500 filas, cada llamada con 182 ms de CPU de media y 309 ms la peor (el tope de la función
 * es de 2 s), y unos 0,6 s de reloj, casi todo en la base (su tope con la sesión de quien importa: 8 s). Con un fichero el doble
 * de grande, el doble de trozos y la peor llamada en 0,6 s de CPU: solo crece lo que cuesta descomprimir.
 */
export const FILAS_POR_TROZO = 500

export interface Trozo { libro: Libro; desde: number; filas: number }

/** Los trozos de los cuatro libros, en su orden (recibidas, otros gastos, emitidas, otros ingresos). */
export function planDeTrozos(cuantas: Partial<Record<Libro, number>>, porTrozo = FILAS_POR_TROZO): Trozo[] {
  const n = Math.max(1, Math.trunc(porTrozo))
  const out: Trozo[] = []
  for (const libro of ORDEN_LIBROS) {
    const total = Math.max(0, Math.trunc(cuantas[libro] ?? 0))
    for (let desde = 0; desde < total; desde += n) out.push({ libro, desde, filas: Math.min(n, total - desde) })
  }
  return out
}

export const NOMBRE_LIBRO_TROZO: Record<Libro, string> = {
  recibida: 'Facturas recibidas', otro_gasto: 'Otros gastos', emitida: 'Facturas emitidas', otro_ingreso: 'Otros ingresos',
}

/** «Facturas emitidas de 2019 a 2020 · trozo 5 de 43» (los años, los de las filas del trozo). */
export function textoTrozo(t: Trozo, i: number, total: number, anios: readonly number[] = []): string {
  const xs = anios.filter((a) => Number.isFinite(a) && a > 0)
  const de = xs.length ? (Math.min(...xs) === Math.max(...xs) ? ` de ${Math.min(...xs)}` : ` de ${Math.min(...xs)} a ${Math.max(...xs)}`) : ''
  return `${NOMBRE_LIBRO_TROZO[t.libro]}${de} · trozo ${i + 1} de ${total}`
}

/** Lo que dice la fila cuando una importación se para en un trozo: dónde, que lo hecho se queda y cómo seguir. */
export function textoParado(dondeParo: string | null, porque: string | null): string {
  const donde = dondeParo ? `Se ha parado en «${dondeParo}»` : 'Se ha parado antes de acabar'
  const por = porque ? ` (${porque.replace(/\.$/, '')})` : ''
  return `${donde}${por}. Lo ya importado se queda y no se duplica: pulsa «Importar» para seguir desde ahí.`
}

// ── Lo traído, sumado trozo a trozo ─────────────────────────────────────────────────────────────────────────────────

type Cuentas = Record<string, number>
export interface Traido {
  recibidas: Cuentas; otros_gastos: Cuentas; emitidas: Cuentas; otros_ingresos: Cuentas
  sin_atar_gastos: number; sin_atar_ingresos: number
  /** Por ejercicio, lo que cuenta la base («emitidas_nuevas», «recibidas_ya»…). */
  por_ejercicio: Record<string, Cuentas>
  /** Cuántos trozos han entrado. */
  trozos: number
}

export const traidoVacio = (): Traido => ({ recibidas: {}, otros_gastos: {}, emitidas: {}, otros_ingresos: {}, sin_atar_gastos: 0, sin_atar_ingresos: 0, por_ejercicio: {}, trozos: 0 })

const n = (x: unknown) => { const v = Number(x); return Number.isFinite(v) ? v : 0 }
function sumar(a: Cuentas, b: unknown): Cuentas {
  const out = { ...a }
  if (b && typeof b === 'object') for (const [k, v] of Object.entries(b as Record<string, unknown>)) if (typeof v === 'number' || typeof v === 'string') out[k] = n(out[k]) + n(v)
  return out
}

/**
 * Lo que devuelve la base de un trozo, sumado a lo que ya había. `lado`: 'gastos' (conta_estimacion_traer_erp10: recibidas y
 * otros gastos) o 'ingresos' (conta_estimacion_traer_erp10_ingresos: emitidas y otros ingresos).
 */
export function sumarTraido(acc: Traido, lado: 'gastos' | 'ingresos', r: Record<string, unknown>): Traido {
  const out: Traido = { ...acc, por_ejercicio: { ...acc.por_ejercicio }, trozos: acc.trozos + 1 }
  if (lado === 'gastos') {
    out.recibidas = sumar(acc.recibidas, r.recibidas)
    out.otros_gastos = sumar(acc.otros_gastos, r.otros)
    out.sin_atar_gastos = acc.sin_atar_gastos + n((r.actividades as Record<string, unknown> | undefined)?.documentos_sin_atar)
  } else {
    out.emitidas = sumar(acc.emitidas, r.emitidas)
    out.otros_ingresos = sumar(acc.otros_ingresos, r.otros)
    out.sin_atar_ingresos = acc.sin_atar_ingresos + n(r.documentos_sin_atar)
  }
  const pe = r.por_ejercicio
  if (pe && typeof pe === 'object') for (const [ej, c] of Object.entries(pe as Record<string, unknown>)) out.por_ejercicio[ej] = sumar(out.por_ejercicio[ej] ?? {}, c)
  return out
}

const plural = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`

/** Las dos frases de lo traído, como las da la base cuando todo va en una llamada («Traídas 21.176 facturas emitidas y …»). */
export function textosTraido(a: Traido): string[] {
  const out: string[] = []
  const r = a.recibidas, og = a.otros_gastos, e = a.emitidas, oi = a.otros_ingresos
  const fin = (ya: number, mal: number) => `${ya > 0 ? ` Ya traído antes: ${ya}.` : ''}${mal > 0 ? ` No ${mal === 1 ? 'entra' : 'entran'}: ${mal} (abajo, por qué).` : ''}`
  if (Object.keys(r).length || Object.keys(og).length || a.sin_atar_gastos) {
    const rc = n(r.casadas), oc = n(og.casados)
    out.push(`Traídas ${plural(n(r.nuevas) + rc, 'factura recibida', 'facturas recibidas')}${rc > 0 ? ` (${rc} ya ${rc === 1 ? 'estaba' : 'estaban'} en Sumied: guardadas con lo de ERP10, sin duplicar)` : ''}`
      + ` y ${plural(n(og.nuevos) + oc, 'otro gasto', 'otros gastos')}${oc > 0 ? ` (${oc} ya ${oc === 1 ? 'estaba apuntado' : 'estaban apuntados'} aquí)` : ''}.`
      + fin(n(r.ya) + n(og.ya), n(r.no_entran) + n(og.no_entran) + a.sin_atar_gastos))
  }
  if (Object.keys(e).length || Object.keys(oi).length || a.sin_atar_ingresos) {
    const ec = n(e.casadas), oc = n(oi.casados)
    out.push(`Traídas ${plural(n(e.nuevas) + ec, 'factura emitida', 'facturas emitidas')}${ec > 0 ? ` (${ec} ya ${ec === 1 ? 'estaba emitida' : 'estaban emitidas'} en Sumied: no se duplican)` : ''}`
      + ` y ${plural(n(oi.nuevos) + oc, 'otro ingreso', 'otros ingresos')}${oc > 0 ? ` (${oc} ya ${oc === 1 ? 'estaba apuntado' : 'estaban apuntados'} aquí)` : ''}.`
      + fin(n(e.ya) + n(oi.ya), n(e.no_entran) + n(oi.no_entran) + a.sin_atar_ingresos))
  }
  return out
}

/** Los avisos de la base, sin repetir (cada trozo repite el de una actividad sin atar), con un tope. */
export function juntarAvisos(ya: readonly string[], nuevos: readonly unknown[], tope = 2000): string[] {
  const vistos = new Set(ya)
  const out = [...ya]
  for (const x of nuevos) {
    const s = String(x ?? '')
    if (!s || vistos.has(s)) continue
    if (out.length >= tope) break
    vistos.add(s); out.push(s)
  }
  return out
}

/**
 * Un error de la base que no se arregla repitiendo (falta una función, una tabla, un permiso): los libros no entran, se dice en
 * la comprobación y se sigue al final. Cualquier otro (un corte, un tiempo agotado) para la importación en ese trozo, que se
 * puede reanudar.
 */
export const errorQueNoSeArreglaRepitiendo = (m: string) => /function|schema|relation|column|permission|does not exist/i.test(m)
