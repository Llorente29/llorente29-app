// src/modules/conta/facturacion/recibos/TablaSituacion.tsx
//
// CS1 (16/12) · La situación de la cuenta en la vista previa de «Reclamar ahora»: la misma tabla que va dentro del correo
// (desgloseEnHtml), con las mismas columnas y cifras, para que lo que se ve sea lo que sale.

import { euros, type Desglose } from '../../../../../supabase/functions/_shared/cobros/desgloseCarta.ts'

const ddmm = (f: string | null) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '—')

/** color: el de la empresa en el aviso (colorDe), el mismo del total en el correo. */
export function TablaSituacion({ d, color }: { d: Desglose; color: string }) {
  return (
    <table className="situ" aria-label="Situación de la cuenta">
      <thead>
        <tr><th scope="col">Concepto</th><th scope="col" className="r">Cargado</th><th scope="col" className="r">Devuelto</th><th scope="col" className="r">Importe</th><th scope="col">Pagado</th><th scope="col" className="r">Pendiente</th></tr>
      </thead>
      <tbody>
        {d.lineas.map((l) => (
          <tr key={l.id}>
            <td>{l.concepto}</td><td className="r">{ddmm(l.cargado)}</td><td className="r">{ddmm(l.devuelto)}</td><td className="r">{euros(l.importeCent)}</td>
            <td>{l.pagado ?? '—'}</td><td className="r b">{euros(l.pendienteCent)}</td>
          </tr>
        ))}
        {d.recargoCent > 0 && (
          <tr><td colSpan={5}>Recargo por devolución ({d.devueltosConRecargo} {d.devueltosConRecargo === 1 ? 'recibo' : 'recibos'} × {euros(Math.round(d.recargoCent / Math.max(1, d.devueltosConRecargo)))})</td><td className="r b">{euros(d.recargoCent)}</td></tr>
        )}
      </tbody>
      <tfoot><tr><td colSpan={5} style={{ background: color }}>TOTAL PENDIENTE</td><td className="r" style={{ background: color }}>{euros(d.totalCent)}</td></tr></tfoot>
    </table>
  )
}
