// src/modules/conta/cinta360/NucleoEnCinta.tsx
//
// Paso 3 de Sumied (21/12) · Las pantallas del núcleo (el conciliador, Tesorería, la recibida, el asiento, el tercero) en la
// cinta: cada XSegun enseña la del núcleo, y la cinta no tiene las pestañas del núcleo.
//
// Esto les da lo que necesitan del marco del núcleo sin sus pestañas ni su cinta: las fichas --k-* (van en
// .cx.cxm.s-esqueleto.k-nucleo, nucleo.css) y una zona de trabajo como una ventana maximizada (.k-ventana > .k-zona), del
// alto que queda bajo la cinta. La pantalla no cambia: es la misma que en el núcleo.
//
// 21/12 (Julio, «todas las pantallas al diseño nuevo») · Con la piel nueva (piel.css).

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import '@/modules/conta/nucleo/nucleo.css'
import './nucleoEnCinta.css'
import { ATRIBUTO_PIEL } from '@/modules/conta/piel/atributo'
import '@/modules/conta/piel/piel.css'
import { useNucleoEnCinta } from './interruptor'

/** `enMovil`: la pantalla no tiene otra para el móvil y se adapta sola: también allí, con su piel. */
export function NucleoEnCinta({ children, enMovil = false }: { children: ReactNode; enMovil?: boolean }) {
  const raiz = useRef<HTMLDivElement>(null)
  const [arriba, setArriba] = useState(0)
  useLayoutEffect(() => {
    // Lo que hay encima cambia sin cambiar la ventana del navegador («También abiertas» sale o se va): se mira la caja que
    // la contiene, y se descuenta lo que se haya bajado, para que la ventana llegue siempre justo hasta abajo.
    const caja = raiz.current?.closest<HTMLElement>('.c360-cuerpo') ?? null
    const medir = () => setArriba(Math.max(0, Math.round((raiz.current?.getBoundingClientRect().top ?? 0) + (caja?.scrollTop ?? 0))))
    medir()
    const vigia = caja && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null
    if (caja) vigia?.observe(caja)
    window.addEventListener('resize', medir)
    return () => { vigia?.disconnect(); window.removeEventListener('resize', medir) }
  }, [])
  const conPiel = useNucleoEnCinta() || enMovil
  useLayoutEffect(() => {
    if (!conPiel) return
    const html = document.documentElement
    html.setAttribute(ATRIBUTO_PIEL, 'nueva')
    return () => html.removeAttribute(ATRIBUTO_PIEL)
  }, [conPiel])
  return (
    <div ref={raiz} className="cx cxm s-esqueleto k-nucleo bxn" data-nucleo-fuera="si" data-prueba="nucleo-en-cinta" style={{ height: `calc(100dvh - ${arriba}px)` }}>
      <div className="k-cuerpo">
        <div className="k-trabajo">
          <div className="k-panel bxn-panel">
            <div className="k-ventana bxn-ventana" data-maximizada="si" data-titulo-propio="si">
              <div className="k-zona cx-principal" data-activa="si">{children}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Una pantalla que es la misma en el ordenador y en el móvil (el libro diario): en el ordenador, dentro de NucleoEnCinta. */
export function ComoEnElNucleo({ children }: { children: ReactNode }) {
  const enCinta = useNucleoEnCinta()
  return enCinta ? <NucleoEnCinta>{children}</NucleoEnCinta> : <>{children}</>
}
