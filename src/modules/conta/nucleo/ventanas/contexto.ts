// src/modules/conta/nucleo/ventanas/contexto.ts
//
// E1 · Lo que una ventana de trabajo da a lo que lleva dentro (su barra, sus botones) y su geometría.

import { createContext, useContext, useLayoutEffect, type PointerEvent as PE, type ReactNode } from 'react'
import type { EstadoVentana } from '@/modules/conta/piel/marco'

export interface Geometria { x: number; y: number; w: number; h: number }

export interface ValorVentana {
  /** La pantalla tiene su propia barra de título: la de la ventana no se pinta. */
  conTituloPropio: () => () => void
  /** Empieza a arrastrar la ventana (pulsar en la barra de título). */
  arrastrar: (e: PE<HTMLElement>) => void
  /** Minimizar, maximizar y cerrar, para ponerlos en la barra de título propia. */
  botones: ReactNode
  /**
   * A01b · La pantalla pide su tamaño (como las ventanas pequeñas de ERP10, p. ej. «Importación empresa»): si la ventana
   * no se ha movido ni maximizado, sale de ese tamaño y centrada en la zona de trabajo. Devuelve cómo quitarlo.
   */
  tamano?: (t: { w: number; h: number }) => () => void
  /**
   * D3 · La etiqueta de estado de la ventana, ya pintada, para ponerla a la derecha del título en una barra de título
   * propia. Solo sale con el aspecto nuevo; sin él, nada.
   */
  estado?: ReactNode
  /** D3 · La pantalla dice su estado («Leída por Sumied · revisar»…). Devuelve cómo quitarlo. */
  ponerEstado?: (e: EstadoVentana) => () => void
}

export const VentanaContexto = createContext<ValorVentana | null>(null)
/** Dentro de una ventana de trabajo: su barra y sus botones (null fuera, p. ej. en el móvil o con el núcleo apagado). */
export const useVentanaDeTrabajo = () => useContext(VentanaContexto)

/**
 * D3 · Una pantalla dice el estado de lo que enseña, para la barra de título de su ventana (maqueta aprobada, 06/12:
 * «Leída por Sumied · revisar»). Solo se ve con el aspecto nuevo; fuera de una ventana de trabajo no hace nada.
 */
export function useEstadoDeVentana(e: EstadoVentana | null): void {
  const poner = useContext(VentanaContexto)?.ponerEstado
  const texto = e?.texto ?? null
  const tono = e?.tono ?? null
  useLayoutEffect(() => (poner && texto && tono ? poner({ texto, tono }) : undefined), [poner, texto, tono])
}
