// src/modules/conta/estimacion/VentanaTraer.tsx
//
// TRE1 (22/12) · La ventana de «Traer de ERP10»: encima de todo, con el título y los botones siempre a la vista y lo demás desplazándose
// en medio (dentro de la lista, con muchos ejercicios, «Traer N» quedaba fuera de la pantalla). Es un <dialog> modal del navegador: Esc la
// cierra también cuando el foco se queda en un botón apagado, el tabulador no sale de ella y, al cerrar, el foco vuelve a donde estaba.

import { useLayoutEffect, useRef, type ReactNode } from 'react'

export default function VentanaTraer({ ocupada, alCerrar, children, botones }: {
  /** Mirando o trayendo: no se cierra a medias. */
  ocupada: boolean
  alCerrar: () => void
  children: ReactNode
  botones: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog ref={ref} className="au-traer" aria-label="Traer de ERP10" data-prueba="traer-erp10"
      onKeyDown={(x) => { if (x.key === 'Escape' && ocupada) x.preventDefault() }}
      onCancel={(x) => { x.preventDefault(); if (!ocupada) alCerrar() }}
      // Con dos Esc seguidos el navegador la cierra sin preguntar: a medias, se vuelve a abrir.
      onClose={() => { if (ref.current?.open) return; if (ocupada) ref.current?.showModal(); else alCerrar() }}>
      <h2>Traer de ERP10</h2>
      <div className="au-traer-cuerpo">{children}</div>
      <div className="au-propuesta-botones">{botones}</div>
    </dialog>
  )
}
