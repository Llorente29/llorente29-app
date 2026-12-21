// src/modules/conta/barra/mapaBarra.ts
//
// Paso 2 de Sumied (20/12) · LO QUE ENSEÑA LA BARRA CLARA, como datos y nada más (lienzo «El despacho que se hace solo»,
// tablero Hoy): Hoy · Bandeja · Clientes · Campañas · Crecimiento · Panel · Despacho. Cambiar una sección, su nombre o
// adónde lleva es cambiar una línea de aquí.
//
// Cada sección lleva a una pantalla que YA existe (`ruta`, relativa al módulo, la de module.tsx) o a ninguna (null): se ve
// apagada con «Aún no está en Sumied», no se esconde (regla 7). Según se adapte cada módulo, su sección apunta a la nueva.
// Mientras tanto, «Todo Sumied» abre todas las pantallas de hoy (las de la cinta, cinta360/mapaCinta.ts): no se pierde nada.
// La prueba (tests/unit/modules/conta/barra/barra.test.ts) comprueba que cada `ruta` es un `path:` de module.tsx.

import { CONTA } from '@/config/navegacion'

export interface SeccionBarra {
  id: string
  nombre: string
  /** Relativa al módulo. null: aún no hay pantalla. */
  ruta: string | null
  /** Otras rutas (relativas, por su comienzo) en las que esta sección se ve activa. */
  tambien?: readonly string[]
}

const R = CONTA.rutas

export const SECCIONES_BARRA: readonly SeccionBarra[] = [
  { id: 'hoy', nombre: 'Hoy', ruta: R.inicio },
  // Paso 3 (20/12) · La bandeja única (bandeja/). La puerta por la que entra todo (Inicio › Documentos) sigue siendo suya.
  { id: 'bandeja', nombre: 'Bandeja', ruta: R.bandeja, tambien: [R.puerta, R.queEsperas] },
  { id: 'clientes', nombre: 'Clientes', ruta: R.despachoEmpresas, tambien: ['despacho/semaforo-autonomos', R.alta, R.fichaCliente] },
  { id: 'campanas', nombre: 'Campañas', ruta: 'renta', tambien: [R.impuestos] },
  { id: 'crecimiento', nombre: 'Crecimiento', ruta: 'crm/hoy', tambien: ['crm/'] },
  { id: 'panel', nombre: 'Panel', ruta: null },
  { id: 'despacho', nombre: 'Despacho', ruta: R.clientesCuotas, tambien: [R.recibosCobros, R.tarifasGestoria] },
]

/**
 * La sección activa para la pantalla abierta: la de su ruta exacta o, si no, la que la cubre con el comienzo más largo
 * (`inicio/documentos/…` es de Bandeja, no de Hoy); si ninguna, null.
 */
export function seccionDeLaRuta(pathname: string, completa: (relativa: string) => string): string | null {
  const exacta = SECCIONES_BARRA.find((s) => s.ruta !== null && completa(s.ruta) === pathname)
  if (exacta) return exacta.id
  let mejor: { id: string; largo: number } | null = null
  for (const s of SECCIONES_BARRA) {
    for (const r of [s.ruta, ...(s.tambien ?? [])]) {
      if (r === null || r === '') continue
      const base = completa(r).replace(/\/$/, '')
      if ((pathname === base || pathname.startsWith(`${base}/`)) && (!mejor || base.length > mejor.largo)) mejor = { id: s.id, largo: base.length }
    }
  }
  return mejor?.id ?? null
}
