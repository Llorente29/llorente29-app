// src/modules/personal/laboral/productoLaboral.ts
//
// LS1 (28/10/2026). Las pantallas de Personal valen para los dos productos:
// en Folvy › Personal, como siempre; dentro de Sumied › Laboral, con su
// vocabulario («centro», no «local») y sin nada de hostelería (ni ventas, ni
// cocina, ni demanda por platos, ni el semáforo de manipular alimentos).
//
// Fuera de Sumied no hay proveedor: el valor por defecto es Folvy, y Folvy
// sigue exactamente igual.

import { createContext, createElement, useContext, type ReactNode } from 'react'

export interface ProductoLaboral {
  /** Estamos dentro de Sumied › Laboral. */
  sumied: boolean
  /** Se enseña lo de hostelería (ventas, cocina, demanda, alimentos). */
  hosteleria: boolean
  /** «local» / «centro», y sus formas. */
  local: string
  locales: string
  Local: string
  Locales: string
  /** «el local» / «el centro». */
  elLocal: string
  /** «del local» / «del centro». */
  delLocal: string
  /** Dónde viven las pantallas: `/personal` en Folvy, `/conta/laboral` en Sumied. */
  base: string
  /** «Folvy» / «Sumied», donde la pantalla nombra al producto. */
  marca: string
  /** LSE1b · La empresa abierta en Sumied: solo se ve su gente. En Folvy, null (la cuenta entera, como siempre). */
  empresaId: string | null
  /** LSE1b · La única que se ve: la gente sin empresa todavía se enseña con ella. */
  unaEmpresa: boolean
}

export const FOLVY: ProductoLaboral = {
  sumied: false, hosteleria: true, local: 'local', locales: 'locales', Local: 'Local', Locales: 'Locales',
  elLocal: 'el local', delLocal: 'del local', base: '/personal', marca: 'Folvy', empresaId: null, unaEmpresa: true,
}

export const SUMIED: ProductoLaboral = {
  sumied: true, hosteleria: false, local: 'centro', locales: 'centros', Local: 'Centro', Locales: 'Centros',
  elLocal: 'el centro', delLocal: 'del centro', base: '/conta/laboral', marca: 'Sumied', empresaId: null, unaEmpresa: true,
}

const Contexto = createContext<ProductoLaboral>(FOLVY)

/** El producto en el que se está viendo la pantalla (Folvy si nadie dice otra cosa). */
export function useProductoLaboral(): ProductoLaboral {
  return useContext(Contexto)
}

/** Envuelve una pantalla de Personal para enseñarla dentro de Sumied. */
export function conProductoLaboral(valor: ProductoLaboral, hijos: ReactNode) {
  return createElement(Contexto.Provider, { value: valor }, hijos)
}

/**
 * LSE1b · ¿Entra en lo que se ve? Sin empresa abierta (Folvy), todo. Con ella,
 * lo suyo; lo que no tiene empresa solo si es la única que se ve (con varias,
 * sale en el aviso «sin empresa» para ponérsela).
 */
export function deLaEmpresa(companyId: string | null | undefined, p: Pick<ProductoLaboral, 'empresaId' | 'unaEmpresa'>): boolean {
  if (!p.empresaId) return true
  return companyId ? companyId === p.empresaId : p.unaEmpresa
}

/**
 * LSE1c · ¿Se ve el centro? El suyo; y uno sin empresa (una anomalía en Sumied)
 * no se esconde nunca: al guardarlo coge la abierta.
 */
export function centroVisible(companyId: string | null | undefined, p: Pick<ProductoLaboral, 'empresaId'>): boolean {
  return !p.empresaId || !companyId || companyId === p.empresaId
}

/**
 * LSE1b · El cuadrante es por centro y semana: al rehacerlo o vaciarlo con una
 * empresa abierta, los turnos de la gente de otra empresa se conservan.
 */
export function conservarAjenos<T extends Record<string, Record<string, string[]>>>(nuevas: T, antes: T, esDeAqui: (id: string) => boolean): T {
  const salida: Record<string, Record<string, string[]>> = { ...nuevas }
  for (const [turno, dias] of Object.entries(antes)) {
    for (const [dia, ids] of Object.entries(dias)) {
      const ajenos = ids.filter((id) => !esDeAqui(id))
      if (ajenos.length === 0) continue
      salida[turno] = { ...salida[turno], [dia]: [...new Set([...(salida[turno]?.[dia] ?? []), ...ajenos])] }
    }
  }
  return salida as T
}

/**
 * Cambia «local» por «centro» (y sus formas) en un texto ya escrito, para los
 * mensajes que se arman en un servicio y no en la pantalla. Respeta mayúsculas.
 */
export function enVocabulario(texto: string, p: ProductoLaboral): string {
  if (!p.sumied) return texto
  return texto
    .replace(/\bLocales\b/g, p.Locales).replace(/\blocales\b/g, p.locales)
    .replace(/\bLocal\b/g, p.Local).replace(/\blocal\b/g, p.local)
}
