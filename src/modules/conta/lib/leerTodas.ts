// src/modules/conta/lib/leerTodas.ts
//
// A25 · Leer un conjunto entero de la base, por páginas. La API de la base
// (PostgREST) devuelve como mucho 1.000 filas por petición y no avisa: una
// lectura de todo el plan de una empresa con 2.026 cuentas se quedaba en las
// 1.000 primeras sin error. Toda lectura de «todas las cuentas», «todos los
// enlaces» o «todos los contactos» de una empresa o de una cuenta pasa por aquí.
//
// Quien llama da la consulta con un orden por una columna única (`id`) y el
// tramo: `(a, b) => tabla('x').select(...).eq(...).order('id').range(a, b)`.
// Sin orden único, las páginas pueden repetir o saltarse filas.

import { textoParaPantalla, type ErrorDeBase } from '@/modules/conta/lib/errorBase'

/** Lo que devuelve la base en una petición. */
export const POR_PAGINA = 1000

type Pagina = PromiseLike<{ data: unknown; error: ErrorDeBase | null }>

/** TIEMPOS (26/12) · Una página que la base corta por tiempo (8 s, con la base cargada un momento) se vuelve a pedir hasta 2 veces: sin esto, una sola
 *  de las 9 páginas del Libro diario de QBO tirada por un pico hacía fallar el libro entero. Otros errores no se reintentan. */
const CORTE_POR_TIEMPO = /canceling statement|statement timeout|timeout|timed out/i
async function pedirConReintento(pedir: (desde: number, hasta: number) => Pagina, desde: number, hasta: number) {
  let r = await pedir(desde, hasta)
  for (let i = 1; i <= 2 && r.error && (r.error.code === '57014' || CORTE_POR_TIEMPO.test(r.error.message ?? '')); i++) {
    await new Promise((ok) => setTimeout(ok, 700 * i))
    r = await pedir(desde, hasta)
  }
  return r
}

/**
 * Pide página tras página (0–999, 1000–1999…) hasta que una trae menos de
 * 1.000 filas, y las junta todas. Si falla cualquier página, lanza el mismo
 * error que `leer`: «No se ha podido leer <que>: …».
 */
export async function leerTodas<T = Record<string, unknown>>(pedir: (desde: number, hasta: number) => Pagina, que: string): Promise<T[]> {
  const todas: T[] = []
  for (let desde = 0; ; desde += POR_PAGINA) {
    const { data, error } = await pedirConReintento(pedir, desde, desde + POR_PAGINA - 1)
    if (error) {
      const prefijo = `No se ha podido leer ${que}`
      throw new Error(`${prefijo}: ${textoParaPantalla(prefijo, error, error.message)}`)
    }
    const filas = (data ?? []) as T[]
    todas.push(...filas)
    if (filas.length < POR_PAGINA) return todas
  }
}

// ── LEC1 (16/12) · Lo mismo, devolviendo el error de la base en vez de lanzarlo ────────────────────────────────────────
//
// El 130 del 1T de Anny salía con 2.741,85 € de gastos en vez de 11.150,52: los libros de estimación leían
// conta_estimacion_grupo (1.239 recibidas guardadas) y conta_estimacion_emitida (21.117 traídas de ERP10) de una vez, y la
// base les daba las 1.000 primeras. Lo que se quedaba fuera parecía «propuesta sin guardar» o «actividad por asignar».
// Las lecturas de los libros que tienen que mirar el código del error (una tabla o columna que aún no existe en una base
// sin la migración) usan estas dos, que devuelven { filas, error } como la base.

/** Página tras página (orden único: termina en `id`), hasta una de menos de 1.000. Si una falla, devuelve su error. */
export async function paginas<T = Record<string, unknown>>(pedir: (desde: number, hasta: number) => Pagina): Promise<{ filas: T[]; error: ErrorDeBase | null }> {
  const filas: T[] = []
  for (let desde = 0; ; desde += POR_PAGINA) {
    const { data, error } = await pedirConReintento(pedir, desde, desde + POR_PAGINA - 1)
    if (error) return { filas, error: error as ErrorDeBase }
    const xs = (data ?? []) as T[]
    filas.push(...xs)
    if (xs.length < POR_PAGINA) return { filas, error: null }
  }
}

/** Los ids, en trozos de 100 (lo que cabe en la dirección de una petición), y cada trozo por páginas. */
export const TROZO_IDS = 100
export async function porTrozos<T = Record<string, unknown>>(ids: readonly string[], pedir: (trozo: string[], desde: number, hasta: number) => Pagina): Promise<{ filas: T[]; error: ErrorDeBase | null }> {
  const filas: T[] = []
  for (let i = 0; i < ids.length; i += TROZO_IDS) {
    const trozo = ids.slice(i, i + TROZO_IDS)
    const r = await paginas<T>((a, b) => pedir(trozo, a, b))
    filas.push(...r.filas)
    if (r.error) return { filas, error: r.error }
  }
  return { filas, error: null }
}
