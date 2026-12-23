// src/modules/conta/crm/embudos/clientes/VistaDocumento.tsx · EMB9 · Un documento relleno, tal y como va a quedar en el PDF.
import { bloquesDe, tablaDe, type PresupuestoDoc } from './documento'

export default function VistaDocumento({ texto, presupuesto }: { texto: string; presupuesto: PresupuestoDoc | null }) {
  const bloques = bloquesDe(texto), t = presupuesto && tablaDe(presupuesto)
  return (
    <article className="doc-hoja" aria-label="Así queda" tabIndex={0}>
      {!bloques.length && <p className="tar-gris">El documento está vacío.</p>}
      {bloques.map((b, i) => (
        b.tipo === 'presupuesto' ? t && <table key={i}><tbody>{t.filas.map((f, j) => <tr key={j}><td>{f.que}{f.mas && <small>{f.mas}</small>}</td><td>{f.importe}</td></tr>)}</tbody>
          <tfoot><tr><td>Total, IVA incluido{t.despues && <small>{t.despues}</small>}</td><td>{t.total}</td></tr></tfoot></table>
          : b.tipo === 'titulo' ? <h3 key={i}>{b.texto}</h3> : b.tipo === 'apartado' ? <h4 key={i}>{b.texto}</h4> : <p key={i} data-punto={b.tipo === 'punto'}>{b.texto}</p>
      ))}
    </article>
  )
}
