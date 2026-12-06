// src/modules/conta/nucleo/ventanas/estado.ts
//
// E1 · Dónde está cada ventana de la zona de trabajo, cuáles están maximizadas y cuáles minimizadas (por su llave:
// empresa y clave de la pestaña). Se recuerda en la sesión del navegador, como las pestañas.
//
// A01c · Lo guardado de una ventana de tamaño fijo (las que piden su tamaño, como «Mantenimiento de usuarios») lleva
// la marca del tamaño con que se guardó («920x560»). Si la pantalla pide otro tamaño (otra versión, o la de antes, que
// ocupaba toda la zona y no pedía ninguno), lo guardado no vale: sale de su tamaño y centrada. Las ventanas sin tamaño
// fijo no llevan marca y lo guardado les vale siempre, como hasta ahora.

import type { Geometria } from './contexto'

/** Dónde quedó una ventana y, si era de tamaño fijo, con qué tamaño pedido se guardó (`t`, p. ej. «920x560»). */
export interface GeometriaGuardada extends Geometria { t?: string }

export interface EstadoVentanas {
  geometria: Record<string, GeometriaGuardada>
  /** true: maximizada una ventana sin tamaño fijo; texto: maximizada una de tamaño fijo, con la marca de su tamaño. */
  maximizadas: Record<string, true | string>
  minimizadas: Record<string, true>
}

/** La marca de un tamaño pedido («920x560»); sin tamaño pedido, ninguna. */
export const marcaDeTamano = (t: { w: number; h: number } | null | undefined): string | undefined =>
  t ? `${Math.round(t.w)}x${Math.round(t.h)}` : undefined

/**
 * Si lo guardado vale para la ventana tal como es hoy: sin tamaño pedido, siempre; con tamaño pedido, solo si se guardó
 * con ese mismo tamaño (lo de otra versión, o de antes de pedir tamaño, no vale).
 */
export function guardadoVale(marcaGuardada: string | true | undefined, marcaPedida: string | undefined): boolean {
  if (!marcaPedida) return true
  return marcaGuardada === marcaPedida
}

/** La geometría guardada que vale para la ventana (sin la marca), o null: sale donde le toca. */
export function geometriaQueVale(g: GeometriaGuardada | null | undefined, marcaPedida: string | undefined): Geometria | null {
  if (!g || !guardadoVale(g.t, marcaPedida)) return null
  return { x: g.x, y: g.y, w: g.w, h: g.h }
}

/** Si la ventana sale maximizada: lo guardado, si vale para ella. */
export function maximizadaQueVale(m: true | string | undefined, marcaPedida: string | undefined): boolean {
  return m !== undefined && guardadoVale(m, marcaPedida)
}

/** Lo que se guarda al mover o cambiar el tamaño: la geometría con la marca del tamaño pedido, si lo hay. */
export function conMarca(g: Geometria, marcaPedida: string | undefined): GeometriaGuardada {
  const r: GeometriaGuardada = { x: g.x, y: g.y, w: g.w, h: g.h }
  if (marcaPedida) r.t = marcaPedida
  return r
}

const CLAVE = 'folvy.conta.nucleo.ventanas'
const VACIO: EstadoVentanas = { geometria: {}, maximizadas: {}, minimizadas: {} }

const esGeometria = (g: unknown): g is Geometria =>
  !!g && typeof g === 'object' && ['x', 'y', 'w', 'h'].every((k) => Number.isFinite((g as Record<string, unknown>)[k]))

/** Lo guardado, si es válido; si no, ninguna movida, ni maximizada ni minimizada. */
export function leerVentanas(): EstadoVentanas {
  try {
    const g = JSON.parse(window.sessionStorage.getItem(CLAVE) ?? 'null') as Partial<EstadoVentanas> | null
    if (!g || typeof g !== 'object') return VACIO
    return {
      geometria: Object.fromEntries(Object.entries(g.geometria ?? {}).filter(([, v]) => esGeometria(v))
        .map(([k, v]) => [k, conMarca(v, typeof (v as GeometriaGuardada).t === 'string' ? (v as GeometriaGuardada).t : undefined)])),
      maximizadas: Object.fromEntries(Object.entries(g.maximizadas ?? {}).map(([k, v]) => [k, typeof v === 'string' && v ? v : true as const])),
      minimizadas: Object.fromEntries(Object.keys(g.minimizadas ?? {}).map((k) => [k, true as const])),
    }
  } catch {
    return VACIO
  }
}

export function guardarVentanas(v: EstadoVentanas): void {
  try { window.sessionStorage.setItem(CLAVE, JSON.stringify(v)) } catch { /* sin almacén: no se recuerdan al recargar */ }
}

export function sinMinimizar(v: EstadoVentanas, llave: string): EstadoVentanas {
  if (!v.minimizadas[llave]) return v
  const minimizadas = { ...v.minimizadas }
  delete minimizadas[llave]
  return { ...v, minimizadas }
}

/**
 * Maximizar o restaurar, según cómo se ve hoy: una de tamaño fijo con un «maximizada» guardado de otra versión se ve
 * restaurada, así que se maximiza (con la marca de su tamaño).
 */
export function alternarMaximizada(v: EstadoVentanas, llave: string, marcaPedida?: string): EstadoVentanas {
  const maximizadas = { ...v.maximizadas }
  if (maximizadaQueVale(maximizadas[llave], marcaPedida)) delete maximizadas[llave]
  else maximizadas[llave] = marcaPedida ?? true
  return { ...v, maximizadas }
}

/**
 * A01b · Dónde sale, por defecto, una ventana que pide su tamaño: centrada en la zona de trabajo (si no cabe, del
 * ancho o alto de la zona, con su margen), sin subir por encima del borde.
 */
export function centrada(zona: { width: number; height: number }, t: { w: number; h: number }, margen = 12): Geometria {
  const w = Math.max(0, Math.min(t.w, zona.width - 2 * margen))
  const h = Math.max(0, Math.min(t.h, zona.height - 2 * margen))
  return { x: Math.round((zona.width - w) / 2), y: Math.max(0, Math.round((zona.height - h) / 2)), w, h }
}
