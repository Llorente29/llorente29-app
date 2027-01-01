// src/modules/conta/nucleo/ficha/Buscador.tsx
//
// K04 · La casilla que busca en una lista (el proveedor, la cuenta): escribe, F4
// o ↓ abre, ↑ ↓ eligen, Intro elige, Esc cierra. Nació en la ficha recibida
// (K04); E05 la saca aquí, tal cual, para que Bancos («Escribir uno a mano»,
// la cuenta con F4) use la misma y no una copia. K04b le añade «enfocar» (el
// foco a la casilla con su lista abierta: «Es uno que ya tengo»), y la usa
// también la emitida (K05). X21 le añade «crear»: si no encaja nada, «No está: crear la …» con las dos casillas
// de «Añadir subcuenta» (plan/CrearDesdeBuscador), sin salir de la ficha.

import { useEffect, useRef, useState, type KeyboardEvent as KE, type ReactNode } from 'react'

/** Una casilla que busca en una lista (el proveedor, la cuenta): escribe, F4 o ↓ abre, Intro elige. */
export function Buscador<T>({ id, valor, ponerTexto, lista, texto, elegir, etiqueta, cuenta, duda, placeholder, cargando, abrir = false, enfocar = 0, crear, lupa = false, inicial, siNada }: {
  id: string; valor: string; ponerTexto: (t: string) => void; lista: (t: string) => T[]; texto: (x: T) => string; elegir: (x: T) => void
  etiqueta: string; cuenta?: string | null; duda?: boolean; placeholder?: string
  /** La lista aún no ha llegado: Intro no se escapa a la casilla siguiente con la búsqueda sin resolver (e2e 1510). */
  cargando?: boolean
  /** E05b · Nace con la lista abierta (Bancos: «Es otra factura» enseña las facturas sin escribir nada). */
  abrir?: boolean
  /** K04b · Cada vez que cambia (y no es 0), el foco a la casilla con su lista abierta, como F4 («Es uno que ya tengo»). */
  enfocar?: number
  /** X21 · Si no encaja nada: lo que se pinta debajo para crearla (lo escrito, y cerrar la lista al acabar). */
  crear?: (q: string, cerrar: () => void) => ReactNode
  /** K11b · 6 · Con su lupa detrás (como ERP10 y la 17a): abre la lista, como F4. */
  lupa?: boolean
  /** K11b · Lo que sale al abrir la lista con la lupa o F4 sin nada escrito (la cuenta del último pago, la primera).
   *  Nunca al borrar lo escrito: borrar e Intro no elige nada. */
  inicial?: () => T[]
  /** TER2 · Detrás de «Ninguno encaja…»: cómo llegar a lo que no se ofrece. */
  siNada?: string
}) {
  const caja = useRef<HTMLDivElement>(null)
  /**
   * Se sale de la casilla: la lista se cierra, salvo si el foco se queda dentro (las casillas de «crear»).
   * F25 · Y solo si se ha salido DE VERDAD. Al llegar el contexto de la empresa, el marco se vuelve a pintar y la casilla
   * pierde el foco un instante y lo recupera sin que la persona haga nada (e2e 48347543782: la casilla, con el foco y
   * «5720»; la lista, cerrada). Este blur era lo único que podía cerrarla —no hubo Esc, ni Intro, ni elegir— y la cerraba
   * a los 150 ms aunque el foco ya hubiera vuelto. Ahora se mira dónde está el foco al cumplirse el plazo; y si la lista
   * se cerró por salir y el foco vuelve a la casilla, se abre otra vez.
   */
  const cerrarSiSeFue = () => setTimeout(() => {
    const dentro = !!caja.current && caja.current.contains(document.activeElement)
    if (dentro && document.hasFocus()) return
    cerradaAlSalir.current = abiertaAhora.current
    setAbierta(false)
  }, 150)
  const alSalir = (e: React.FocusEvent) => { if (!caja.current?.contains(e.relatedTarget as Node | null)) cerrarSiSeFue() }
  const [abierta, setAbierta] = useState(abrir)
  const abiertaAhora = useRef(abrir)
  useEffect(() => { abiertaAhora.current = abierta })
  /** Se cerró por salir (no por elegir ni por Esc): si el foco vuelve a la casilla, la lista vuelve a estar abierta. */
  const cerradaAlSalir = useRef(false)
  const alVolver = () => { if (cerradaAlSalir.current) { cerradaAlSalir.current = false; setAbierta(true) } }
  const [sel, setSel] = useState(0)
  const [conLupa, setConLupa] = useState(false)
  const [enfocadaCon, setEnfocadaCon] = useState(0)
  if (enfocar !== enfocadaCon) { setEnfocadaCon(enfocar); if (enfocar) { setAbierta(true); setSel(0) } }
  useEffect(() => { if (enfocar) document.getElementById(id)?.focus() }, [enfocar, id])
  const opciones = abierta ? (!valor.trim() && conLupa && inicial ? inicial() : lista(valor)).slice(0, 12) : []
  // E1 · Intro con lo escrito mientras la lista aún no ha llegado («600» e Intro, como en ERP10): se recuerda y, en cuanto
  // llega, elige la primera que encaja; si no encaja ninguna, se queda aquí, como siempre. Escribir otra cosa lo olvida.
  const [introPendiente, setIntroPendiente] = useState(false)
  const pendiente = useRef(false)
  const primera = introPendiente && !cargando ? (opciones[0] ?? null) : null
  useEffect(() => {
    if (!introPendiente || cargando || !pendiente.current) return
    pendiente.current = false
    queueMicrotask(() => {
      setIntroPendiente(false)
      if (primera) { elegir(primera); setAbierta(false) }
    })
  }, [introPendiente, cargando, primera, elegir])
  const teclas = (e: KE<HTMLInputElement>) => {
    if (e.key === 'F4' || (e.key === 'ArrowDown' && !abierta)) { e.preventDefault(); setAbierta(true); setConLupa(true); setSel(0); return }
    if (!abierta) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, opciones.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAbierta(false) }
    else if (e.key === 'Enter' && opciones[sel]) { e.preventDefault(); e.stopPropagation(); elegir(opciones[sel]); setAbierta(false) }
    // Escrito y sin nada que elegir (la lista aún no ha llegado, o no encaja nada): Intro se queda aquí y lo dice.
    else if (e.key === 'Enter' && valor.trim()) { e.preventDefault(); e.stopPropagation(); if (cargando) { pendiente.current = true; setIntroPendiente(true) } }
  }
  return (
    <div className={`kf-con-sugerencias${lupa ? ' kp-con-lupa' : ''}`} ref={caja} onBlur={crear ? alSalir : undefined}>
      <input id={id} data-casilla value={valor} aria-label={etiqueta} data-cuenta={cuenta ?? undefined} data-duda={duda ? 'si' : undefined} placeholder={placeholder}
        autoComplete="off" role="combobox" aria-expanded={abierta} aria-controls={`${id}-lista`}
        onChange={(e) => { ponerTexto(e.target.value); setAbierta(true); setConLupa(false); setSel(0); pendiente.current = false; setIntroPendiente(false) }} onKeyDown={teclas} onBlur={crear ? undefined : cerrarSiSeFue} onFocus={alVolver} />
      {lupa && (
        <button type="button" className="kp-lupa-boton" tabIndex={-1} aria-label={`Buscar ${etiqueta.toLowerCase()}`}
          onMouseDown={(e) => e.preventDefault()} onClick={() => { setAbierta(true); setConLupa(true); setSel(0); document.getElementById(id)?.focus() }}>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M15.5 15.5l5 5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
        </button>
      )}
      {abierta && opciones.length > 0 && (
        <ul className="kf-sugerencias" id={`${id}-lista`} role="listbox">
          {opciones.map((o, i) => <li key={i} role="option" aria-selected={i === sel} onMouseDown={(e) => { e.preventDefault(); elegir(o); setAbierta(false) }}>{texto(o)}</li>)}
        </ul>
      )}
      {abierta && opciones.length === 0 && valor.trim() !== '' && (!crear || cargando) && (
        <ul className="kf-sugerencias" id={`${id}-lista`} role="listbox">
          <li aria-disabled="true" data-prueba="buscador-vacio">{cargando ? 'Buscando…' : `Ninguno encaja con «${valor.trim()}»${siNada ? `. ${siNada}` : ''}`}</li>
        </ul>
      )}
      {/* X21 · Con «crear», lo que no encaja se puede crear aquí mismo (una sola caja, debajo de la casilla). */}
      {abierta && opciones.length === 0 && valor.trim() !== '' && !cargando && crear && (
        <div className="kf-sugerencias kf-crear" id={`${id}-lista`} data-prueba="buscador-vacio" onKeyDown={(e) => e.stopPropagation()}>
          {crear(valor.trim(), () => setAbierta(false))}
        </div>
      )}
    </div>
  )
}
