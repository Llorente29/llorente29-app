// src/modules/conta/crm/tareas/MenuCelda.tsx
//
// TAR3 · El menú que se abre al pulsar la fecha, la persona o el estado de una tarea sin salir de la lista. Uno solo para
// toda la pantalla: lo pinta TareasPage y se coloca junto a lo que se pulsó (o encima, si abajo no cabe). Con muchas
// opciones lleva buscador. Flechas para moverse, Intro para elegir y Esc para cerrar; al cerrar, el foco vuelve a donde estaba.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

export interface OpcionMenu { clave: string; nombre: string; apoyo?: string; nodo?: ReactNode }
export interface MenuAbierto {
  ancla: HTMLElement; titulo: string; opciones: OpcionMenu[]; alElegir: (clave: string) => void
  /** «Otro día…»: el día elegido, AAAA-MM-DD. */
  alElegirDia?: (dia: string) => void
}

/** A partir de cuántas opciones sale el buscador. */
const CON_BUSCADOR = 8
const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function MenuCelda({ menu, cerrar }: { menu: MenuAbierto; cerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null)
  const [busca, setBusca] = useState('')
  const conBuscador = menu.opciones.length > CON_BUSCADOR
  const visibles = menu.opciones.filter((o) => llano(o.nombre).includes(llano(busca.trim())))

  useLayoutEffect(() => {
    const m = caja.current
    if (!m) return
    const r = menu.ancla.getBoundingClientRect()
    const abajo = r.bottom + 4 + m.offsetHeight + 8 <= window.innerHeight
    m.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - m.offsetWidth - 8))}px`
    m.style.top = `${abajo ? r.bottom + 4 : Math.max(8, r.top - m.offsetHeight - 4)}px`
    m.querySelector<HTMLElement>('input[type="search"], [role="menuitem"]')?.focus()
  }, [menu])
  useEffect(() => () => { if (menu.ancla.isConnected) menu.ancla.focus() }, [menu])

  const teclas = (e: KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') { cerrar(); return }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...(caja.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    if (!items.length) return
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[e.key === 'ArrowDown' ? (i + 1) % items.length : (i <= 0 ? items.length : i) - 1].focus()
  }
  const elegir = (clave: string) => { cerrar(); menu.alElegir(clave) }

  return (
    <div className="tl-menu-fondo" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar() }}>
      <div ref={caja} className="tl-menu" role="menu" aria-label={menu.titulo} onKeyDown={teclas}>
        {conBuscador && (
          <input type="search" className="tar-input" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar" aria-label={`Buscar en ${menu.titulo}`}
            onKeyDown={(e) => { if (e.key === 'Enter' && visibles.length) elegir(visibles[0].clave) }} />
        )}
        {visibles.map((o) => (
          <button key={o.clave} type="button" role="menuitem" onClick={() => elegir(o.clave)}>
            {o.nodo}<span>{o.nombre}</span>{o.apoyo && <em>{o.apoyo}</em>}
          </button>
        ))}
        {!visibles.length && <p className="tar-gris">Nadie con ese nombre.</p>}
        {menu.alElegirDia && (
          <label>Otro día
            <input type="date" className="tar-input" aria-label="Otro día" onChange={(e) => { const d = e.target.value; if (/^20\d\d-/.test(d)) { cerrar(); menu.alElegirDia!(d) } }} />
          </label>
        )}
      </div>
    </div>
  )
}
