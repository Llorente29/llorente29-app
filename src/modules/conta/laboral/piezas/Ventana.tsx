// src/modules/conta/laboral/piezas/Ventana.tsx
//
// ASP2 · Las piezas comunes del aspecto de Laboral aprobado por Julio el 27/12 (maqueta «Sí, así»): título con su cuenta y acciones de
// texto (con UN solo botón macizo), pestañas subrayadas, bloque con título y raya, campo único «código · nombre», tabla de rayas
// horizontales, panel a la derecha y línea de cuenta. Sin iconos, tarjetas ni avatares. Todo cuelga de .lv (ventana.css), dentro de
// .s-laboral, así que Folvy no lo ve. Las piezas viejas (Piezas.tsx) siguen hasta ASP7.

import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import './ventana.css'

/** La ventana entera: título, su línea de cuenta, las acciones de texto con un solo botón macizo, y debajo el cuerpo (con panel a la derecha si lo hay). */
export function Ventana({ titulo, cuenta, acciones, principal, panel, pestanas, children, prueba }: {
  titulo: ReactNode
  /** La línea de cuenta: UNA cifra principal y su desglose, que suma (norma de Julio, 21/12). */
  cuenta?: ReactNode
  acciones?: ReactNode
  principal?: ReactNode
  panel?: ReactNode
  pestanas?: ReactNode
  children: ReactNode
  prueba?: string
}) {
  return (
    <div className="lv lab-pantalla" data-prueba={prueba}>
      <div className="lv-titulo">
        <div>
          <h1>{titulo}</h1>
          {cuenta && <p className="lv-cuenta">{cuenta}</p>}
        </div>
        {(acciones || principal) && <div className="lv-acciones">{acciones}{principal}</div>}
      </div>
      {pestanas}
      <div className="lv-cuerpo" data-panel={panel ? '' : undefined}>
        <div className="lv-principal">{children}</div>
        {panel}
      </div>
    </div>
  )
}

/** Una acción de texto de la barra; una sola pieza para enlaces y botones. `macizo` es EL botón de la pantalla (solo uno). */
export function Accion({ a, alPulsar, texto, macizo, apagada, prueba }: {
  a?: string; alPulsar?: () => void; texto: string; macizo?: boolean; apagada?: boolean; prueba?: string
}) {
  const clase = macizo ? 'lv-boton' : 'lv-accion'
  if (a) return <Link to={a} className={clase} data-prueba={prueba}>{texto}</Link>
  return <button type="button" className={clase} onClick={alPulsar} disabled={apagada || !alPulsar} data-prueba={prueba}>{texto}</button>
}

export const Separador = () => <i className="lv-sep" aria-hidden="true" />

export interface PestanaV { id: string; texto: string }

/** Pestañas subrayadas (la elegida, con raya verde debajo). */
export function Pestanas({ etiqueta, pestanas, actual, alElegir }: {
  etiqueta: string; pestanas: readonly PestanaV[]; actual: string; alElegir: (id: string) => void
}) {
  return (
    <div className="lv-pestanas" role="tablist" aria-label={etiqueta}>
      {pestanas.map((p) => (
        <button key={p.id} type="button" role="tab" aria-selected={p.id === actual} onClick={() => alElegir(p.id)}>{p.texto}</button>
      ))}
    </div>
  )
}

/** Un bloque con su título y una raya debajo; lo que lleva dentro se separa poco. */
export function Bloque({ titulo, children, prueba }: { titulo: ReactNode; children: ReactNode; prueba?: string }) {
  return (
    <section className="lv-bloque" data-prueba={prueba}>
      <h2>{titulo}</h2>
      <div>{children}</div>
    </section>
  )
}

/** Campo único «código · nombre»: se ve el código y el nombre juntos; con `alBuscar`, la lupa abre la búsqueda. Sin él, solo se lee. */
export function CampoCodigo({ etiqueta, codigo, nombre, ancho, alBuscar, prueba }: {
  etiqueta: string; codigo?: string; nombre: string; ancho?: number; alBuscar?: () => void; prueba?: string
}) {
  const valor = codigo ? `${codigo} · ${nombre}` : nombre
  return (
    <label className="lv-campo" style={ancho ? { width: ancho } : undefined}>
      <span>{etiqueta}</span>
      <span className="lv-x">
        <input value={valor} readOnly aria-label={etiqueta} data-prueba={prueba} />
        {alBuscar && <button type="button" className="lv-lupa" onClick={alBuscar} aria-label={`Elegir ${etiqueta.toLocaleLowerCase('es-ES')}`}><Search size={14} aria-hidden="true" /></button>}
      </span>
    </label>
  )
}

