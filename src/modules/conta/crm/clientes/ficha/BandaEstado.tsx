// src/modules/conta/crm/clientes/ficha/BandaEstado.tsx
//
// FD3 · La banda de estado (definición §4.1): «● Activo» + «estimado» + hasta 3 comprobaciones con ✓/✗ + «Calculado…» y «Por qué».
// Las comprobaciones se derivan en el cliente (sin migración). Marcar a mano no está en este paso: A COMPROBAR.
import { useState } from 'react'
import { AlertTriangle, Check, X } from 'lucide-react'
import { haceCuanto, horaMadrid, type FilaEstado360 } from '@/modules/conta/crm/clientes/ficha/modelo'
import { tituloBanda, type Comprobacion } from '@/modules/conta/crm/clientes/ficha/modeloCabecera'

export function BandaEstado({ e, comprobaciones, ahora }: { e: FilaEstado360 | null; comprobaciones: Comprobacion[]; ahora: Date }) {
  const [abierto, setAbierto] = useState(false)
  if (!e) return <section className="fc-estado fc-estado-sin" aria-label="Estado del cliente"><b>Sin calcular</b><span className="fc-tenue">El estado se calcula cada pocos minutos.</span></section>
  const clase = e.revisar ? 'revisar' : e.estado
  return (
    <section className={`fc-estado fc-estado-${clase}`} aria-label="Estado del cliente">
      <div className="fc-estado-fila">
        <b className="fc-estado-titulo"><span className="fc-estado-punto" aria-hidden>●</span> {tituloBanda(e.estado, e.revisar)}</b>
        {e.estimado && <span className="fc-estado-et">estimado</span>}
        {e.revisar && e.estado === 'activo' && <span className="fc-estado-et">activo estimado</span>}
        <ul className="fc-comprobaciones">
          {comprobaciones.map((c) => (
            <li key={c.id} className={c.ok ? 'fc-ok' : 'fc-ko'}>{c.ok ? <Check size={13} aria-label="Cumple" /> : <X size={13} aria-label="No cumple" />}<span>{c.texto}</span></li>
          ))}
        </ul>
        {e.calculado_at && <span className="fc-tenue fc-der">Calculado {haceCuanto(e.calculado_at, ahora)} a las {horaMadrid(e.calculado_at)}</span>}
        <button type="button" className="eq-boton eq-boton-chico" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>Por qué</button>
      </div>
      {abierto && (
        <div className="fc-porque" role="region" aria-label="Por qué tiene este estado">
          {e.revisar && <p><AlertTriangle size={13} aria-hidden /> Hay algo que revisar a mano antes de fiarse de este estado.</p>}
          <p>{e.porque}</p>
          {e.calculado_at && <p className="fc-tenue">Calculado el {new Date(e.calculado_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' })} a las {horaMadrid(e.calculado_at)}.</p>}
        </div>
      )}
    </section>
  )
}
