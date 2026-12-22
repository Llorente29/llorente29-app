// src/modules/conta/cinta360/Mas.tsx
//
// 22/12 · El «Más» de un grupo de la cinta: lo que no es de cada día, en una lista. Se pinta en la raíz del marco (con sus
// colores) y no dentro de la cinta: en la tableta la cinta se desliza de lado y la cortaría.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as Tecla } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'
import type { BotonCinta } from './mapaCinta'

const AUN_NO = 'Aún no está en Sumied'
const MARGEN = 8

export function Mas({ grupo, botones, actual, abrir }: {
  grupo: string
  botones: readonly BotonCinta[]
  /** El id del botón de la pantalla abierta, si es de este módulo. */
  actual: string | null
  abrir: (b: BotonCinta) => void
}) {
  const [sitio, setSitio] = useState<{ x: number; y: number; raiz: Element } | null>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const cerrar = useCallback(() => setSitio(null), [])

  const alPulsar = () => {
    if (sitio) { cerrar(); return }
    const el = boton.current
    if (!el) return
    const caja = el.getBoundingClientRect()
    setSitio({ x: caja.left, y: caja.bottom + 4, raiz: el.closest('.c360') ?? document.body })
  }

  // Que no se salga por la derecha, y el foco dentro.
  useLayoutEffect(() => {
    const el = lista.current
    if (!sitio || !el) return
    el.style.left = `${Math.max(MARGEN, Math.min(sitio.x, window.innerWidth - el.offsetWidth - MARGEN))}px`
    el.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [sitio])

  useEffect(() => {
    if (!sitio) return
    const fuera = (e: Event) => {
      const t = e.target as Node
      if (!lista.current?.contains(t) && !boton.current?.contains(t)) cerrar()
    }
    document.addEventListener('mousedown', fuera)
    window.addEventListener('resize', cerrar)
    return () => { document.removeEventListener('mousedown', fuera); window.removeEventListener('resize', cerrar) }
  }, [sitio, cerrar])

  const alTeclear = (e: Tecla) => {
    if (e.key === 'Escape') { e.stopPropagation(); cerrar(); boton.current?.focus(); return }
    if (e.key === 'Tab') { cerrar(); return }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const todos = [...(lista.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const paso = e.key === 'ArrowDown' ? 1 : -1
    todos[(todos.indexOf(document.activeElement as HTMLElement) + paso + todos.length) % todos.length]?.focus()
  }

  const dentro = botones.some((x) => x.id === actual)
  return (
    <>
      <button ref={boton} type="button" className="c360-boton c360-mas" aria-haspopup="menu" aria-expanded={sitio !== null}
        aria-label={`Más de ${grupo}`} aria-current={dentro ? 'page' : undefined} data-prueba={`cinta-mas-${grupo}`} onClick={alPulsar}>
        <ChevronDown aria-hidden="true" /><span>Más</span>
      </button>
      {sitio && createPortal(
        <div ref={lista} className="c360-menu c360-mas-lista" role="menu" aria-label={`Más de ${grupo}`} style={{ top: sitio.y, left: sitio.x }} onKeyDown={alTeclear}>
          {botones.map((x) => (
            <button key={x.id} type="button" role="menuitem" data-prueba={`cinta-boton-${x.id}`} aria-current={x.id === actual ? 'page' : undefined}
              aria-disabled={x.ruta === null || undefined} title={x.ruta === null ? AUN_NO : undefined}
              onClick={() => { if (x.ruta === null) return; cerrar(); abrir(x) }}>
              {x.nombre}{x.ruta === null && ' (aún no está)'}
            </button>
          ))}
        </div>,
        sitio.raiz,
      )}
    </>
  )
}
