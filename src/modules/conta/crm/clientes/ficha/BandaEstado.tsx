// src/modules/conta/crm/clientes/ficha/BandaEstado.tsx
//
// FD3 · La banda de estado (definición §4.1): «● Activo» + «estimado» + hasta 3 comprobaciones con ✓/✗ + «Calculado…» y «Por qué».
// Las comprobaciones se derivan en el cliente. 26/12 · Si está por confirmar lo decide una persona: «Sigue activo» o «Ya no es
// cliente» (conta_crm_cliente_decidir). El cálculo que se repite solo no lo pisa, y se puede deshacer.
import { useState } from 'react'
import { AlertTriangle, Check, X } from 'lucide-react'
import { haceCuanto, horaMadrid, type FilaEstado360 } from '@/modules/conta/crm/clientes/ficha/modelo'
import { useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import type { DecidirEstado, DecisionEstado } from '@/modules/conta/crm/clientes/ficha/datosEstado'
import { tituloBanda, type Comprobacion } from '@/modules/conta/crm/clientes/ficha/modeloCabecera'

function Decidir({ e, decidir }: { e: FilaEstado360; decidir: DecidirEstado }) {
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const avisar = useAviso()
  const hacer = async (que: DecisionEstado | null) => {
    setOcupado(true); setFallo(null)
    try { avisar((await decidir(que)).frase) } catch (x) { setFallo((x as Error).message) } finally { setOcupado(false) }
  }
  const porConfirmar = e.revisar && e.estado === 'inactivo'
  // Lo que no es estimado lo dijo una persona: se puede deshacer.
  if (!porConfirmar && e.estimado) return null
  return (
    <div className="fc-estado-decidir">
      {porConfirmar ? (
        <>
          <span>¿Sigue siendo cliente?</span>
          <button type="button" className="eq-boton eq-boton-accion" disabled={ocupado} onClick={() => void hacer('sigue')}>Sigue activo</button>
          <button type="button" className="eq-boton" disabled={ocupado} onClick={() => void hacer('ya_no')}>Ya no es cliente</button>
        </>
      ) : <button type="button" className="eq-boton" disabled={ocupado} onClick={() => void hacer(null)}>Deshacer lo confirmado</button>}
      {fallo && <p className="eq-error" role="alert">No se ha guardado: {fallo}</p>}
    </div>
  )
}

export function BandaEstado({ e, comprobaciones, ahora, decidir }: { e: FilaEstado360 | null; comprobaciones: Comprobacion[]; ahora: Date; decidir?: DecidirEstado }) {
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
      {decidir && <Decidir e={e} decidir={decidir} />}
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
