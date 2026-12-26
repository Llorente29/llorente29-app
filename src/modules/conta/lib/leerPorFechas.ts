// src/modules/conta/lib/leerPorFechas.ts
//
// 26/12 · El Libro diario de una empresa con 15.000 asientos al año no terminaba de cargar. Leerlo «página tras página»
// (leerTodas) de un año entero hace que la base ordene y monte los apuntes de TODO el año en cada página: quince páginas,
// quince veces el año. Aquí se lee por tramos de fechas que no se pisan: cada asiento se monta una vez, y varios tramos van a la
// vez. No se esconde nada (regla 7): se lee hasta el final, y lo más reciente llega primero para poder enseñarlo ya.

import { POR_PAGINA } from '@/modules/conta/lib/leerTodas'

/** Cuántos tramos se piden a la vez: acorta la espera sin cargar la base. */
export const TRAMOS_A_LA_VEZ = 4

const DIA = 86_400_000
const aDias = (f: string): number => Date.parse(`${f}T00:00:00Z`) / DIA
const aFecha = (d: number): string => new Date(d * DIA).toISOString().slice(0, 10)

export interface Tramo { desde: string; hasta: string }

/** De `desde` a `hasta`, los dos incluidos, en tramos seguidos de `dias` días, del más reciente al más antiguo. */
export function tramosDeFechas(desde: string, hasta: string, dias: number): Tramo[] {
  const paso = Math.max(1, Math.floor(dias))
  const out: Tramo[] = []
  for (let fin = aDias(hasta), ini = aDias(desde); fin >= ini; fin -= paso) out.push({ desde: aFecha(Math.max(ini, fin - paso + 1)), hasta: aFecha(fin) })
  return out
}

/**
 * Todo lo que hay entre dos fechas, de lo más reciente a lo más antiguo.
 * `primeras` da las POR_PAGINA más recientes; si no llenan la página, no hay más y se acaba ahí. Si la llenan, `alLlegar`
 * recibe lo que ya se puede enseñar y el resto se lee con `delTramo`, que devuelve su tramo ENTERO.
 */
export async function leerPorFechas<T extends { id: string; fecha: string }>(p: {
  desde: string; hasta: string
  primeras: () => Promise<T[]>
  delTramo: (t: Tramo) => Promise<T[]>
  alLlegar?: (filas: T[]) => void
}): Promise<T[]> {
  const primeras = await p.primeras()
  if (primeras.length < POR_PAGINA) return primeras
  // El último día de la primera página puede venir cortado: se vuelve a leer entero con el resto.
  const corte = primeras[primeras.length - 1].fecha
  const enteras = primeras.filter((x) => x.fecha > corte)
  p.alLlegar?.(primeras)
  // Tramos de unas 700 filas al ritmo de lo ya leído, para que casi siempre quepan en una página.
  const dias = aDias(primeras[0].fecha) - aDias(corte) + 1
  const tramos = tramosDeFechas(p.desde, corte, Math.min(31, (dias * 700) / POR_PAGINA))
  const partes: T[][] = new Array(tramos.length)
  let siguiente = 0
  const lector = async () => { while (siguiente < tramos.length) { const i = siguiente++; partes[i] = await p.delTramo(tramos[i]) } }
  await Promise.all(Array.from({ length: Math.min(TRAMOS_A_LA_VEZ, tramos.length) }, lector))
  // Por id: si alguien cambia la fecha de un asiento mientras se lee, no sale dos veces.
  const vistos = new Set<string>()
  return [enteras, ...partes].flat().filter((x) => !vistos.has(x.id) && vistos.add(x.id))
}
