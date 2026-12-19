// FD4 · El índice pegajoso de la ficha (definición §4.4): pestañas con su número en píldora, la activa en tinta con la raya de
// acción que se desliza al cambiar, y «Ver como» a la derecha. Es una pieza de presentación: quién está activa, el área y qué
// se pulsa lo decide la ficha.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { AREAS, etiquetaArea, numeroDePildora, teclaDe, type AreaVerComo } from '@/modules/conta/crm/clientes/ficha/indice/modeloIndice'

export interface PestanaIndice { id: string; titulo: string; numero: number | null; tenue: boolean }

export function IndiceFicha({ pestanas, activa, area, alIr, alCambiarArea }: {
  pestanas: PestanaIndice[]
  activa: string
  area: AreaVerComo
  alIr: (id: string) => void
  alCambiarArea: (a: AreaVerComo) => void
}) {
  const nav = useRef<HTMLElement | null>(null)
  const botones = useRef(new Map<string, HTMLButtonElement>())
  const [raya, setRaya] = useState<{ x: number; w: number } | null>(null)
  const ids = pestanas.map((p) => p.id)

  // La raya de acción mide la pestaña activa; se recoloca si cambia la activa, el contenido o el ancho (móvil, giro).
  const medir = () => {
    const b = botones.current.get(activa)
    if (!b) { setRaya(null); return }
    setRaya((r) => (r && r.x === b.offsetLeft && r.w === b.offsetWidth ? r : { x: b.offsetLeft, w: b.offsetWidth }))
  }
  useLayoutEffect(medir)
  useEffect(() => {
    const el = nav.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(medir)
    o.observe(el)
    return () => o.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activa])
  // Con el índice desbordado (móvil) la activa se mantiene a la vista, sin mover la página en vertical.
  useEffect(() => {
    const el = nav.current, b = botones.current.get(activa)
    if (!el || !b || el.scrollWidth <= el.clientWidth) return
    el.scrollTo({ left: b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' })
  }, [activa])

  return (
    <div className="fc-indice-barra">
      <nav className="fc-indice" aria-label="Secciones de la ficha" ref={nav}>
        {pestanas.map((p) => {
          const n = numeroDePildora(p.numero)
          const tecla = teclaDe(p.id, ids)
          return (
            <button key={p.id} type="button" ref={(el) => { if (el) botones.current.set(p.id, el); else botones.current.delete(p.id) }}
              className={`fc-indice-item${p.tenue ? ' fc-indice-tenue' : ''}`} aria-current={activa === p.id ? 'true' : undefined}
              aria-keyshortcuts={tecla ?? undefined}
              title={p.tenue ? `${p.titulo} es de otra área: púlsala para verla` : tecla ? `${p.titulo} · tecla ${tecla}` : p.titulo}
              onClick={() => alIr(p.id)}>
              {p.titulo}{n && <span className="fc-indice-num">{n}</span>}
            </button>
          )
        })}
        {raya && <span className="fc-indice-raya" aria-hidden style={{ transform: `translateX(${raya.x}px)`, width: raya.w }} />}
      </nav>
      <VerComo area={area} alCambiar={alCambiarArea} />
    </div>
  )
}

export function VerComo({ area, alCambiar }: { area: AreaVerComo; alCambiar: (a: AreaVerComo) => void }) {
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
  return (
    <div className="fc-vercomo" ref={caja}>
      <button type="button" className="fc-vercomo-boton" aria-haspopup="menu" aria-expanded={abierto} aria-label={`Ver como: ${etiquetaArea(area)}`} onClick={() => setAbierto(!abierto)}>
        <span className="fc-vercomo-et">Ver como</span><b>{etiquetaArea(area)}</b><ChevronDown size={14} aria-hidden />
      </button>
      {abierto && (
        <div className="fc-vercomo-menu" role="menu" aria-label="Ver la ficha como" onKeyDown={mover}>
          {AREAS.map((a) => (
            <button key={a.id} type="button" role="menuitemradio" aria-checked={a.id === area} onClick={() => { alCambiar(a.id); setAbierto(false) }}>
              <span>{a.etiqueta}</span>{a.id === area && <Check size={14} aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
