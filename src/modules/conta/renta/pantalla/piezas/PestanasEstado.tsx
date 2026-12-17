// src/modules/conta/renta/pantalla/piezas/PestanasEstado.tsx
//
// Renta · R3 · Pestañas con contador que filtran por estado (`?estado=`). Una pestaña sin filas sigue a la vista, con su 0 y
// atenuada: filtrar lo decide quien pulsa, nunca esconde nada (regla 7).
import { useRef, type KeyboardEvent } from 'react'
import { ESTADOS, INFO_ESTADO, type EstadoDeclaracion } from '../estados'
import type { FiltroEstado } from '../lista'

export interface PropsPestanas {
  total: number
  porEstado: Record<EstadoDeclaracion, number>
  activa: FiltroEstado
  alElegir: (f: FiltroEstado) => void
}

export function PestanasEstado({ total, porEstado, activa, alElegir }: PropsPestanas) {
  const lista = useRef<HTMLDivElement>(null)
  const opciones: { v: FiltroEstado; et: string; n: number }[] = [
    { v: 'todas', et: 'Todas', n: total },
    ...ESTADOS.map((e) => ({ v: e as FiltroEstado, et: INFO_ESTADO[e].etiqueta, n: porEstado[e] })),
  ]
  const teclas = (ev: KeyboardEvent<HTMLDivElement>) => {
    const salto = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0
    if (!salto) return
    ev.preventDefault()
    const i = opciones.findIndex((o) => o.v === activa)
    const sig = opciones[(i + salto + opciones.length) % opciones.length]
    alElegir(sig.v)
    requestAnimationFrame(() => lista.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus())
  }
  return (
    <div ref={lista} className="renta-pest" role="tablist" aria-label="Filtrar por estado" onKeyDown={teclas}>
      {opciones.map((o) => (
        <button key={o.v} type="button" role="tab" aria-selected={activa === o.v} tabIndex={activa === o.v ? 0 : -1}
          className={`renta-pest-b${o.n === 0 && o.v !== 'todas' ? ' renta-pest-vacia' : ''}`} onClick={() => alElegir(o.v)}>
          {o.et}<span className="renta-pest-n">{o.n}</span>
        </button>
      ))}
    </div>
  )
}
