// src/modules/conta/nucleo/ventanas/VentanaDeTrabajo.tsx
//
// E1 · Las ventanas de la zona de trabajo, como ERP10 (maqueta 18e1, aprobada por Julio el 05/12): cada pantalla abierta
// es una ventana con su barra de título, minimizar, maximizar y cerrar; se arrastra por el título, cambia de tamaño por la
// esquina y se apilan. La de delante es la activa; las de detrás se ven, pero no se tocan hasta que se pulsan (entonces
// vienen al frente). Espejo de ERP10: lo único distinto, los colores de Sumied.
//
// Una pantalla que trae su propia barra de título de ERP10 (la pieza Ventana de las fichas) la usa como la de la ventana:
// se arrastra por ella y lleva los botones (VentanaContexto). Las demás llevan la de aquí.

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as PE } from 'react'
import { VentanaContexto, type Geometria, type ValorVentana } from './contexto'
import { centrada, conMarca, geometriaQueVale, marcaDeTamano, maximizadaQueVale, type GeometriaGuardada } from './estado'
import type { ReactNode } from 'react'
import { enEscalera, type EstadoVentana } from '@/modules/conta/piel/marco'
import { PastillaVentana } from '@/modules/conta/piel/PiezasMarco'
import { useAspectoDelMarco } from '@/modules/conta/piel/useAspecto'

const MIN_ANCHO = 320
const MIN_ALTO = 140

