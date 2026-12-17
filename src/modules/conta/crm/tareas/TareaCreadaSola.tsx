// src/modules/conta/crm/tareas/TareaCreadaSola.tsx
//
// TAUTO · La cabecera de una tarea que se creó sola al analizar un mensaje del cliente: la chapa «Creada sola», el motivo,
// la frase del cliente, el enlace al mensaje de la Bandeja y los dos botones de un toque (Julio, 17/12: «quien la reciba,
// si es un error, que la cierre o la reasigne»). Cada uno confirma en pantalla con contenido (regla 8), con el texto que
// devuelve la base.
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Sparkles, MessageSquareText, XCircle } from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import { motivoTexto, origenTexto } from '@/modules/conta/crm/tareas/automatica'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'

export default function TareaCreadaSola(props: {
  t: api.TareaEntera; personas: PersonaChat[]; ocupado: boolean; abierta: boolean
  hacer: (f: () => Promise<string | void>) => Promise<void>
}) {
  const { t, personas, ocupado, abierta, hacer } = props
  const origenQ = useQuery({
    queryKey: ['crm', 'tareas', 'origen', t.origen_mensaje_id],
    queryFn: () => api.leerMensajeOrigen(t.origen_mensaje_id as string),
    enabled: !!t.origen_mensaje_id,
  })
  const m = origenQ.data
  const masMensajes = Math.max(0, (t.auto_mensajes?.length ?? 1) - 1)
  return (
    <section className="tar-sola" aria-label="Tarea creada sola">
      <div className="tar-sola-cabeza">
        <span className="tar-sola-chapa"><Sparkles size={13} aria-hidden />Creada sola</span>
        <span className="tar-sola-motivo">{motivoTexto(t.auto_motivo)}</span>
        {t.auto_descartada_at && <span className="tar-sola-motivo">Cerrada: no era tarea</span>}
      </div>
      {t.auto_cita && <blockquote className="tar-sola-cita">«{t.auto_cita}»</blockquote>}
      <div className="tar-sola-pie">
        {m ? (
          <Link className="tar-sola-enlace" to={`/conta/crm?conversacion=${m.conversacion_id}`}>
            <MessageSquareText size={14} aria-hidden />Ver mensaje · {origenTexto(m)}
          </Link>
        ) : t.conversacion_id ? (
          <Link className="tar-sola-enlace" to={`/conta/crm?conversacion=${t.conversacion_id}`}><MessageSquareText size={14} aria-hidden />Ver mensaje</Link>
        ) : null}
        {masMensajes > 0 && <span className="tar-gris">y {masMensajes} {masMensajes === 1 ? 'mensaje más' : 'mensajes más'} del mismo hilo</span>}
      </div>
      {abierta && !t.auto_descartada_at && (
        <div className="tar-sola-botones">
          <button className="tar-boton" disabled={ocupado}
            onClick={() => void hacer(() => api.descartarAutomatica(t.id))}>
            <XCircle size={14} aria-hidden />Cerrar: no era tarea
          </button>
          <label className="tar-sola-reasignar">
            <span>Reasignar</span>
            <select className="tar-select" aria-label="Reasignar a" value="" disabled={ocupado}
              onChange={(e) => { const v = e.target.value; if (v) void hacer(() => api.reasignarTarea(t.id, v === '-' ? null : v)) }}>
              <option value="">Elegir persona…</option>
              {personas.filter((p) => p.user_id !== t.responsable_id).map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
              {t.responsable_id && <option value="-">Sin asignar</option>}
            </select>
          </label>
        </div>
      )}
    </section>
  )
}
