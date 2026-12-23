// src/modules/conta/crm/cobros/AjustesCobros.tsx
//
// C7a · Los ajustes de la pestaña «Cobros» de «Embudos»: si está encendido en la empresa y a quién van las tareas de los
// devueltos, y la tarjeta «Cobranza de fin de mes» (CBV3). Los cambia un administrador; los demás los leen.
import { useState } from 'react'
import { Settings } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import AjusteCobranza from '@/modules/conta/crm/cobranza/AjusteCobranza'
import { guardarAjuste, type AjusteCobros } from './api'
import './cobros.css'

function Ajuste({ empresa, a, personas, alGuardar }: { empresa: string; a: AjusteCobros; personas: PersonaChat[]; alGuardar: (t: string) => void }) {
  const [abierto, setAbierto] = useState(false)
  const [enc, setEnc] = useState(a.encendido)
  const [para, setPara] = useState(a.tarea_para ?? '')
  const [dias, setDias] = useState(a.tarea_dias)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  if (!a.puede_cambiar && !abierto) {
    return <p className="cob-ajuste-linea">{a.encendido ? `Encendido · las tareas de los devueltos van a ${a.tarea_para_nombre ?? 'nadie en concreto (sin asignar)'}` : 'Apagado para esta empresa. Lo enciende un administrador.'}</p>
  }
  if (!abierto) {
    return (
      <p className="cob-ajuste-linea">
        {a.encendido ? <>Encendido · tareas de los devueltos para <b>{a.tarea_para_nombre ?? 'sin asignar'}</b>, en {a.tarea_dias} días hábiles</> : 'Apagado para esta empresa.'}
        {' '}<button type="button" className="cob-boton" onClick={() => setAbierto(true)}><Settings size={13} aria-hidden /> Cambiar</button>
      </p>
    )
  }
  const guardar = async () => {
    setGuardando(true); setError(null)
    try {
      const r = await guardarAjuste(empresa, { encendido: enc, tarea_para: para || null, tarea_dias: dias })
      setAbierto(false)
      alGuardar(r.encendido
        ? `Guardado. Embudo de Cobros encendido${r.traidas ? `: ${r.traidas} notas traídas` : ''}; las tareas de los devueltos van a ${r.tarea_para_nombre ?? 'sin asignar'}.`
        : 'Guardado. Embudo de Cobros apagado para esta empresa: las tarjetas se quedan como están y ya no se mueven.')
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setGuardando(false) }
  }
  return (
    <fieldset className="cob-ajuste">
      <legend>Embudo de Cobros de esta empresa</legend>
      <label><input type="checkbox" checked={enc} onChange={(e) => setEnc(e.target.checked)} /> Encendido (las notas de cargo entran y se mueven solas)</label>
      <label>La tarea de un cargo devuelto va a{' '}
        <select value={para} onChange={(e) => setPara(e.target.value)}>
          <option value="">Nadie en concreto (sin asignar)</option>
          {personas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nombre}</option>)}
        </select>
      </label>
      <label>Vence en <input type="number" min={0} max={30} value={dias} onChange={(e) => setDias(Number(e.target.value))} /> días hábiles</label>
      {error && <p role="alert" className="cob-error">{error}</p>}
      <div className="cob-ajuste-botones">
        <button type="button" className="cob-boton cob-principal" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="cob-boton" onClick={() => setAbierto(false)}>Cancelar</button>
      </div>
    </fieldset>
  )
}

export default function AjustesCobros({ cuenta, empresa, ajuste, personas, alGuardar }: {
  cuenta: string; empresa: { id: string; nombre: string } | null; ajuste: AjusteCobros | null; personas: PersonaChat[]; alGuardar: (t: string) => void
}) {
  return (
    <section className="cob-ajustes" aria-label="Ajustes de Cobros">
      {ajuste && empresa && (
        <div className="crm-tarjeta">
          <h3>Embudo de Cobros{empresa.nombre ? ` de ${empresa.nombre}` : ''}</h3>
          {/* Se rehace al cambiar lo guardado, no en cada lectura: volver a leer no borra lo que se está escribiendo. */}
          <Ajuste key={[empresa.id, ajuste.encendido, ajuste.tarea_para, ajuste.tarea_dias].join()} empresa={empresa.id} a={ajuste} personas={personas} alGuardar={alGuardar} />
        </div>
      )}
      <AjusteCobranza cuenta={cuenta} />
    </section>
  )
}
