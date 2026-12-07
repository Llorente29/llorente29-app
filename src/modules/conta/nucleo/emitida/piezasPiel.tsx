// src/modules/conta/nucleo/emitida/piezasPiel.tsx
//
// D2 · Dos piezas de la ficha de expedidas con la piel nueva que no están en piel/piezas.tsx porque llevan dentro lo de
// hoy (el buscador con su lista, la casilla con lupa, la fecha): el campo con su rótulo encima y su caja de 26 px, que
// además dice en su caja lo que falta (FaltaEn, como la Caja de la 17d), y la lupa de una casilla que no se escribe.

import { useContext, type ReactNode } from 'react'
import type { ComoViene } from '@/modules/conta/piel/piezas'
import { FaltaEn } from '../recibida/faltaEn'

export function CampoPl({ sitio, rotulo, para, gris, ambar, title, children, datos, viene }: {
  /** Cómo viene el dato (leído, propuesto…); sin decirlo, blanca si se escribe y gris (`gris`) si la pone el programa. */
  viene?: ComoViene
  sitio?: string; rotulo: string; para?: string; gris?: boolean; ambar?: boolean; title?: string; children: ReactNode; datos?: Readonly<Record<`data-${string}`, string>>
}) {
  const falta = useContext(FaltaEn)
  const aqui = !!sitio && falta?.sitio === sitio
  return (
    <div className="pl-campo" data-sitio={sitio} data-falta={aqui ? 'si' : undefined} {...datos}>
      <label className="pl-rotulo" htmlFor={para}>{rotulo || ' '}</label>
      <span className="pl-caja" data-viene={aqui ? 'falta' : viene ?? (gris ? 'gris' : undefined)} data-ambar={ambar ? 'si' : undefined} title={aqui ? falta.texto : title}>{children}</span>
    </div>
  )
}

export function LupaPl({ etiqueta, hacer, puede = true }: { etiqueta: string; hacer: () => void; puede?: boolean }) {
  return (
    <button type="button" className="pl-lupa" tabIndex={-1} aria-label={etiqueta} title={etiqueta} disabled={!puede} onClick={hacer}>
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M15.5 15.5l5 5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
    </button>
  )
}