export function VentanaDeTrabajo({ llave, titulo, activa, visible, z, guardada, maximizadaGuardada, cerrable, escalon, alActivar, alMover, alMinimizar, alMaximizar, alCerrar, children }: {
  llave: string
  titulo: string
  activa: boolean
  visible: boolean
  z: number
  /**
   * Dónde quedó guardada (con la marca del tamaño pedido, si era de tamaño fijo); null: la de siempre (como la 17d: casi
   * toda la zona de trabajo) o, si la pantalla pide tamaño, de ese tamaño y centrada.
   */
  guardada: GeometriaGuardada | null
  /** Lo guardado de «maximizada» (true, o la marca del tamaño pedido); undefined: no lo está. */
  maximizadaGuardada: true | string | undefined
  cerrable: boolean
  /**
   * D3 · Con el aspecto nuevo, su sitio en la escalera de las ventanas a la vista (maqueta a 1920 × 1080: la lista detrás y
   * la ficha delante, desplazadas): la n.º `n` (0, la primera abierta) de `de`. Solo con sitio (900 px de alto o más, en
   * piel.css) y si la persona no la ha movido. Sin el aspecto nuevo no cambia nada.
   */
  escalon?: { n: number; de: number }
  alActivar: () => void
  /** Guarda dónde ha quedado (ya con la marca del tamaño pedido, si lo hay). */
  alMover: (g: GeometriaGuardada) => void
  alMinimizar: () => void
  /** Maximizar o restaurar; lleva la marca del tamaño pedido, si lo hay. */
  alMaximizar: (marca: string | undefined) => void
  alCerrar: () => void
  children: ReactNode
}) {
  const caja = useRef<HTMLDivElement | null>(null)
  const [propios, setPropios] = useState(0)
  const conTituloPropio = useCallback(() => { setPropios((n) => n + 1); return () => setPropios((n) => n - 1) }, [])
  // A01b · El tamaño que pide la pantalla: sin geometría guardada, la ventana sale de ese tamaño y centrada.
  const [pedido, setPedido] = useState<{ w: number; h: number } | null>(null)
  const tamano = useCallback((t: { w: number; h: number }) => {
    setPedido((p) => (p && p.w === t.w && p.h === t.h ? p : t))
    return () => setPedido(null)
  }, [])
  // A01c · Lo guardado solo vale si se guardó con el tamaño que pide hoy la pantalla (lo de otra versión, no).
  const marca = marcaDeTamano(pedido)
  const geometria = geometriaQueVale(guardada, marca)
  const maximizada = maximizadaQueVale(maximizadaGuardada, marca)
  const alMoverConMarca = useCallback((g: Geometria) => alMover(conMarca(g, marca)), [alMover, marca])
  const maximizar = useCallback(() => alMaximizar(marca), [alMaximizar, marca])
  const [porDefecto, setPorDefecto] = useState<Geometria | null>(null)
  useLayoutEffect(() => {
    const el = caja.current
    if (!el || !pedido || geometria) { setPorDefecto(null); return }
    const medir = () => {
      const r = el.parentElement!.getBoundingClientRect()
      const g = centrada({ width: r.width, height: r.height }, pedido)
      setPorDefecto((a) => (a && a.x === g.x && a.y === g.y && a.w === g.w && a.h === g.h ? a : g))
    }
    medir()
    addEventListener('resize', medir)
    return () => removeEventListener('resize', medir)
  }, [pedido, geometria?.x, geometria?.y, geometria?.w, geometria?.h]) // eslint-disable-line react-hooks/exhaustive-deps

  // Arrastrar y cambiar el tamaño: con el puntero capturado; al soltar, se guarda dónde ha quedado.
  const mover = useCallback((e: PE<HTMLElement>, que: 'mover' | 'tamano') => {
    if (e.button !== 0 || !caja.current) return
    if (que === 'mover' && (e.target as HTMLElement).closest('button, a, input')) return
    const el = caja.current
    const zona = el.parentElement!.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    const g0: Geometria = { x: r.left - zona.left, y: r.top - zona.top, w: r.width, h: r.height }
    const x0 = e.clientX, y0 = e.clientY
    let g = g0
    const alMoverPuntero = (ev: PointerEvent) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0
      g = que === 'mover'
        ? { ...g0, x: Math.min(zona.width - 80, Math.max(80 - g0.w, g0.x + dx)), y: Math.min(zona.height - 25, Math.max(0, g0.y + dy)) }
        : { ...g0, w: Math.max(MIN_ANCHO, g0.w + dx), h: Math.max(MIN_ALTO, g0.h + dy) }
      Object.assign(el.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px`, right: 'auto', bottom: 'auto' })
    }
    const soltar = () => { removeEventListener('pointermove', alMoverPuntero); removeEventListener('pointerup', soltar); if (g !== g0) alMoverConMarca(g) }
    addEventListener('pointermove', alMoverPuntero)
    addEventListener('pointerup', soltar)
    e.preventDefault()
  }, [alMoverConMarca])
  const arrastrar = useCallback((e: PE<HTMLElement>) => { if (!maximizada) mover(e, 'mover') }, [mover, maximizada])

  const botones = (
    <span className="k-ventana-botones" onPointerDown={(e) => e.stopPropagation()}>
      <button type="button" className="k-ventana-boton" aria-label={`Minimizar ${titulo}`} title="Minimizar" onClick={alMinimizar}>
        <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="M1 8h8" stroke="currentColor" strokeWidth="2" /></svg>
      </button>
      <button type="button" className="k-ventana-boton" aria-label={maximizada ? `Restaurar ${titulo}` : `Maximizar ${titulo}`} title={maximizada ? 'Restaurar' : 'Maximizar'} onClick={maximizar}>
        <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><rect x="1" y="1.5" width="8" height="7" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      </button>
      {cerrable && (
        <button type="button" className="k-ventana-boton k-ventana-cerrar" aria-label={`Cerrar la ventana ${titulo}`} title="Cerrar (Esc)" onClick={alCerrar}>✕</button>
      )}
    </span>
  )
  // D3 · El estado que dice la pantalla («Leída por Sumied · revisar»), en pastilla a la derecha del título (aspecto nuevo).
  const [estadoPantalla, setEstadoPantalla] = useState<EstadoVentana | null>(null)
  const ponerEstado = useCallback((e: EstadoVentana) => {
    setEstadoPantalla((a) => (a && a.texto === e.texto && a.tono === e.tono ? a : e))
    return () => setEstadoPantalla(null)
  }, [])
  const nuevo = useAspectoDelMarco()
  const pastilla = nuevo ? <PastillaVentana estado={estadoPantalla} /> : null
  // Sin el aspecto nuevo, la ventana ni se entera del estado (nada cambia, ni un repintado).
  const valor: ValorVentana = { conTituloPropio, arrastrar, botones, tamano, estado: pastilla, ponerEstado: nuevo ? ponerEstado : undefined }

  // Si cambia el tamaño de la zona (la ventana del navegador), la geometría guardada no se sale.
  useLayoutEffect(() => {
    const el = caja.current
    if (!el || !geometria) return
    const zona = el.parentElement!.getBoundingClientRect()
    if (geometria.x > zona.width - 80 || geometria.y > zona.height - 25) alMoverConMarca({ ...geometria, x: Math.max(0, zona.width - geometria.w), y: 0 })
  }, [geometria?.x, geometria?.y, geometria?.w, geometria?.h, alMoverConMarca]) // eslint-disable-line react-hooks/exhaustive-deps

  const estilo: CSSProperties = { zIndex: z }
  // D3 · La escalera (solo con el aspecto nuevo): sus márgenes van en variables que piel.css usa a partir de 900 px de alto.
  const escalera = nuevo && escalon ? enEscalera(escalon.n, escalon.de) : null
  if (escalera) Object.assign(estilo, { '--pl-escalera-arriba': `${escalera.top}px`, '--pl-escalera-izquierda': `${escalera.left}px`, '--pl-escalera-derecha': `${escalera.right}px`, '--pl-escalera-abajo': `${escalera.bottom}px` })
  const g = geometria ?? porDefecto
  if (g && !maximizada) Object.assign(estilo, { left: g.x, top: g.y, width: g.w, height: g.h, right: 'auto', bottom: 'auto' })
  return (
    <VentanaContexto.Provider value={valor}>
      <div ref={caja} className="k-ventana" data-ventana={llave} data-activa={activa ? 'si' : 'no'} data-maximizada={maximizada ? 'si' : undefined}
        data-titulo-propio={propios > 0 ? 'si' : undefined} data-escalera={escalera ? 'si' : undefined} hidden={!visible} style={estilo}
        onPointerDownCapture={() => { if (!activa) alActivar() }}>
        {propios === 0 && (
          <header className="k-ventana-titulo" onPointerDown={arrastrar} onDoubleClick={maximizar}>
            <span className="k-ventana-logo" aria-hidden="true">S</span>
            <h2 className="k-ventana-nombre">{titulo}</h2>
            {pastilla}
            {botones}
          </header>
        )}
        {children}
        {!maximizada && <span className="k-ventana-asa" aria-hidden="true" onPointerDown={(e) => mover(e, 'tamano')} />}
      </div>
    </VentanaContexto.Provider>
  )
}
