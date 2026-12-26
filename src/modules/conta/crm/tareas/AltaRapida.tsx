// src/modules/conta/crm/tareas/AltaRapida.tsx
//
// TAR5 · Una tarea de un tirón, encima de la lista: «Llamar a Hacienda mañana @Ana» y Intro. Mientras se escribe, dice
// qué día y para quién ha entendido (regla 8): así nadie descubre después que una palabra se ha tomado por fecha.
import { useState } from 'react'
import { Plus, Sparkles } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import { entenderRapida, fechaDeFila, moverAlDia } from '@/modules/conta/crm/tareas/modelo'

export default function AltaRapida({ personas, yo, sinNadie, alCrear, alVarias }: {
  personas: PersonaChat[]; yo: string | null
  /** En «Sin responsable», lo que se escribe nace sin nadie. */
  sinNadie: boolean
  /** Devuelve si se ha creado: si no, lo escrito se queda en la caja. */
  alCrear: (x: { titulo: string; vence_at: string | null; responsable_id: string | null }) => Promise<boolean>
  /** CRMI1 · Contar varias de un tirón. */
  alVarias: () => void
}) {
  const [v, setV] = useState('')
  const [creando, setCreando] = useState(false)
  const { titulo, dia, persona } = entenderRapida(v, personas)
  const vence = dia ? moverAlDia(null, dia) : null
  const para = persona?.user_id ?? (sinNadie ? null : yo)
  const crear = async () => {
    if (!titulo || creando) return
    setCreando(true)
    if (await alCrear({ titulo, vence_at: vence, responsable_id: para })) setV('')
    setCreando(false)
  }
  return (
    <form className="tl-rapida" onSubmit={(e) => { e.preventDefault(); void crear() }}>
      <Plus size={16} aria-hidden />
      <input value={v} onChange={(e) => setV(e.target.value)} aria-label="Alta rápida" placeholder="Escribe una tarea y pulsa Intro. Por ejemplo: Llamar a Hacienda mañana @Ana" />
      {titulo && <span className="tl-rapida-dice" aria-live="polite">{vence ? fechaDeFila(vence) : 'Sin fecha'}, {!para ? 'sin responsable' : para === yo ? 'para ti' : `para ${persona?.nombre}`}</span>}
      {titulo && <button type="submit" className="tar-boton principal" disabled={creando}>Crear</button>}
      {!v && <button type="button" className="ia-boton" onClick={alVarias} aria-label="Varias de un tirón"><Sparkles size={14} aria-hidden /><b>Varias<span> de un tirón</span></b></button>}
    </form>
  )
}
