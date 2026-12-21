// src/modules/conta/barra/NucleoEnBarra.tsx
//
// Paso 3 de Sumied (21/12) · Las pantallas del núcleo (el conciliador, Tesorería, la recibida, el asiento, el tercero) con
// la barra clara encendida. Hasta hoy, con la barra se veían las de antes del núcleo («un conciliador primitivo», Julio),
// porque cada XSegun solo enseña la del núcleo dentro de una pestaña del núcleo, y la barra no tiene pestañas.
//
// Esto les da lo que necesitan del marco del núcleo sin sus pestañas ni su cinta: las fichas --k-* (van en
// .cx.cxm.s-esqueleto.k-nucleo, nucleo.css) y una zona de trabajo como una ventana maximizada (.k-ventana > .k-zona), del
// alto que queda bajo la barra. La pantalla no cambia: es la misma que en el núcleo.
//
// 21/12 (Julio, «todas las pantallas al diseño nuevo») · En la cinta verde, además, con la piel nueva (piel.css).

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import '@/modules/conta/nucleo/nucleo.css'
import './nucleoEnBarra.css'
import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'
import { useVaEnLaCinta } from '@/modules/conta/cinta360/useVaEnLaCinta'
import { ATRIBUTO_PIEL } from '@/modules/conta/piel/atributo'
import { APAGADO_PARA_TODOS, ConLaPielSiempre } from '@/modules/conta/piel/useAspecto'
import '@/modules/conta/piel/piel.css'
import { useNucleoEnBarra } from './interruptor'

export function NucleoEnBarra({ children }: { children: ReactNode }) {
  const raiz = useRef<HTMLDivElement>(null)
  const [arriba, setArriba] = useState(0)
  useLayoutEffect(() => {
    const medir = () => setArriba(Math.max(0, Math.round(raiz.current?.getBoundingClientRect().top ?? 0)))
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [])
  const conPiel = useVaEnLaCinta() === 'cinta' && !APAGADO_PARA_TODOS
  useLayoutEffect(() => {
    if (!conPiel) return
    const html = document.documentElement
    html.setAttribute(ATRIBUTO_PIEL, 'nueva')
    return () => html.removeAttribute(ATRIBUTO_PIEL)
  }, [conPiel])
  return (
    <ConLaPielSiempre.Provider value={conPiel}>
    <div ref={raiz} className="cx cxm s-esqueleto k-nucleo bxn" data-nucleo-fuera="si" data-prueba="nucleo-en-barra" style={{ height: `calc(100dvh - ${arriba}px)` }}>
      <div className="k-cuerpo">
        <div className="k-trabajo">
          <div className="k-panel bxn-panel">
            <div className="k-ventana bxn-ventana" data-maximizada="si" data-titulo-propio="si">
              <div className="k-zona cx-principal">{children}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </ConLaPielSiempre.Provider>
  )
}

/**
 * 21/12 · Una pantalla que es la misma dentro y fuera del núcleo (el libro diario): con la cinta verde (o la barra clara) y
 * fuera de una pestaña del núcleo, dentro de NucleoEnBarra, como en el núcleo; si no, tal cual. Solo cambia el marco.
 */
export function ComoEnElNucleo({ children }: { children: ReactNode }) {
  const enPestana = usePestana() !== null
  const barra = useNucleoEnBarra()
  return !enPestana && barra ? <NucleoEnBarra>{children}</NucleoEnBarra> : <>{children}</>
}
