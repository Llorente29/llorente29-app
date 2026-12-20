// src/modules/conta/estimacion/RegistrarPresentado131.tsx
//
// M131d2 (19/12) · «Presentado fuera de Sumied» del 131: las 15 casillas del justificante (ERP10 o la Sede), tecleadas, con la fecha, el justificante y
// el CSV. Se enseñan al lado de lo que Sumied calcula hoy y, al confirmar, se guarda el 131 como presentado TAL CUAL. La base valida la aritmética
// del impreso (07 = 02 + 04 + 06; 10 = 07 − 08 − 09; 13 = 10 − 11 − 12; 15 = 13 − 14). Aún no hay lector de PDF del 131 (llegarán con el del 51).
import { Fragment, useState } from 'react'
import { Send } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { eur } from './libro'
import { CASILLAS_131, type Casilla131, type Casillas131 } from './modulos'
import { Panel } from './PanelesBanco'
import { centimos131, errorCasillas131 } from './presentadoFuera131'

export function RegistrarPresentado131({ t, anio, hoy, ocupado, alCerrar, alGuardar }: {
  t: number; anio: number; hoy: Casillas131 | null; ocupado: boolean; alCerrar: () => void
  alGuardar: (j: { casillas: Casillas131; fecha: string; justificante: string | null; csv: string | null }) => void
}) {
  const [txt, setTxt] = useState<Record<string, string>>({})
  const [fecha, setFecha] = useState(hoyEnMadrid())
  const [just, setJust] = useState('')
  const [csv, setCsv] = useState('')
  const cs = {} as Casillas131
  let faltan = false
  for (const k of CASILLAS_131) { const n = centimos131(txt[k] ?? ''); if (n === null) faltan = true; else cs[k as Casilla131] = n }
  const err = faltan ? null : errorCasillas131(cs)
  const justOk = !just.trim() || /^\d{13}$/.test(just.replace(/\s/g, ''))
  const csvOk = !csv.trim() || /^[A-Z0-9]{16}$/.test(csv.replace(/\s/g, '').toUpperCase())
  const nDif = hoy && !faltan ? CASILLAS_131.filter((k) => cs[k] !== hoy[k]).length : 0
  return (
    <Panel titulo="Presentado fuera de Sumied" sub={`El 131 del ${t}T de ${anio}, presentado en ERP10 o en la Sede. Apunta las 15 casillas del justificante: se guardan tal cual, sin recalcular.`}
      ancho="estrecho" alCerrar={alCerrar}
      pie={<><button type="button" className="au-hb" data-tipo="pri" disabled={faltan || !!err || !justOk || !csvOk || !fecha || ocupado} data-prueba="guardar-presentado-fuera-131"
        onClick={() => alGuardar({ casillas: cs, fecha, justificante: just.replace(/\s/g, '') || null, csv: csv.replace(/\s/g, '').toUpperCase() || null })}>
        <Send aria-hidden /> {ocupado ? 'Guardando…' : 'Guardar como presentado'}</button><button type="button" className="au-hb" onClick={alCerrar}>Cancelar</button></>}>
      <div className="m1-tabla-dif" data-prueba="casillas-fuera-131"><span /><span>Justificante</span><span>Sumied hoy</span>
        {CASILLAS_131.map((k) => <Fragment key={k}><span>Casilla {k}</span>
          <input className="au-control" aria-label={`Casilla ${k} del justificante`} inputMode="decimal" value={txt[k] ?? ''} onChange={(x) => setTxt({ ...txt, [k]: x.target.value })} />
          <b data-cambia={hoy && k in cs && hoy[k] !== cs[k] ? 'si' : undefined}>{hoy ? eur(hoy[k]) : '—'}</b></Fragment>)}
      </div>
      {err && <div className="au-caja" data-tono="mal" role="alert"><span className="au-ic">!</span><div>{err} Revisa lo tecleado contra el justificante.</div></div>}
      <label className="au-campo"><span>Fecha de presentación</span><input className="au-control" type="date" value={fecha} onChange={(x) => setFecha(x.target.value)} /></label>
      <label className="au-campo"><span>N.º de justificante (13 cifras, si lo tienes)</span><input className="au-control" value={just} onChange={(x) => setJust(x.target.value)} aria-invalid={!justOk} /></label>
      <label className="au-campo"><span>CSV (16 caracteres, si lo tienes)</span><input className="au-control" value={csv} onChange={(x) => setCsv(x.target.value)} aria-invalid={!csvOk} /></label>
      {!faltan && !err && <p className="au-nota">{hoy ? (nDif ? `${nDif} ${nDif === 1 ? 'casilla no coincide' : 'casillas no coinciden'} con lo que Sumied calcula hoy. Se guarda lo del justificante, que es lo presentado.` : 'Coincide con lo que Sumied calcula hoy.') : 'Sumied aún no puede calcular este trimestre (faltan datos-base): se guarda lo del justificante.'}</p>}
    </Panel>
  )
}
