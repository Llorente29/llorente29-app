// src/modules/conta/documentos/EsperaDeLaFactura.tsx
//
// IVA1 · Por qué espera una factura, con el botón que lo arregla. Una pieza suelta: se le da lo de useEspera y se pone
// donde haga falta (hoy, en la recibida, debajo de la barra de los datos, o encima del asiento con el diseño de antes; y en los avisos de la de un autónomo).

import type { Espera } from './useEspera'
import './esperaFactura.css'

export function EsperaDeLaFactura({ espera }: { espera: Espera }) {
  if (espera.error) return <div className="cx-espera" data-tono="mira" role="alert" data-prueba="espera-error"><p>No he podido leer por qué espera: {espera.error}</p></div>
  return <>
    {espera.filas.map((f) => (
      <div key={f.id} className="cx-espera" data-tono={f.tono} role="group" aria-label={f.fuerte} data-prueba={`espera-${f.id}`}>
        <p title={`${f.fuerte} ${f.texto}`}><strong>{f.fuerte}</strong> {f.texto}</p>
        {f.botones.length > 0 && (
          <div>
            {f.botones.map((b) => <button key={b.texto} type="button" disabled={espera.ocupado} onClick={() => espera.arreglar(b.arreglo)}>{b.texto}</button>)}
          </div>
        )}
      </div>
    ))}
  </>
}
