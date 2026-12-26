// src/modules/conta/piel/barraPartida/contexto.ts
//
// 26/12 · Los huecos de la barra partida de una ventana y dónde se parte. Las piezas, en BarraPartida.tsx.

import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { dondeSeParte } from '@/modules/conta/nucleo/piezas/logica'

export type Hueco = 'accion' | 'raya' | 'documento'
interface ValorBarra { huecos: Record<Hueco, HTMLElement | null>; medir: (doc: HTMLElement) => () => void }

export const BarraContexto = createContext<ValorBarra | null>(null)
export const ConBarraPartida = BarraContexto.Provider
/** ¿Hay una barra que se parte por encima de esta pantalla? */
export const useHayBarraPartida = (): boolean => useContext(BarraContexto) !== null

/** Lo que necesita la Ventana: los huecos (sus `ref`) y el valor del contexto. */
export function useBarraDeVentana() {
  const barra = useRef<HTMLElement>(null)
  const [accion, setAccion] = useState<HTMLElement | null>(null)
  const [raya, setRaya] = useState<HTMLElement | null>(null)
  const [documento, setDocumento] = useState<HTMLElement | null>(null)
  // El ancho va a mano en la barra (--bp-doc), sin pasar por React: al arrastrar la división no se repinta la pantalla.
  const medir = useCallback((doc: HTMLElement) => {
    const b = barra.current
    if (!b || typeof ResizeObserver === 'undefined') return () => undefined
    b.dataset.documento = 'si'
    const poner = () => {
      const r = b.getBoundingClientRect()
      if (!r.width) return // la ventana está oculta: se queda como estaba
      const px = dondeSeParte({ izquierda: r.left, derecha: r.right }, doc.getBoundingClientRect().left)
      if (px === null) { delete b.dataset.partida; b.style.removeProperty('--bp-doc') } else { b.dataset.partida = 'si'; b.style.setProperty('--bp-doc', `${px}px`) }
    }
    const o = new ResizeObserver(poner)
    o.observe(b)
    o.observe(doc)
    return () => { o.disconnect(); delete b.dataset.documento; delete b.dataset.partida; b.style.removeProperty('--bp-doc') }
  }, [])
  const valor = useMemo<ValorBarra>(() => ({ huecos: { accion, raya, documento }, medir }), [accion, raya, documento, medir])
  return { barra, setAccion, setRaya, setDocumento, valor }
}

/** El panel del documento: la barra de la ventana se parte donde empieza. */
export function useDocumentoEnLaBarra(panel: RefObject<HTMLElement | null>): void {
  const medir = useContext(BarraContexto)?.medir
  useLayoutEffect(() => (medir && panel.current ? medir(panel.current) : undefined), [medir, panel])
}
