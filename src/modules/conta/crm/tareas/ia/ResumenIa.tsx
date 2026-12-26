// src/modules/conta/crm/tareas/ia/ResumenIa.tsx
//
// CRMI1 · En qué punto está la tarea, sin leer toda su conversación: lo hecho, lo que falta y lo siguiente. Se pide a mano y se
// guarda; al volver a abrirla sale el último, y dice si después ha habido más mensajes.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Sparkles } from 'lucide-react'
import { leerResumen, resumirTarea, type FraseTarea } from '@/modules/conta/crm/tareas/ia/apiIa'
import { diaHora, type Comentario } from '@/modules/conta/crm/tareas/modelo'

/** Con menos mensajes que estos se leen antes que el resumen. */
const MINIMO = 4

export default function ResumenIa({ cuenta, tarea, charla }: { cuenta: string; tarea: string; /** La conversación, tal y como se ha leído. */ charla: readonly Pick<Comentario, 'tipo' | 'borrado_at' | 'creado_at'>[] }) {
  const qc = useQueryClient()
  const mensajes = charla.filter((c) => c.tipo === 'mensaje' && !c.borrado_at)
  const clave = ['crm', 'tareas', 'resumen-ia', tarea]
  const q = useQuery({ queryKey: clave, queryFn: () => leerResumen(tarea), enabled: mensajes.length >= MINIMO, retry: false })
  const [pensando, setPensando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [visto, setVisto] = useState(true)
  if (mensajes.length < MINIMO && !q.data) return null
  const pedir = async () => {
    setPensando(true); setError(null)
    try { qc.setQueryData(clave, await resumirTarea(cuenta, tarea)); setVisto(true) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setPensando(false) }
  }
  const r = q.data
  const nuevos = r ? mensajes.filter((c) => c.creado_at > r.creado_at).length : 0
  const fallo = error ?? (q.error as Error | null)?.message
  const boton = <button type="button" className="ia-boton" disabled={pensando} onClick={() => void pedir()}><Sparkles size={14} aria-hidden />{pensando ? 'Leyendo la conversación…' : r ? 'Volver a resumir' : 'Resumir la conversación'}</button>
  const bloque = (titulo: string, frases: FraseTarea[]) => frases.length > 0 && <><dt>{titulo}</dt><dd>{frases.map((f) => <p key={f.texto}>{f.texto}</p>)}</dd></>
  const vacio = r && !r.resultado.hecho.length && !r.resultado.falta.length && !r.resultado.siguiente
  return (
    <div className="ia-resumen">
      {r && (
        <section className="ia-caja" aria-label="Resumen de la conversación">
          <button type="button" className="ia-titulo" aria-expanded={visto} onClick={() => setVisto(!visto)}>
            <Sparkles size={14} aria-hidden /><b>Resumen</b><span>{diaHora(r.creado_at)}{nuevos > 0 ? `. Después ${nuevos === 1 ? 'hay 1 mensaje más' : `hay ${nuevos} mensajes más`}` : ''}</span>
          </button>
          {visto && (vacio ? <p>Los mensajes no dejan claro en qué punto está.</p> : (
            <dl>{bloque('Hecho', r.resultado.hecho)}{bloque('Falta', r.resultado.falta)}{r.resultado.siguiente && bloque('Lo siguiente', [r.resultado.siguiente])}</dl>
          ))}
        </section>
      )}
      {(!r || nuevos > 0) && !q.isPending && boton}
      {fallo && <p className="tar-error" role="alert">{fallo}</p>}
    </div>
  )
}
