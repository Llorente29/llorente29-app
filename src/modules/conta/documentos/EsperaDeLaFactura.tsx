// src/modules/conta/documentos/EsperaDeLaFactura.tsx
//
// IVA1 · Por qué espera una factura, con el botón que lo arregla. Una pieza suelta: se le da lo de useEspera y se pone
// donde haga falta (hoy, en la recibida, debajo de la barra de los datos, o encima del asiento con el diseño de antes; y en los avisos de la de un autónomo).

import { useState } from 'react'
import { leerImporteEs } from '@/modules/conta/lib/recibidaAMano'
import type { Espera } from './useEspera'
import './esperaFactura.css'

/** MON1 · La casilla de lo que se cargó en euros. */
function PonerEuros({ espera }: { espera: Espera }) {
  const [texto, setTexto] = useState('')
  const n = leerImporteEs(texto)
  const vale = n !== null && Number.isFinite(n) && n !== 0
  const guardar = () => { if (vale && !espera.ocupado) espera.arreglar({ que: 'euros', total: n }) }
  return (
    <div>
      <label><input aria-label="Lo que se cargó en euros" inputMode="decimal" placeholder="0,00" value={texto} onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); guardar() } }} /> €</label>
      <button type="button" disabled={!vale || espera.ocupado} onClick={guardar}>{espera.ocupado ? 'Guardando…' : 'Guardar los euros'}</button>
    </div>
  )
}

export function EsperaDeLaFactura({ espera }: { espera: Espera }) {
  if (espera.error) return <div className="cx-espera" data-tono="mira" role="alert" data-prueba="espera-error"><p>No he podido leer por qué espera: {espera.error}</p></div>
  return <>
    {espera.filas.map((f) => (
      <div key={f.id} className="cx-espera" data-tono={f.tono} role="group" aria-label={f.fuerte} data-prueba={`espera-${f.id}`}>
        <p title={`${f.fuerte} ${f.texto}`}><strong>{f.fuerte}</strong> {f.texto}</p>
        {f.pideEuros && <PonerEuros espera={espera} />}
        {f.botones.length > 0 && (
          <div>
            {f.botones.map((b) => <button key={b.texto} type="button" disabled={espera.ocupado} onClick={() => espera.arreglar(b.arreglo)}>{b.texto}</button>)}
          </div>
        )}
      </div>
    ))}
  </>
}
