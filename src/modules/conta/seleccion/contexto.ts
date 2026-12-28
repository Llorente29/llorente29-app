// src/modules/conta/seleccion/contexto.ts
//
// E7a · El contexto de «Selección de empresa» (lo da SeleccionEmpresaProveedor, en menu/MarcoMenu): abrir la ventana, la
// lista que comparten la ventana y Despacho › Empresas, abrir y fijar una empresa. Y la tecla, Ctrl E.

import { createContext, useContext } from 'react'
import type { Persona } from '@/modules/conta/services/seleccionEmpresaService'
import type { CuentaMia } from '@/modules/multitenancy/lib/misEmpresas'
import type { EmpresaLista, ListaSeleccion } from './modelo'

export interface ValorSeleccion {
  /** Abre la ventana (el botón de las dos flechas, Ctrl E). */
  abrirVentana: () => void
  abierta: boolean
  lista: ListaSeleccion | null
  error: string | null
  recargar: () => void
  /** Abre una empresa: la cambia arriba, o abre su cuenta. Devuelve por qué no, si no se puede. */
  abrir: (e: EmpresaLista) => Promise<string | null>
  /** La estrella. */
  fijar: (e: EmpresaLista) => Promise<void>
  personas: Persona[]
  /** Las cuentas de quien entra (mis_empresas). Con más de una, la ventana lleva una pestaña por cuenta. */
  cuentas: CuentaMia[]
  /**
   * E7a2 · La lista completa de OTRO despacho de quien entra (su pestaña): null mientras no se ha leído; 'error' si no se
   * ha podido leer. pedirLista la lee (una vez cada vez que se abre la ventana).
   */
  listaDe: (despacho: string) => ListaSeleccion | 'error' | null
  pedirLista: (despacho: string) => void
}

export const SeleccionContexto = createContext<ValorSeleccion | null>(null)

/** null fuera del proveedor (pantallas fuera del marco de contabilidad). */
export function useSeleccionEmpresa(): ValorSeleccion | null {
  return useContext(SeleccionContexto)
}

/** ¿Es la tecla de la selección? Ctrl E (⌘E en el Mac), sin Alt ni Mayúsculas. */
export function esCtrlE(e: { ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; key: string }): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'e'
}
