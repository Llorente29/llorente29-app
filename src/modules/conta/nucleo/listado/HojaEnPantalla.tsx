// src/modules/conta/nucleo/listado/HojaEnPantalla.tsx
//
// La hoja como se imprime, con las páginas seguidas. La usan los listados («Ver como se imprime») y el mayor nuevo
// («Ver en pantalla»).

import { useLayoutEffect, useRef, useState } from 'react'
import { textoCelda, textoPagina, textoSigue, type Hoja } from './hoja'
import './listado.css'

/** «Vertical» o «Apaisado»: manda en lo que se ve, en el PDF y en la impresora. */
export function Orientacion({ apaisada, poner, clase }: { apaisada: boolean; poner: (apaisada: boolean) => void; clase: string }) {
  return (
    <span className="kl-orientacion" role="group" aria-label="Orientación de la hoja">
      {([['Vertical', false], ['Apaisado', true]] as const).map(([nombre, v]) => (
        <button key={nombre} type="button" className={clase} aria-pressed={apaisada === v} onClick={() => poner(v)}>{nombre}</button>
      ))}
    </span>
  )
}

/** A4 en la pantalla: el ancho de la hoja (el de listado.css) y el alto que le toca. */
const medidas = (apaisada: boolean) => (apaisada ? { ancho: 860, alto: Math.round((860 * 210) / 297) } : { ancho: 650, alto: Math.round((650 * 297) / 210) })

/** `entera`: cada hoja con su forma de A4 y encogida para que quepa entera en el hueco que queda hasta abajo. */
export function HojaEnPantalla({ hoja, entera = false }: { hoja: Hoja; entera?: boolean }) {
  const mesa = useRef<HTMLDivElement>(null)
  const [hueco, setHueco] = useState<{ alto: number; zoom: number } | null>(null)
  useLayoutEffect(() => {
    if (!entera) return
    const medir = () => {
      const m = mesa.current
      if (!m) return
      // Desde donde empieza la mesa (con la página sin bajar) hasta el borde de abajo de la ventana.
      let arriba = 0
      for (let e: HTMLElement | null = m; e; e = e.parentElement) arriba += e.scrollTop
      const alto = Math.max(320, window.innerHeight - (m.getBoundingClientRect().top + arriba) - 20)
      const { ancho, alto: a4 } = medidas(hoja.apaisada)
      setHueco({ alto, zoom: Math.min(1.25, (alto - 30) / a4, (m.clientWidth - 20) / ancho) })
    }
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [entera, hoja.apaisada])
  const ajuste = entera ? hueco : null
  return (
    <div className="kl-mesa" ref={mesa} data-entera={entera || undefined} style={ajuste ? { height: ajuste.alto } : undefined}>
      {/* Julio, 31/12: las páginas seguidas, sin botón de «siguiente»; cada una con su pie, como se imprime. */}
      {hoja.paginas.map((pag) => (
        <article key={pag.numero} className="kl-hoja" data-apaisada={hoja.apaisada || undefined} data-compacta={hoja.columnas.length > 8 || undefined} style={{ fontSize: `${(12 * hoja.letra) / 8}px`, ...(ajuste ? { width: medidas(hoja.apaisada).ancho, minHeight: medidas(hoja.apaisada).alto, zoom: ajuste.zoom } : {}) }} aria-label={`${hoja.titulo}, página ${pag.numero}`}>
          <header className="kl-hoja-cabecera">
            <div><strong>{hoja.cabecera.empresa}</strong>{hoja.cabecera.nif && <span>N.I.F. {hoja.cabecera.nif}</span>}</div>
            <div className="kl-der"><strong>{hoja.titulo}</strong><span>{hoja.cabecera.subtitulo}</span></div>
          </header>
          <table className="kl-hoja-tabla">
            <colgroup>{hoja.anchos.map((w, i, t) => <col key={i} style={{ width: `${(100 * w) / t.reduce((x, y) => x + y, 0)}%` }} />)}</colgroup>
            {(hoja.repetirCabecera || pag.numero === 1) && <thead><tr>{hoja.columnas.map((c, i) => <th key={`${c.titulo}${i}`} className={c.cifra ? 'kl-der' : undefined}>{c.titulo}</th>)}</tr></thead>}
            <tbody>
              {pag.lineas.map((l, i) => (
                <tr key={i} data-clase={l.clase}>{l.celdas.map((v, k) => <td key={k} className={hoja.columnas[k]?.cifra ? 'kl-der' : undefined}>{hoja.columnas[k] ? textoCelda(v, hoja.columnas[k]) : ''}</td>)}</tr>
              ))}
            </tbody>
          </table>
          <footer className="kl-hoja-pie"><span>{textoSigue(pag)}</span><span>{textoPagina(hoja, pag)}</span></footer>
        </article>
      ))}
    </div>
  )
}
