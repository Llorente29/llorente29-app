// src/modules/conta/facturacion/recibos/SemaforoSuspension.tsx
//
// RS3 (Julio, 19/12) · Dentro de «Los avisos de hoy», debajo de cada suspensión: lo revisado (verde o rojo) y, con algo en
// rojo, la casilla del motivo. La base frena la suspensión igualmente (disparador de conta_recobro_suspension).
import { AlertTriangle, CircleCheck } from 'lucide-react'
import { frenoDelSemaforo, type EstadoSemaforo } from './semaforo'

export function SemaforoSuspension({ cliente, estado, motivo, onMotivo, bloqueado }: { cliente: string; estado: EstadoSemaforo | undefined; motivo: string; onMotivo: (t: string) => void; bloqueado: boolean }) {
  const freno = frenoDelSemaforo(estado, motivo)
  const s = estado && !('fallo' in estado) ? estado : null
  return (
    <div className="semaforo" data-semaforo={s ? s.rojos : ''}>
      {s && (
        <ul className="hara">
          {s.revisado.map((c) => (
            <li key={c.clave} data-ok={c.ok}>{c.ok ? <CircleCheck aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}<span>{c.texto}</span></li>
          ))}
        </ul>
      )}
      {s && s.rojos > 0 && (
        <label className="nota2">Motivo para suspender igualmente
          <input type="text" aria-label={`Motivo para suspender a ${cliente}`} value={motivo} maxLength={500} disabled={bloqueado} onChange={(e) => onMotivo(e.target.value)} />
        </label>
      )}
      {freno && <p className="nota2" role="alert"><AlertTriangle aria-hidden="true" />{freno}</p>}
    </div>
  )
}
