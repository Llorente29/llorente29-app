// src/modules/conta/nucleo/moduloDelMarco.ts
//
// D5 · El módulo elegido a la izquierda (A, D, L, C, F, O) y lo que se sabe de la empresa (asesoría, gestoría…), para que
// la ventana de Inicio enseñe el Inicio de ESE módulo (con el aspecto nuevo). Lo pone MarcoNucleo; fuera de él (o antes de
// leer la empresa), null: el Inicio de Contabilidad, como siempre.

import { createContext, useContext } from 'react'
import type { Contexto } from '@/modules/conta/esqueleto/productos'
import type { IdModulo } from './mapa'

export interface ModuloDelMarco {
  modulo: IdModulo
  /** Lo de la empresa ya leído (null mientras se lee): qué tarjetas son para ella. */
  ctx: Contexto | null
}

/** Los módulos que ya tienen su Inicio (inicio/modulos). Los demás, al elegirlos, abren la primera pantalla de su cinta. */
export const CON_INICIO: ReadonlySet<IdModulo> = new Set<IdModulo>(['contabilidad', 'despacho', 'impuestos', 'facturacion', 'personal', 'administracion'])

/** ¿Tiene este módulo su propio Inicio (distinto del de Contabilidad)? */
export const conInicioPropio = (m: IdModulo | null | undefined): boolean => !!m && m !== 'contabilidad' && CON_INICIO.has(m)

export const ModuloDelMarcoContexto = createContext<ModuloDelMarco | null>(null)

export const useModuloDelMarco = (): ModuloDelMarco | null => useContext(ModuloDelMarcoContexto)
