// src/modules/conta/nucleo/ventanas/estado.ts
//
// E1 · Dónde está cada ventana de la zona de trabajo, cuáles están maximizadas y cuáles minimizadas (por su llave:
// empresa y clave de la pestaña). Se recuerda en la sesión del navegador, como las pestañas.

import type { Geometria } from './contexto'

export interface EstadoVentanas {
  geometria: Record<string, Geometria>
  maximizadas: Record<string, true>
  minimizadas: Record<string, true>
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
      geometria: Object.fromEntries(Object.entries(g.geometria ?? {}).filter(([, v]) => esGeometria(v))),
      maximizadas: Object.fromEntries(Object.keys(g.maximizadas ?? {}).map((k) => [k, true as const])),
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

export function alternarMaximizada(v: EstadoVentanas, llave: string): EstadoVentanas {
  const maximizadas = { ...v.maximizadas }
  if (maximizadas[llave]) delete maximizadas[llave]; else maximizadas[llave] = true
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
