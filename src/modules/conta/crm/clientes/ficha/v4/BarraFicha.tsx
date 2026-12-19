// src/modules/conta/crm/clientes/ficha/v4/BarraFicha.tsx
//
// Ficha v4 · La barra fija sobre las pestañas (retoque 8 de la v4.1), en una línea de 48 px: «↑ ↓ 12 de 244» (K y J, el
// anterior y el siguiente de la lista de la que se viene), «Buscar o hacer… Ctrl K» (el buscador del CRM), «Ver como: …» con
// texto y «Personalizar». Por debajo de 1440 px, además, «Tareas (N)», que abre la columna derecha como panel lateral.
import { ChevronDown, ChevronUp, ListChecks, Search, SlidersHorizontal } from 'lucide-react'
import { EVENTO_BUSCAR } from '@/modules/conta/crm/piel/Piel'
import { VerComo } from '@/modules/conta/crm/clientes/ficha/indice/IndiceFicha'
import type { AreaVerComo } from '@/modules/conta/crm/clientes/ficha/indice/modeloIndice'
import type { Vecinos } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'

export function BarraFicha({ vecinos, etiquetaLista, porQueNo, alAnterior, alSiguiente, area, alCambiarArea, alPersonalizar, tareas, panelAbierto, alPanel }: {
  vecinos: Vecinos | null
  etiquetaLista: string | null
  /** Por qué J/K están apagados (sin lista de origen, o el cliente no está en ella); null si funcionan. */
  porQueNo: string | null
  alAnterior: () => void
  alSiguiente: () => void
  area: AreaVerComo
  alCambiarArea: (a: AreaVerComo) => void
  alPersonalizar?: () => void
  tareas: number
  panelAbierto: boolean
  alPanel: () => void
}) {
  return (
    <div className="f4-barra" role="toolbar" aria-label="Barra de la ficha">
      <div className="f4-nav" aria-label={etiquetaLista ? `Clientes de ${etiquetaLista}` : 'Clientes'}>
        {/* Un botón apagado no recibe el ratón: el tooltip va en su caja, para que diga por qué. */}
        <span className="f4-nav-caja" title={porQueNo ?? (vecinos?.anterior ? 'Anterior · K' : 'Es el primero de la lista')}>
          <button type="button" className="f4-icono" onClick={alAnterior} disabled={!vecinos?.anterior} aria-keyshortcuts="K"
            aria-label="Cliente anterior" aria-description={porQueNo ?? undefined}><ChevronUp size={16} aria-hidden /></button>
        </span>
        <span className="f4-nav-caja" title={porQueNo ?? (vecinos?.siguiente ? 'Siguiente · J' : 'Es el último de la lista')}>
          <button type="button" className="f4-icono" onClick={alSiguiente} disabled={!vecinos?.siguiente} aria-keyshortcuts="J"
            aria-label="Cliente siguiente" aria-description={porQueNo ?? undefined}><ChevronDown size={16} aria-hidden /></button>
        </span>
        {vecinos && <span className="f4-posicion" title={etiquetaLista ?? undefined}><b>{vecinos.posicion.toLocaleString('es-ES')}</b> de {vecinos.total.toLocaleString('es-ES')}</span>}
      </div>
      <button type="button" className="f4-buscar" onClick={() => window.dispatchEvent(new Event(EVENTO_BUSCAR))} aria-keyshortcuts="Control+K">
        <Search size={14} aria-hidden /><span className="f4-buscar-texto">Buscar o hacer…</span><kbd>Ctrl K</kbd>
      </button>
      <div className="f4-barra-der">
        <VerComo area={area} alCambiar={alCambiarArea} />
        {alPersonalizar && <button type="button" className="f4-boton-plano" onClick={alPersonalizar} title="Elige qué secciones salen en esta ficha, en qué orden y cuáles van plegadas"><SlidersHorizontal size={14} aria-hidden />Personalizar</button>}
        <button type="button" className="f4-boton-plano f4-boton-panel" aria-expanded={panelAbierto} aria-controls="f4-derecha" onClick={alPanel}>
          <ListChecks size={14} aria-hidden /><span className="f4-boton-panel-et">Tareas</span> ({tareas})
        </button>
      </div>
    </div>
  )
}
