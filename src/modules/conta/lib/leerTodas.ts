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

/**
 * Pide página tras página (0–999, 1000–1999…) hasta que una trae menos de
 * 1.000 filas, y las junta todas. Si falla cualquier página, lanza el mismo
 * error que `leer`: «No se ha podido leer <que>: …».
 */
export async function leerTodas<T = Record<string, unknown>>(pedir: (desde: number, hasta: number) => Pagina, que: string): Promise<T[]> {
  const todas: T[] = []
  for (let desde = 0; ; desde += POR_PAGINA) {
    const { data, error } = await pedir(desde, desde + POR_PAGINA - 1)
    if (error) {
      const prefijo = `No se ha podido leer ${que}`
      throw new Error(`${prefijo}: ${textoParaPantalla(prefijo, error, error.message)}`)
    }
    const filas = (data ?? []) as T[]
    todas.push(...filas)
    if (filas.length < POR_PAGINA) return todas
  }
}
