// src/modules/conta/crm/clientes/ficha/v4/TiraFicha.tsx
//
// La tira de arriba de la ficha: volver a Clientes, el anterior y el siguiente de la lista de la que se viene (K y J) y
// «···» con lo que se usa de vez en cuando (ver como otra área, personalizar, Bitrix24, unir). El buscador es el de
// siempre, el de arriba de la pantalla (Ctrl K): aquí no hay otro.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, ExternalLink, ListChecks, MoreHorizontal, SlidersHorizontal, Users } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { AREAS, etiquetaArea, type AreaVerComo } from '@/modules/conta/crm/clientes/ficha/indice/modeloIndice'
import type { Vecinos } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'

export function TiraFicha({ vecinos, etiquetaLista, porQueNo, alAnterior, alSiguiente, area, alCambiarArea, alPersonalizar, enlaceCrm, tareas, alIrATareas }: {
  vecinos: Vecinos | null
  etiquetaLista: string | null
  /** Por qué J/K están apagados (sin lista de origen, o el cliente no está en ella); null si funcionan. */
  porQueNo: string | null
  alAnterior: () => void
  alSiguiente: () => void
  area: AreaVerComo
  alCambiarArea: (a: AreaVerComo) => void
  /** Solo se pasa a quien administra. */
  alPersonalizar?: () => void
  enlaceCrm: string | null
  tareas: number
  /** En pantallas estrechas las tareas van debajo: este botón lleva a ellas. */
  alIrATareas: () => void
}) {
  const [menu, setMenu] = useState(false)
  const caja = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!menu) return
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setMenu(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    document.addEventListener('mousedown', fuera)
    window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fuera); window.removeEventListener('keydown', esc) }
  }, [menu])
  return (
    <div className="f4-tira" role="toolbar" aria-label="Barra de la ficha">
      <Link className="cl-enlace fc-volver" to={rutaConta('crm/clientes')}><ArrowLeft size={14} aria-hidden />Clientes</Link>
      <div className="f4-tira-der">
        {area !== 'todo' && <button type="button" className="f4-tira-area" title="Las pestañas de otras áreas salen en gris" onClick={() => alCambiarArea('todo')}>Ver como: {etiquetaArea(area)} · Quitar</button>}
        <button type="button" className="f4-boton-plano f4-boton-tareas" onClick={alIrATareas}><ListChecks size={14} aria-hidden />Tareas ({tareas})</button>
        {vecinos && <span className="f4-posicion" title={etiquetaLista ?? undefined}><b>{vecinos.posicion.toLocaleString('es-ES')}</b> de {vecinos.total.toLocaleString('es-ES')}</span>}
        {/* Un botón apagado no recibe el ratón: el tooltip va en su caja, para que diga por qué. */}
        <span className="f4-nav-caja" title={porQueNo ?? (vecinos?.anterior ? 'Anterior · K' : 'Es el primero de la lista')}>
          <button type="button" className="f4-icono" onClick={alAnterior} disabled={!vecinos?.anterior} aria-keyshortcuts="K"
            aria-label="Cliente anterior" aria-description={porQueNo ?? undefined}><ChevronLeft size={18} aria-hidden /></button>
        </span>
        <span className="f4-nav-caja" title={porQueNo ?? (vecinos?.siguiente ? 'Siguiente · J' : 'Es el último de la lista')}>
          <button type="button" className="f4-icono" onClick={alSiguiente} disabled={!vecinos?.siguiente} aria-keyshortcuts="J"
            aria-label="Cliente siguiente" aria-description={porQueNo ?? undefined}><ChevronRight size={18} aria-hidden /></button>
        </span>
        <div className="fc-menu" ref={caja}>
          <button type="button" className="f4-icono" aria-label="Más acciones" title="Más acciones" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={18} aria-hidden /></button>
          {menu && (
            <div className="fc-menu-lista f4-menu-der" role="menu" aria-label="Más acciones">
              <p className="f4-menu-titulo" id="f4-menu-ver">Ver como</p>
              {AREAS.map((a) => (
                <button key={a.id} type="button" role="menuitemradio" aria-checked={area === a.id} onClick={() => { setMenu(false); alCambiarArea(a.id) }}>
                  <Check size={13} aria-hidden style={{ visibility: area === a.id ? 'visible' : 'hidden' }} />{a.etiqueta}
                </button>
              ))}
              <hr className="f4-menu-raya" />
              {alPersonalizar && <button type="button" role="menuitem" onClick={() => { setMenu(false); alPersonalizar() }}><SlidersHorizontal size={13} aria-hidden />Personalizar la ficha</button>}
              {enlaceCrm && <a role="menuitem" href={enlaceCrm} target="_blank" rel="noreferrer noopener"><ExternalLink size={13} aria-hidden />Abrir en Bitrix24</a>}
              <Link role="menuitem" to={rutaConta('crm/clientes/duplicados')}><Users size={13} aria-hidden />Unir con otra ficha</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
