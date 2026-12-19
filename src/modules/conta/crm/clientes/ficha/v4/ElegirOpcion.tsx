// src/modules/conta/crm/clientes/ficha/v4/ElegirOpcion.tsx
//
// Ficha v4 · Un desplegable con la piel del CRM (el mismo que «Ver como»), en lugar de un <select> nativo: botón con la
// etiqueta y el valor, y un menú de opciones con la elegida marcada. Flechas arriba y abajo, Esc cierra y devuelve el foco.
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export interface Opcion { valor: string; etiqueta: string }

export function ElegirOpcion({ nombre, etiqueta, valor, opciones, alCambiar }: {
  /** El nombre accesible («Mes»). */
  nombre: string
  /** Lo que va delante del valor en el botón, o nada. */
  etiqueta?: string
  valor: string
  opciones: Opcion[]
  alCambiar: (v: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAbierto(false); caja.current?.querySelector('button')?.focus() } }
    document.addEventListener('mousedown', fuera); document.addEventListener('keydown', esc)
    caja.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc) }
  }, [abierto])
  const mover = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...(caja.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
  }
  const elegida = opciones.find((o) => o.valor === valor) ?? opciones[0]
  return (
    <div className="fc-vercomo f4-elegir" ref={caja}>
      <button type="button" className="fc-vercomo-boton" aria-haspopup="menu" aria-expanded={abierto} aria-label={`${nombre}: ${elegida?.etiqueta ?? ''}`} onClick={() => setAbierto(!abierto)}>
        {etiqueta && <span className="fc-vercomo-et">{etiqueta}</span>}<b>{elegida?.etiqueta}</b><ChevronDown size={14} aria-hidden />
      </button>
      {abierto && (
        <div className="fc-vercomo-menu" role="menu" aria-label={nombre} onKeyDown={mover}>
          {opciones.map((o) => (
            <button key={o.valor} type="button" role="menuitemradio" aria-checked={o.valor === valor} onClick={() => { alCambiar(o.valor); setAbierto(false) }}>
              <span>{o.etiqueta}</span>{o.valor === valor && <Check size={14} aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
