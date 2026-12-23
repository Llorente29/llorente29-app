// src/modules/conta/crm/tareas/Vuelve.tsx
//
// TAR4 · Cada cuánto se repite una tarea y cuándo me la recuerda Sumied. La base ya hacía las dos cosas (CRM05): al marcarla
// hecha nace la siguiente, y el recordatorio avisa a su hora solo a quien lo puso. Aquí se eligen y se dice qué va a pasar.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { diaYHora } from '@/lib/fechas'
import * as api from '@/modules/conta/crm/tareas/api'
import { aCampoFecha, claveRepetir, deCampoFecha, opcionesDeRecordatorio, opcionesDeRepetir, textoRepetir, type Repetir } from '@/modules/conta/crm/tareas/modelo'

type Hacer = (f: () => Promise<string | void>) => Promise<void>

export function ElegirRepetir({ valor, alElegir, disabled }: { valor: Repetir | null; alElegir: (r: Repetir | null) => void; disabled?: boolean }) {
  const opciones = opcionesDeRepetir(valor)
  return (
    <select className="tar-select" aria-label="Se repite" value={claveRepetir(valor)} disabled={disabled} onChange={(e) => alElegir(opciones.find((o) => o.clave === e.target.value)?.valor ?? null)}>
      {opciones.map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}
    </select>
  )
}

/** Un momento: los de un clic o «Otro momento…», que abre el día y la hora. */
export function ElegirRecordatorio({ valor, vence, alElegir, disabled }: { valor: string | null; vence: string | null; alElegir: (at: string | null) => void; disabled?: boolean }) {
  const [otro, setOtro] = useState(false)
  const opciones = opcionesDeRecordatorio(vence)
  if (otro) {
    return <input autoFocus type="datetime-local" className="tar-input" aria-label="Recordármelo el" defaultValue={aCampoFecha(valor)}
      onBlur={(e) => { const at = deCampoFecha(e.target.value); setOtro(false); if (at && at !== valor) alElegir(at) }} />
  }
  return (
    <select className="tar-select" aria-label="Recordármelo" value={valor ? 'puesto' : ''} disabled={disabled}
      onChange={(e) => { const v = e.target.value; if (v === 'otro') setOtro(true); else alElegir(v ? opciones[Number(v)].at : null) }}>
      <option value="">Sin recordatorio</option>
      {valor && <option value="puesto">{diaYHora(valor)}</option>}
      {opciones.map((o, i) => <option key={o.nombre} value={i}>{o.nombre}</option>)}
      <option value="otro">Otro momento…</option>
    </select>
  )
}

/** Las dos, en una tarea que ya existe. */
export function Repeticion({ t, ocupado, hacer }: { t: Pick<api.TareaEntera, 'id' | 'repetir'>; ocupado: boolean; hacer: Hacer }) {
  return <ElegirRepetir valor={t.repetir ?? null} disabled={ocupado} alElegir={(r) => void hacer(async () => {
    await api.cambiarTarea(t.id, { repetir: r })
    return r ? `${textoRepetir(r)}: al marcarla hecha nace la siguiente.` : 'Ya no se repite.'
  })} />
}

export function MiRecordatorio({ cuenta, t, ocupado, hacer }: { cuenta: string; t: Pick<api.TareaEntera, 'id' | 'vence_at'>; ocupado: boolean; hacer: Hacer }) {
  const q = useQuery({ queryKey: ['crm', 'tareas', 'recordatorios', t.id], queryFn: () => api.leerRecordatorios(t.id) })
  if (q.isError) return <span className="tar-error" role="alert">{(q.error as Error).message}</span>
  const mios = q.data ?? []
  return <ElegirRecordatorio valor={mios[0]?.at ?? null} vence={t.vence_at} disabled={ocupado || !q.isSuccess} alElegir={(at) => void hacer(async () => {
    await api.ponerRecordatorio(cuenta, t.id, at, mios)
    return at ? `Te lo recordaré el ${diaYHora(at)}. Solo a ti.` : 'Recordatorio quitado.'
  })} />
}
