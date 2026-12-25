// src/modules/conta/facturacion/recibos/CobradoSinFacturaDialogo.tsx
//
// CSF2 (24/12) · El diálogo «Cobrado sin factura» de «Recibos y cobros»: cada cobro sin factura, por qué no la tiene y dónde se
// prepara. No hace ninguna factura ni manda nada: lleva a «Facturar el mes» del cobro. Ninguna fila se esconde (regla 7).

import { AlertTriangle, Info, ReceiptText } from 'lucide-react'
import { Link } from 'react-router-dom'
import { rutaFacturarMes } from '@/config/navegacion'
import { euros, fechaLarga } from './modelo'
import { fraseSinFactura, porVia, type ListaSinFactura } from './cobradoSinFactura'

export default function CobradoSinFacturaDialogo({ empresa, lista, cerrar }: { empresa: string; lista: ListaSinFactura; cerrar: () => void }) {
  const { filas } = lista
  return (
    <>
      <div className="velo" onClick={cerrar} />
      <div className="dlg dlg-deuda dlg-sinfac" role="dialog" aria-modal="true" aria-label="Cobrado sin factura" data-sin-factura="">
        <header>
          <ReceiptText aria-hidden="true" />
          <h2>Cobrado sin factura</h2>
          <span className={`nchip${filas.length ? '' : ' bien'}`} data-sin-factura-total="">{filas.length ? fraseSinFactura(filas) : 'Todo tiene su factura'}</span>
        </header>
        <div className="dlg-c">
          <p className="otro">
            Lo cobrado por GoCardless, por el banco o con tarjeta{lista.desde ? ` desde el ${fechaLarga(lista.desde)}` : ''} que no está en ninguna factura.
            {filas.length > 0 && <> {porVia(filas).map((v) => `${v.via}: ${v.n} · ${euros(v.cent)}`).join('; ')}.</>}
          </p>
          {filas.length > 0 && (
            <table className="da-tabla" aria-label="Cobros sin factura">
              <thead><tr><th>Día</th><th>Cliente</th><th>Cómo</th><th className="num">Importe</th><th>Por qué</th><th /></tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.clave} data-cobro={f.clave}>
                    <td className="mono">{f.fecha.slice(8, 10)}/{f.fecha.slice(5, 7)}/{f.fecha.slice(0, 4)}</td>
                    <td title={f.concepto ?? undefined}>{f.cliente ?? <span className="otro">{f.concepto ?? 'Sin cliente'}</span>}</td>
                    <td>{f.via}</td>
                    <td className="num mono">{euros(f.cent)}</td>
                    <td>
                      {f.motivo}
                      {f.puedeSer && <span className="puede"><AlertTriangle aria-hidden="true" />Mira antes la {f.puedeSer}: puede ser la suya.</span>}
                    </td>
                    <td className="da-acc"><Link className="lk" to={rutaFacturarMes(empresa, f.fecha.slice(0, 7))}>Prepararla</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <footer>
          <span className="izq"><Info aria-hidden="true" />Aquí no se hace ninguna factura ni se manda nada al cliente.</span>
          <button type="button" className="btn" onClick={cerrar}>Cerrar</button>
        </footer>
      </div>
    </>
  )
}
