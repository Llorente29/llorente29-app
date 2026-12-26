// src/modules/conta/crm/tareas/ia/ProponerPasos.tsx
//
// CRMI1 · «Proponer pasos»: la IA lee la tarea y propone cómo hacerla. Nada se añade solo: se enseñan con su casilla, se
// retocan y se añaden los elegidos (y, si la tarea no lo tenía, su tiempo previsto).
import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { proponerPasos } from '@/modules/conta/crm/tareas/ia/apiIa'
import * as api from '@/modules/conta/crm/tareas/api'
import { tiempo } from '@/modules/conta/crm/tareas/modelo'

export default function ProponerPasos({ cuenta, tarea, orden, lista, sinTiempo, ocupado, hacer }: {
  cuenta: string; tarea: string
  /** El orden del primero que se añada, y la lista a la que van (sin ella, la de fábrica). */
  orden: number; lista?: string
  sinTiempo: boolean; ocupado: boolean; hacer: (f: () => Promise<string>) => unknown
}) {
  const [pensando, setPensando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pasos, setPasos] = useState<{ texto: string; va: boolean }[] | null>(null)
  const [estimado, setEstimado] = useState<number | null>(null)
  const [conTiempo, setConTiempo] = useState(true)
  const van = (pasos ?? []).filter((p) => p.va && p.texto.trim())

  const pedir = async () => {
    setPensando(true); setError(null)
    try {
      const r = await proponerPasos(cuenta, tarea)
      if (!r.pasos.length) { setError('No se le ocurre ningún paso que no tenga ya. Escribe algo más en la descripción y vuelve a probar.'); return }
      setPasos(r.pasos.map((texto) => ({ texto, va: true }))); setEstimado(sinTiempo ? r.estimado_min : null)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setPensando(false) }
  }
  const anadir = () => hacer(async () => {
    const poner = estimado && conTiempo
    for (const [i, p] of van.entries()) await api.ponerPunto(cuenta, tarea, p.texto.trim(), orden + i, lista)
    if (poner) await api.cambiarTarea(tarea, { estimado_min: estimado })
    setPasos(null)
    return `${van.length === 1 ? '1 paso añadido' : `${van.length} pasos añadidos`}${poner ? `, y ${tiempo(estimado)} de tiempo previsto` : ''}.`
  })

  if (!pasos) {
    return (
      <div className="ia-pide">
        <button type="button" className="ia-boton" disabled={pensando || ocupado} onClick={() => void pedir()}><Sparkles size={14} aria-hidden />{pensando ? 'Pensando los pasos…' : 'Proponer pasos'}</button>
        {error && <p className="tar-error" role="alert">{error}</p>}
      </div>
    )
  }
  return (
    <div className="ia-caja" role="group" aria-label="Pasos propuestos">
      <p className="ia-titulo"><Sparkles size={14} aria-hidden />Propuestos por la IA. Quita o cambia lo que quieras antes de añadirlos.</p>
      <ul>
        {pasos.map((p, i) => (
          <li key={i}>
            <input type="checkbox" checked={p.va} aria-label={`Añadir «${p.texto}»`} onChange={(e) => setPasos(pasos.map((x, j) => (j === i ? { ...x, va: e.target.checked } : x)))} />
            <input className="tar-input" value={p.texto} maxLength={500} aria-label={`Paso propuesto ${i + 1}`} onChange={(e) => setPasos(pasos.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)))} />
          </li>
        ))}
      </ul>
      {estimado && <label className="ia-tiempo"><input type="checkbox" checked={conTiempo} onChange={(e) => setConTiempo(e.target.checked)} />Poner {tiempo(estimado)} de tiempo previsto</label>}
      <div className="ia-pie">
        <button type="button" className="tar-boton principal" disabled={!van.length || ocupado} onClick={() => void anadir()}>{van.length === 1 ? 'Añadir 1 paso' : `Añadir ${van.length} pasos`}</button>
        <button type="button" className="tar-boton" onClick={() => setPasos(null)}>Descartar</button>
      </div>
    </div>
  )
}
