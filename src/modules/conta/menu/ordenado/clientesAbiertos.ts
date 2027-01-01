// src/modules/conta/menu/ordenado/clientesAbiertos.ts
//
// «Ordenar Sumied», paso 1 · Los clientes abiertos: una pestaña por cliente, con su color, que recuerda por dónde iba. Por
// cuenta y en esta ventana del navegador (sessionStorage), como las pantallas abiertas (pestanasAbiertas.ts).

import { useCallback, useSyncExternalStore } from 'react'
import { COLORES_DE_SERIE, numeroDeSerie } from '@/modules/conta/marco/colorEmpresa'

export interface ClienteAbierto {
  /** La ficha del cliente, si la tiene (la empresa propia no siempre). */
  ficha: string | null
  /** Su empresa en Sumied, si se le lleva la contabilidad aquí. */
  empresa: string | null
  nombre: string
  nif: string | null
  /** Uno de los ocho de serie. Dos clientes abiertos no lo comparten mientras quede uno libre. */
  color: number
  /** Por dónde iba. */
  url: string
}
/** `despacho`: por dónde iba en lo de todos. */
export interface Abiertos { clientes: readonly ClienteAbierto[]; despacho: string | null }
const NADA: Abiertos = { clientes: [], despacho: null }
/** A partir de aquí se va el que lleva más tiempo abierto sin ser el de ahora: caben en una fila que se puede leer. */
export const TOPE_CLIENTES = 12

export type QuienEs = Pick<ClienteAbierto, 'ficha' | 'empresa'>
export const esElMismo = (a: QuienEs, b: QuienEs): boolean => (a.ficha !== null && a.ficha === b.ficha) || (a.empresa !== null && a.empresa === b.empresa)
export const colorDe = (n: number): string => `var(--s-empresa-${n})`

/** El suyo de siempre (por su inicial); si ya lo lleva otro abierto, el siguiente libre. */
export function colorLibre(nombre: string, abiertos: readonly ClienteAbierto[]): number {
  const suyo = numeroDeSerie(nombre)
  const cogidos = new Set(abiertos.map((c) => c.color))
  for (let i = 0; i < COLORES_DE_SERIE; i++) { const n = ((suyo - 1 + i) % COLORES_DE_SERIE) + 1; if (!cogidos.has(n)) return n }
  return suyo
}

/** Se está en un cliente: se abre su pestaña, o se apunta por dónde va. No cambia de sitio, de nombre ni de color. */
export function abrirCliente(a: Abiertos, c: Omit<ClienteAbierto, 'color'>): Abiertos {
  const i = a.clientes.findIndex((x) => esElMismo(x, c))
  if (i >= 0) {
    const ya = a.clientes[i]
    const nuevo = { ...ya, url: c.url, ficha: c.ficha ?? ya.ficha, empresa: c.empresa ?? ya.empresa, nif: c.nif ?? ya.nif }
    return { ...a, clientes: a.clientes.map((x, j) => (j === i ? nuevo : x)) }
  }
  const quedan = a.clientes.slice(Math.max(0, a.clientes.length - TOPE_CLIENTES + 1))
  return { ...a, clientes: [...quedan, { ...c, color: colorLibre(c.nombre, quedan) }] }
}
export const cerrarCliente = (a: Abiertos, c: QuienEs): Abiertos => ({ ...a, clientes: a.clientes.filter((x) => !esElMismo(x, c)) })

export function leerAbiertos(texto: string | null): Abiertos {
  try {
    const v = JSON.parse(texto ?? 'null') as Partial<Abiertos> | null
    if (!v || !Array.isArray(v.clientes)) return NADA
    return {
      clientes: v.clientes.filter((c) => typeof c?.nombre === 'string' && typeof c?.url === 'string' && typeof c?.color === 'number' && (c.ficha || c.empresa)).slice(-TOPE_CLIENTES),
      despacho: typeof v.despacho === 'string' ? v.despacho : null,
    }
  } catch { return NADA }
}

const clave = (cuenta: string | null) => `sumied:menu:clientes:${cuenta ?? '-'}`
const guardados = new Map<string, Abiertos>()
const oyentes = new Set<() => void>()
function leer(k: string): Abiertos {
  const ya = guardados.get(k)
  if (ya) return ya
  let texto: string | null = null
  try { texto = sessionStorage.getItem(k) } catch { /* sin almacén: solo en memoria */ }
  const a = leerAbiertos(texto)
  guardados.set(k, a)
  return a
}

export function useClientesAbiertos(cuenta: string | null) {
  const k = clave(cuenta)
  const abiertos = useSyncExternalStore((f) => { oyentes.add(f); return () => { oyentes.delete(f) } }, () => leer(k), () => leer(k))
  const poner = useCallback((como: (a: Abiertos) => Abiertos) => {
    const antes = leer(k)
    const nuevo = como(antes)
    if (nuevo === antes || JSON.stringify(nuevo) === JSON.stringify(antes)) return
    guardados.set(k, nuevo)
    try { sessionStorage.setItem(k, JSON.stringify(nuevo)) } catch { /* sin almacén: solo en memoria */ }
    oyentes.forEach((f) => f())
  }, [k])
  return { abiertos, poner }
}
