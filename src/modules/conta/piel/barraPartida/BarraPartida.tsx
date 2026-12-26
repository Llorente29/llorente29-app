// src/modules/conta/piel/barraPartida/BarraPartida.tsx
//
// La barra partida (Julio, 26/12, «es algo a aplicar en general»): la división entre los datos y el documento sube hasta
// arriba y parte en dos la barra de título de la ventana. A la izquierda, el título y la acción principal («Contabilizar y
// siguiente»…); a la derecha, lo del documento (las pestañas, la lupa, «Pantalla completa», ⋮) y la X.
//
//   · Ventana (Ventana.tsx) pone los tres huecos de la barra y los da por contexto.
//   · EnLaBarra lleva a un hueco lo que pinta la pantalla, sin mover su código de sitio: sus teclas y su estado siguen
//     donde estaban. Fuera de una Ventana (o con el aspecto anterior), se queda donde se escribe.
//   · useDocumentoEnLaBarra mide el panel del documento: la barra se parte justo donde empieza. Con la ficha plegada, o
//     con el documento debajo (tableta), no se parte.
//   · BarraDocumento es lo de encima del documento, en una fila. Se encoge sola: primero, los nombres cortos.

import { useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { EllipsisVertical, Maximize, Minus, Plus } from 'lucide-react'
import { BarraContexto, useDocumentoEnLaBarra, useHayBarraPartida, type Hueco } from './contexto'
import './barraPartida.css'

/** Lleva `children` a su hueco de la barra; sin barra, los deja donde están (`soloEnBarra`: sin barra, no salen). */
export function EnLaBarra({ hueco, soloEnBarra = false, children }: { hueco: Hueco; soloEnBarra?: boolean; children: ReactNode }) {
  const nodo = useContext(BarraContexto)?.huecos[hueco] ?? null
  if (nodo) return createPortal(children, nodo)
  return soloEnBarra ? null : <>{children}</>
}

/** Un panel del documento propio de la pantalla (la emitida contabilizada), con la barra partida donde empieza. */
export function PanelDelDocumento({ className, children }: { className?: string; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  useDocumentoEnLaBarra(panel)
  return <div className={className} ref={panel}>{children}</div>
}

export interface PestanaDocumento { id: string; nombre: string; corto?: string; apagada?: boolean; numero?: number }
export interface OpcionDocumento { texto: string; hacer: () => void; puede?: boolean }

/** Lo de encima del documento, en una fila: en la barra de la ventana si la hay; si no, encima del documento. */
export function BarraDocumento({ pestanas = [], ver, alVer, zoom, completa, accion, menu = [] }: {
  pestanas?: readonly PestanaDocumento[]; ver?: string; alVer?: (id: string) => void
  /** La lupa; sin ella (se ve el mayor, o no hay documento), no sale. */
  zoom?: { valor: number; menos: (() => void) | null; mas: (() => void) | null } | null
  completa?: (() => void) | null
  /** Un botón a la vista («Adjuntar el documento», «Abrir el asiento»). */
  accion?: ReactNode
  /** Lo que se usa poco, en los tres puntos. Sin nada, no salen. */
  menu?: readonly OpcionDocumento[]
}) {
  const enBarra = useHayBarraPartida()
  return (
    <EnLaBarra hueco="documento">
      <div className="pl-bp-doc" role="toolbar" aria-label="La barra del documento" data-en={enBarra ? 'barra' : 'panel'}>
        {pestanas.length > 0 && (
          <div className="pl-bp-pestanas" role="tablist" aria-label="Qué se ve">
            {pestanas.map((p) => (
              <button key={p.id} type="button" role="tab" aria-selected={ver === p.id} aria-label={p.nombre} title={p.nombre} disabled={p.apagada} onClick={() => alVer?.(p.id)}>
                {p.corto ? <><span className="pl-bp-largo">{p.nombre}</span><span className="pl-bp-corto">{p.corto}</span></> : p.nombre}
                {p.numero !== undefined && <b>{p.numero}</b>}
              </button>
            ))}
          </div>
        )}
        <span className="pl-bp-hueco" />
        {accion}
        {zoom && (
          <span className="pl-bp-lupa">
            <button type="button" aria-label="Reducir" title="Reducir" disabled={!zoom.menos} onClick={zoom.menos ?? undefined}><Minus aria-hidden="true" /></button>
            <span aria-live="polite">{zoom.valor} %</span>
            <button type="button" aria-label="Ampliar" title="Ampliar" disabled={!zoom.mas} onClick={zoom.mas ?? undefined}><Plus aria-hidden="true" /></button>
          </span>
        )}
        {completa && <button type="button" className="pl-bp-icono" data-borde="si" aria-label="Pantalla completa" title="Pantalla completa: el documento, en otra pestaña" onClick={completa}><Maximize aria-hidden="true" /></button>}
        {menu.length > 0 && <MenuDocumento opciones={menu} />}
      </div>
    </EnLaBarra>
  )
}

function MenuDocumento({ opciones }: { opciones: readonly OpcionDocumento[] }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLSpanElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    document.addEventListener('pointerdown', fuera, true)
    return () => document.removeEventListener('pointerdown', fuera, true)
  }, [abierto])
  return (
    <span className="pl-bp-menu" ref={caja}
      onKeyDown={(e) => {
        // Esc cierra el menú, no la ventana. Intro pulsa la opción, no contabiliza.
        if (e.key === 'Escape' && abierto) { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setAbierto(false); boton.current?.focus() }
        else if (e.key === 'Enter') e.stopPropagation()
      }}>
      <button ref={boton} type="button" className="pl-bp-icono" aria-label="Más del documento" title="Más del documento" aria-haspopup="menu" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}><EllipsisVertical aria-hidden="true" /></button>
      {abierto && (
        <span className="pl-bp-lista" role="menu">
          {opciones.map((o) => (
            <button key={o.texto} type="button" role="menuitem" disabled={o.puede === false} onClick={() => { setAbierto(false); o.hacer() }}>{o.texto}</button>
          ))}
        </span>
      )}
    </span>
  )
}
