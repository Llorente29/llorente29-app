// src/modules/conta/crm/embudos/clientes/VistaDocumento.tsx · EMB9 · Un documento relleno con la hoja de la empresa, como va a quedar en el PDF
// (documentoPdf.ts: si se cambia uno, se cambia el otro).
import { Fragment, type CSSProperties } from 'react'
import { bloquesDe, tablaDe, trabajosDe, trozosDe, type HojaDoc } from './documento'

const Rico = ({ t }: { t: string }) => trozosDe(t).map((x, i) => (x.fuerte ? <b key={i}>{x.texto}</b> : <Fragment key={i}>{x.texto}</Fragment>))
const Tabla = ({ cabeza, filas }: { cabeza: string[]; filas: string[][] }) => (
  <table><thead><tr>{cabeza.map((c, i) => <th key={i}>{c}</th>)}</tr></thead><tbody>{filas.map((f, i) => <tr key={i}>{f.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>
)

export default function VistaDocumento({ texto, hoja }: { texto: string; hoja: HojaDoc }) {
  const { membrete: m, cliente, presupuesto } = hoja, bloques = bloquesDe(texto), precio = presupuesto && tablaDe(presupuesto)
  return (
    <article className="doc-hoja" aria-label="Así queda" tabIndex={0} style={{ '--doc': m.color } as CSSProperties}>
      <header>
        <div>{m.logo && <img alt={`Logo de ${m.nombre}`} src={`data:image/${m.logo.formato.toLowerCase()};base64,${m.logo.base64}`} />}</div>
        <div className="doc-titulo">{bloques.map((b, i) => (b.tipo === 'titulo' ? <h3 key={i}>{b.texto}</h3> : b.tipo === 'subtitulo' ? <p key={i}>{b.texto}</p> : null))}<p>Fecha: {hoja.fecha}</p></div>
        <address><b>{m.nombre.toUpperCase()}</b><br />NIF {m.nif}{[...m.direccion, m.contacto].filter(Boolean).map((l) => <Fragment key={l}><br />{l}</Fragment>)}</address>
        <address className="doc-cliente"><small>CLIENTE</small><b>{cliente.nombre.toUpperCase()}</b>{[cliente.nif && `NIF ${cliente.nif}`, ...cliente.lineas].filter(Boolean).map((l) => <Fragment key={l}><br />{l}</Fragment>)}</address>
      </header>
      {!bloques.length && <p className="tar-gris">El documento está vacío.</p>}
      {bloques.map((b, i) => {
        if (b.tipo === 'titulo' || b.tipo === 'subtitulo') return null
        if (b.tipo === 'apartado') return <h4 key={i}>{b.texto}</h4>
        if (b.tipo === 'parrafo' || b.tipo === 'punto') return <p key={i} data-punto={b.tipo === 'punto'}><Rico t={b.texto} /></p>
        if (b.tipo === 'tabla') return <Tabla key={i} cabeza={b.cabeza} filas={b.filas} />
        if (b.tipo === 'firmas') return (
          <table key={i} className="doc-firmas"><thead><tr><th>Por {cliente.nombre}</th><th>Por {m.nombre}</th></tr></thead><tbody>
            <tr><td>Firma:</td><td>Firma: {m.firma?.imagen && <img alt={`Firma de ${m.firma.nombre}`} src={m.firma.imagen} />}</td></tr>
            {([['Nombre', m.firma?.nombre], ['DNI o NIE', m.firma?.documento], ['Cargo', m.firma?.cargo]] as const).map(([k, v]) => <tr key={k}><td>{k}: ______________</td><td>{k}: {v || '______________'}</td></tr>)}
          </tbody></table>)
        if (!presupuesto || !precio) return null
        if (b.tipo === 'trabajos') return <Tabla key={i} {...trabajosDe(presupuesto)} />
        return <Fragment key={i}><table className="doc-precio"><thead><tr><th>Concepto</th><th>Importe</th></tr></thead>
          <tbody>{precio.filas.map((f, j) => <tr key={j}><td>{f.que}{f.mas && ` (${f.mas})`}</td><td>{f.importe}</td></tr>)}{precio.iva.map((f) => <tr key={f.que}><td>{f.que}</td><td>{f.importe}</td></tr>)}</tbody>
          <tfoot><tr><td>{precio.iva.length ? 'Total' : 'Total, IVA incluido'}</td><td>{precio.total}</td></tr></tfoot></table>{precio.despues && <p>{precio.despues}</p>}</Fragment>
      })}
      <footer>{m.nombre} · {hoja.pie}</footer>
    </article>
  )
}
