// src/modules/conta/piel/Piel.tsx
//
// D1 · La piel nueva de Sumied, detrás del interruptor «aspecto nuevo» de cada persona (aspecto.ts, useAspecto.ts).
// Lo que cambia es el ASPECTO (letra, colores de Sumied, iconos propios, densidad y listas como la v0, fichas compactas);
// la navegación y la forma de trabajar son las de ERP10 y no cambian (decisión de Julio, 06/12).
//
//   · ConPiel: envuelve el marco del núcleo. Con el aspecto nuevo, marca <html data-piel="nueva"> y todo piel.css
//     (que solo pinta bajo esa marca, o en piezas nuevas .pl-*) se aplica. Sin él, devuelve lo mismo que recibe y no
//     toca nada: Sumied queda exactamente como hoy.
//   · CintaSegunPiel: la cinta plegable (como Office): con el aspecto nuevo, la cinta de siempre dentro de su caja
//     plegable; sin él, la cinta de siempre, tal cual.
//   · InterruptorAspecto: la línea del menú de la persona que lo enciende y lo apaga (solo para quien administra la
//     plataforma, o quien ya lo tiene encendido).

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ChevronDown, ChevronUp, Pin } from 'lucide-react'
import { usePlatformAdmin } from '@/platform/usePlatformAdmin'
import { saleElInterruptor, siguienteModo, type GestoCinta, type ModoCinta } from './aspecto'
import { cambiarAspecto, guardarCinta, useAspecto, useAspectoNuevo, useCintaGuardada } from './useAspecto'
import './piel.css'

/** El atributo de <html> que enciende la piel (piel.css solo pinta debajo de él). */
export const ATRIBUTO_PIEL = 'data-piel'

export function ConPiel({ children }: { children: ReactNode }) {
  const nuevo = useAspectoNuevo()
  useEffect(() => {
    if (!nuevo) return
    const html = document.documentElement
    html.setAttribute(ATRIBUTO_PIEL, 'nueva')
    return () => html.removeAttribute(ATRIBUTO_PIEL)
  }, [nuevo])
  return <>{children}</>
}

export function CintaSegunPiel({ children }: { children: ReactNode }) {
  return useAspectoNuevo() ? <CintaPlegable>{children}</CintaPlegable> : <>{children}</>
}

/** Lo que dice el botón de la derecha de las pestañas, en cada modo, y su pista (con su tecla). */
const VER: Record<ModoCinta, { texto: string; pista: string }> = {
  plegada: { texto: 'Mostrar cinta', pista: 'Mostrar la cinta encima de la ventana (Ctrl+F1 la deja fija)' },
  flotando: { texto: 'Ocultar la cinta', pista: 'Ocultar la cinta (Esc)' },
  fija: { texto: 'Plegar la cinta', pista: 'Plegar la cinta: más sitio para la ventana (Ctrl+F1)' },
}

