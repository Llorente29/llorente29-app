// src/modules/conta/laboral/piezas/Piezas.tsx
//
// Las piezas comunes del aspecto nuevo de Laboral (maqueta aprobada por Julio el 27/12,
// /mnt … «Dar de alta»): la banda con un título que dice algo y las tarjetas que la pisan, el avatar de iniciales, la cifra con
// su barra partida (cada parte es un filtro), lo menos usado plegado, lo de pasos futuros («Todavía no»), las tarjetas de elegir
// una cosa y el interruptor de dos. El color sale de la marca elegida (--c360-marca); el amarillo, solo para la acción principal
// o lo que viene.

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronDown } from 'lucide-react'
import { colorDe, inicialesDe, totalDePartes, type Parte } from './piezas'
import './piezas.css'

const MILES = new Intl.NumberFormat('es-ES', { useGrouping: 'always' })

export interface Pestana { id: string; texto: string; a: string }

/** La pantalla entera: las pestañas de Laboral, la banda y el cuerpo que la pisa. */
export function PantallaLaboral({ pestanas, actual, titulo, apoyo, sobreTitulo, bajoTitulo, children, prueba }: {
  pestanas?: readonly Pestana[]
  actual?: string
  titulo: ReactNode
  apoyo?: ReactNode
  /** Lo que va encima del título (el redondel de «hecho»). */
  sobreTitulo?: ReactNode
  /** Lo que va en la banda debajo del texto (los pasos). */
  bajoTitulo?: ReactNode
  children: ReactNode
  prueba?: string
}) {
  return (
    <div className="lab-pantalla" data-prueba={prueba}>
      {pestanas && pestanas.length > 0 && (
        <nav className="lab-pestanas" aria-label="Laboral">
          {pestanas.map((p) => <Link key={p.id} to={p.a} aria-current={p.id === actual ? 'page' : undefined}>{p.texto}</Link>)}
        </nav>
      )}
      <header className="lab-banda">
        <span className="lab-banda-trazo" aria-hidden="true" />
        <span className="lab-banda-trazo" aria-hidden="true" />
        {sobreTitulo}
        <h1>{titulo}</h1>
        {apoyo && <p>{apoyo}</p>}
        {bajoTitulo}
      </header>
      <div className="lab-cuerpo">{children}</div>
    </div>
  )
}

export function Caja({ titulo, apoyo, children, etiqueta, prueba, className }: {
  titulo?: ReactNode; apoyo?: ReactNode; children?: ReactNode; etiqueta?: string; prueba?: string; className?: string
}) {
  return (
    <section className={['lab-caja', className].filter(Boolean).join(' ')} aria-label={etiqueta} data-prueba={prueba}>
      {(titulo || apoyo) && (
        <div className="lab-caja-cabeza">
          {titulo && <h2>{titulo}</h2>}
          {apoyo && <p>{apoyo}</p>}
        </div>
      )}
      {children}
    </section>
  )
}

export function Avatar({ nombre, grande }: { nombre: string; grande?: boolean }) {
  return <span className="lab-av" data-color={colorDe(nombre)} data-grande={grande || undefined} aria-hidden="true">{inicialesDe(nombre)}</span>
}

/** UNA cifra grande y su barra partida: el total es la suma de las partes, y cada parte es un filtro. */
export function CifraBarra({ texto, partes, elegida, alElegir }: {
  texto: string
  partes: readonly Parte[]
  elegida?: string | null
  alElegir?: (id: string | null) => void
}) {
  const total = totalDePartes(partes)
  return (
    <div className="lab-cifra">
      <p className="lab-cifra-total"><b>{MILES.format(total)}</b> <span>{texto}</span></p>
      <div className="lab-barra" aria-hidden="true">
        {partes.filter((p) => p.cantidad > 0).map((p) => <span key={p.id} data-tono={p.tono} style={{ flexGrow: p.cantidad }} />)}
      </div>
      <ul className="lab-leyenda">
        {partes.map((p) => (
          <li key={p.id}>
            <button type="button" aria-pressed={elegida === p.id} disabled={!alElegir} onClick={() => alElegir?.(elegida === p.id ? null : p.id)}>
              <i data-tono={p.tono} aria-hidden="true" /> {p.texto} <b>{MILES.format(p.cantidad)}</b>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Lo menos usado: una fila gris con su título y una línea que nombra lo que hay dentro. */
export function Plegado({ titulo, resumen, children, prueba, abierto }: { titulo: string; resumen: string; children: ReactNode; prueba?: string; abierto?: boolean }) {
  // Se abre cuando lo piden; nunca se cierra solo (quien esté escribiendo dentro no lo pierde de vista)
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => { if (abierto && ref.current) ref.current.open = true }, [abierto])
  return (
    <details ref={ref} className="lab-plegado" data-prueba={prueba}>
      <summary>
        <span><b>{titulo}</b><small>{resumen}</small></span>
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      <div className="lab-plegado-dentro">{children}</div>
    </details>
  )
}

/** Lo de un paso futuro: se ve, dice qué habrá y con qué llega, y no se puede rellenar. */
export function TodaviaNo({ titulo, que, cuando }: { titulo: string; que: string; cuando: string }) {
  return (
    <div className="lab-todavia">
      <p><b>{titulo}</b> <span className="lab-chip">Todavía no</span></p>
      <small>{que}</small>
      <small><b>Llega con {cuando}.</b></small>
    </div>
  )
}

export interface OpcionTarjeta<V extends string> { valor: V; titulo: string; texto: string; icono: ReactNode }

/** Elegir una de unas pocas cosas, cada una con su dibujo y su frase. */
export function TarjetasOpcion<V extends string>({ etiqueta, opciones, valor, alElegir, prueba }: {
  etiqueta: string; opciones: readonly OpcionTarjeta<V>[]; valor: V; alElegir: (v: V) => void; prueba?: string
}) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} className="lab-opciones-caja">
      <b id={id} className="lab-rotulo">{etiqueta}</b>
      <div className="lab-opciones">
        {opciones.map((o) => (
          <button key={o.valor} type="button" className="lab-opcion" aria-pressed={valor === o.valor} onClick={() => alElegir(o.valor)}
            data-prueba={prueba ? `${prueba}-${o.valor}` : undefined}>
            <em aria-hidden="true">{o.icono}</em>
            <b>{o.titulo}</b>
            <small>{o.texto}</small>
            <i aria-hidden="true"><Check size={15} /></i>
          </button>
        ))}
      </div>
    </div>
  )
}

export function Segmentado<V extends string>({ etiqueta, opciones, valor, alElegir, prueba }: {
  etiqueta: string; opciones: readonly { valor: V; texto: string }[]; valor: V | ''; alElegir: (v: V) => void; prueba?: string
}) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id}>
      <b id={id} className="lab-rotulo">{etiqueta}</b>
      <div className="lab-segmentado">
        {opciones.map((o) => (
          <button key={o.valor} type="button" aria-pressed={valor === o.valor} onClick={() => alElegir(o.valor)} data-prueba={prueba ? `${prueba}-${o.valor}` : undefined}>{o.texto}</button>
        ))}
      </div>
    </div>
  )
}
