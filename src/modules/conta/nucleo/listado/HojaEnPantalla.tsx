// src/modules/conta/nucleo/listado/HojaEnPantalla.tsx
//
// La hoja como se imprime, con las páginas seguidas. La usan los listados («Ver como se imprime») y el mayor nuevo
// («Ver en pantalla»).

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

export function HojaEnPantalla({ hoja }: { hoja: Hoja }) {
  return (
    <div className="kl-mesa">
      {/* Julio, 31/12: las páginas seguidas, sin botón de «siguiente»; cada una con su pie, como se imprime. */}
      {hoja.paginas.map((pag) => (
        <article key={pag.numero} className="kl-hoja" data-apaisada={hoja.apaisada || undefined} data-compacta={hoja.columnas.length > 8 || undefined} style={{ fontSize: `${(12 * hoja.letra) / 8}px` }} aria-label={`${hoja.titulo}, página ${pag.numero}`}>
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