function CintaPlegable({ children }: { children: ReactNode }) {
  const guardada = useCintaGuardada()
  const [modo, setModo] = useState<ModoCinta>(guardada)
  const caja = useRef<HTMLDivElement | null>(null)
  const gesto = useCallback((g: GestoCinta) => setModo((m) => siguienteModo(m, g)), [])
  // Lo que se recuerda: si está fija o no (flotando es de un momento y no cambia lo guardado).
  const ahora = useRef(modo)
  useEffect(() => {
    ahora.current = modo
    if (modo !== 'flotando') guardarCinta(modo)
  }, [modo])

  // Abrir otra pantalla (cambia la dirección): si flotaba, se pliega (como ERP10 al abrir una ficha).
  const { pathname, search } = useLocation()
  const url = `${pathname}${search}`
  const [vista, setVista] = useState(url)
  if (vista !== url) {
    setVista(url)
    setModo((m) => siguienteModo(m, { que: 'abrir' }))
  }

  // Un clic fuera, Esc y Ctrl+F1.
  useEffect(() => {
    const abajo = (e: PointerEvent) => {
      if (ahora.current !== 'flotando') return
      const t = e.target as Node | null
      // Los menús que se abren desde la cinta («Más ▾») viven dentro de ella; lo demás es «fuera».
      if (t && caja.current?.contains(t)) return
      gesto({ que: 'fuera' })
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'F1' && e.ctrlKey) { e.preventDefault(); e.stopImmediatePropagation(); gesto({ que: 'ctrlF1' }); return }
      // Esc con la cinta flotando la pliega, y no llega a la ventana de debajo (que se cerraría).
      if (e.key === 'Escape' && ahora.current === 'flotando') { e.preventDefault(); e.stopImmediatePropagation(); gesto({ que: 'esc' }) }
    }
    document.addEventListener('pointerdown', abajo, true)
    window.addEventListener('keydown', tecla, true)
    return () => { document.removeEventListener('pointerdown', abajo, true); window.removeEventListener('keydown', tecla, true) }
  }, [gesto])

  // Los clics dentro de la cinta (las pestañas y los botones los sigue llevando la cinta de siempre; aquí solo el modo).
  const alPulsar = (e: MouseEvent) => {
    const t = e.target as HTMLElement
    const pestana = t.closest<HTMLElement>('.k-cinta-pestana')
    if (pestana) { gesto({ que: 'pestana', misma: pestana.getAttribute('aria-selected') === 'true' }); return }
    const boton = t.closest<HTMLElement>('.k-cinta-botones .k-boton')
    if (boton && boton.getAttribute('aria-disabled') !== 'true' && boton.getAttribute('aria-haspopup') !== 'true') gesto({ que: 'boton' })
  }
  const alDoble = (e: MouseEvent) => { if ((e.target as HTMLElement).closest('.k-cinta-pestana')) gesto({ que: 'doble' }) }
  // Con la pestaña elegida y la cinta flotando, el primer clic en la MISMA pestaña la pliega: el aria-selected se lee
  // antes de que la cinta cambie de pestaña (en la fase de captura).
  const ver = VER[modo]
  return (
    <div ref={caja} className="pl-cinta" data-modo={modo} onClickCapture={alPulsar} onDoubleClick={alDoble}>
      {children}
      <button type="button" className="pl-ver-cinta" title={ver.pista} aria-expanded={modo !== 'plegada'} aria-controls="k-cinta-botones"
        onClick={() => gesto({ que: 'ver' })}>
        <span className="pl-ver-cinta-texto">{ver.texto}</span>
        {modo === 'plegada' ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronUp size={14} aria-hidden="true" />}
      </button>
      {modo === 'flotando' && (
        <button type="button" className="pl-chincheta" title="Dejar la cinta siempre a la vista (Ctrl+F1)" onClick={() => gesto({ que: 'chincheta' })}>
          <Pin size={13} aria-hidden="true" />Dejar fija
        </button>
      )}
    </div>
  )
}

/** La línea del menú de la persona: «Aspecto nuevo (en pruebas)». Solo la ven quien administra la plataforma y quien ya lo lleva. */
export function InterruptorAspecto({ alCambiar }: { alCambiar?: () => void }) {
  const aspecto = useAspecto()
  const { isPlatformAdmin } = usePlatformAdmin()
  if (!saleElInterruptor({ adminPlataforma: isPlatformAdmin, aspecto })) return null
  const nuevo = aspecto === 'nuevo'
  return (
    <>
      <span className="k-menu-titulo">Aspecto</span>
      <button type="button" className="k-menu-item" aria-pressed={nuevo} data-prueba="aspecto-nuevo"
        onClick={() => { cambiarAspecto(nuevo ? 'hoy' : 'nuevo'); alCambiar?.() }}>
        Aspecto nuevo (en pruebas)<span className="k-menu-nota">{nuevo ? 'Solo lo ves tú. Pulsa para volver al de hoy.' : 'Solo para ti; nadie más lo ve.'}</span>
      </button>
    </>
  )
}