/** Un campo de la fila de filtros: su rótulo encima y, dentro, lo que se ponga (un buscador, un selector). */
export function CampoFiltro({ etiqueta, ancho, children }: { etiqueta: string; ancho?: number; children: ReactNode }) {
  return (
    <label className="lv-campo" style={ancho ? { width: ancho } : undefined}>
      <span>{etiqueta}</span>
      <span className="lv-x">{children}</span>
    </label>
  )
}

export interface ColumnaV<T> {
  id: string
  titulo: string
  /** Alineada a la derecha (cifras). */
  numerica?: boolean
  ancho?: number
  /** Se esconde en una ventana estrecha (el dato sigue en la ficha). */
  secundaria?: boolean
  celda: (fila: T) => ReactNode
}

/** Tabla de rayas horizontales: sin cuadrícula, la cabecera con una raya más oscura y la fila elegida en verde claro. */
export function Tabla<T>({ columnas, filas, clave, elegida, alElegir, vacia, etiqueta, prueba, pie }: {
  columnas: readonly ColumnaV<T>[]
  filas: readonly T[]
  clave: (f: T) => string
  elegida?: string | null
  alElegir?: (f: T) => void
  vacia?: ReactNode
  etiqueta: string
  prueba?: string
  pie?: ReactNode
}) {
  return (
    <div className="lv-rollo" data-prueba={prueba}>
      <table className="lv-tabla" aria-label={etiqueta}>
        <thead>
          <tr>{columnas.map((c) => (
            <th key={c.id} scope="col" className={c.numerica ? 'lv-n' : undefined} data-secundaria={c.secundaria || undefined} style={c.ancho ? { width: c.ancho } : undefined}>{c.titulo}</th>
          ))}</tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={clave(f)} data-elegida={clave(f) === elegida || undefined} onDoubleClick={alElegir ? () => alElegir(f) : undefined}>
              {columnas.map((c) => <td key={c.id} className={c.numerica ? 'lv-n' : undefined} data-secundaria={c.secundaria || undefined}>{c.celda(f)}</td>)}
            </tr>
          ))}
        </tbody>
        {pie && <tfoot><tr><td colSpan={columnas.length}>{pie}</td></tr></tfoot>}
      </table>
      {filas.length === 0 && vacia && <div className="lv-vacia">{vacia}</div>}
    </div>
  )
}

/** El panel de la derecha: lo secundario de la pantalla, con su título y raya, y acciones de texto debajo. */
export function Panel({ titulo, children, etiqueta }: { titulo: string; children: ReactNode; etiqueta?: string }) {
  return (
    <aside className="lv-panel" aria-label={etiqueta ?? titulo}>
      <h2>{titulo}</h2>
      {children}
    </aside>
  )
}

/** La línea de cuenta: «12 trabajadores: 9 de alta, 1 pendiente de empezar, 2 de baja». La cifra principal es la suma de las partes. */
export function LineaCuenta({ total, nombre, partes, enPantalla }: {
  total: number; nombre: string; partes: readonly { texto: string; cantidad: number }[]; enPantalla?: number
}) {
  return (
    <>
      <b>{total.toLocaleString('es-ES')}</b> {nombre}: {partes.map((p) => `${p.cantidad.toLocaleString('es-ES')} ${p.texto}`).join(', ')}
      {enPantalla !== undefined && <>. En pantalla, <b>{enPantalla.toLocaleString('es-ES')}</b></>}
    </>
  )
}

/** Filtros que suman: cada uno con su cuenta; el primero («Todos») es la suma de los demás. */
export function FiltroSuma({ etiqueta, opciones, valor, alElegir, prueba }: {
  etiqueta: string
  opciones: readonly { id: string; texto: string; cantidad: number }[]
  valor: string
  alElegir: (id: string) => void
  prueba?: string
}) {
  return (
    <div className="lv-filtro" role="group" aria-label={etiqueta} data-prueba={prueba}>
      {opciones.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === valor} onClick={() => alElegir(o.id)}>{o.texto} <b>{o.cantidad.toLocaleString('es-ES')}</b></button>
      ))}
    </div>
  )
}
