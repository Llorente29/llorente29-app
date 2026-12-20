// src/modules/conta/crm/tareas/TareaCreadaSola.tsx
//
// TAUTO · La cabecera de una tarea que se creó sola al analizar un mensaje del cliente, en UNA línea: la chapa «Creada
// sola · motivo» y los dos botones de un toque (Julio, 17/12: «quien la reciba, si es un error, que la cierre o la
// reasigne»). El mensaje no se repite aquí: es la primera burbuja del chat de la tarea (Julio, 19/12: «¿no debería estar
// el correo en la parte del chat?»). Cada botón confirma en pantalla con contenido (regla 8), con el texto de la base.
import { Sparkles, XCircle } from 'lucide-react'
import * as api from '@/modules/conta/crm/tareas/api'
import { motivoTexto } from '@/modules/conta/crm/tareas/automatica'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'

export default function TareaCreadaSola(props: {
  t: api.TareaEntera; personas: PersonaChat[]; ocupado: boolean; abierta: boolean
  hacer: (f: () => Promise<string | void>) => Promise<void>
}) {
  const { t, personas, ocupado, abierta, hacer } = props
  return (
    <section className="tar-sola" aria-label="Tarea creada sola">
      <span className="tar-sola-chapa"><Sparkles size={13} aria-hidden />Creada sola<span className="tar-sola-punto" aria-hidden>·</span>{motivoTexto(t.auto_motivo)}</span>
      {t.auto_descartada_at && <span className="tar-sola-motivo">Cerrada: no era tarea</span>}
      {abierta && !t.auto_descartada_at && (
        <div className="tar-sola-botones">
          <button className="tar-boton" disabled={ocupado}
            onClick={() => void hacer(() => api.descartarAutomatica(t.id))}>
            <XCircle size={14} aria-hidden />Cerrar: no era tarea
          </button>
          <select className="tar-select" aria-label="Reasignar a" value="" disabled={ocupado}
            onChange={(e) => { const v = e.target.value; if (v) void hacer(() => api.reasignarTarea(t.id, v === '-' ? null : v)) }}>
            <option value="">Reasignar…</option>
            {personas.filter((p) => p.user_id !== t.responsable_id).map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
            {t.responsable_id && <option value="-">Sin asignar</option>}
          </select>
        </div>
      )}
    </section>
  )
}
