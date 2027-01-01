// src/modules/conta/estimacion/RegistrarPresentado130.tsx
//
// P130 (16/12) · «Presentado fuera de Sumied»: se elige el justificante en PDF (Sede de la AEAT o ERP10), Sumied lee sus
// casillas, la fecha, el justificante y el CSV (justificante130.ts), los enseña al lado de lo que calcula hoy y, al
// confirmar, guarda el 130 como presentado TAL CUAL el justificante. Así un trimestre cerrado enseña lo presentado, no un
// recálculo (Julio, 16/12). El PDF no se guarda aquí: solo se lee.

import { Fragment, useState } from 'react'
import { FileText, Send } from 'lucide-react'
import { pdfjs } from '@/modules/conta/plan/leerFicheros'
import { eur, fechaEs, type Trimestre } from './libro'
import { CASILLAS_130, type Casillas } from './modelo130'
import { justificante130DeLaEmpresa, JustificanteNoLeido, paginasTexto, type Justificante130, type PdfJsTexto } from './justificante130'
import { Panel } from './PanelesBanco'

export function RegistrarPresentado130({ t, anio, nif, hoy, ocupado, alCerrar, alGuardar }: {
  t: Trimestre; anio: number; nif: string; hoy: Casillas | null; ocupado: boolean; alCerrar: () => void; alGuardar: (j: Justificante130) => void
}) {
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [j, setJ] = useState<Justificante130 | null>(null)
  const [sinLeer, setSinLeer] = useState<string[]>([])
  const [nombre, setNombre] = useState('')

  async function leer(f: File | undefined) {
    setJ(null); setSinLeer([]); setError(null)
    if (!f) return
    setNombre(f.name); setLeyendo(true)
    try {
      const x = justificante130DeLaEmpresa(await paginasTexto(await pdfjs() as unknown as PdfJsTexto, await f.arrayBuffer()), { nif, ejercicio: anio, trimestre: t })
      setJ(x.j); setSinLeer(x.sinLeer)
    } catch (x) {
      setError(x instanceof JustificanteNoLeido ? x.message : `No se ha podido leer el PDF (${x instanceof Error ? x.message : String(x)}).`)
    } finally { setLeyendo(false) }
  }

  const filas = j ? CASILLAS_130.filter((k) => j.casillas[k] !== 0 || (hoy?.[k] ?? 0) !== 0) : []
  const nDif = j && hoy ? filas.filter((k) => j.casillas[k] !== hoy[k]).length : 0

  return (
    <Panel titulo="Presentado fuera de Sumied" sub={`El 130 del ${t}T de ${anio}, presentado en ERP10 o en la Sede. Sumied lee el justificante y guarda sus casillas tal cual, sin recalcular.`}
      ancho="estrecho" alCerrar={alCerrar}
      pie={<><button type="button" className="au-hb" data-tipo="pri" disabled={!j || ocupado} onClick={() => j && alGuardar(j)} data-prueba="guardar-presentado-fuera">
        <Send aria-hidden /> {ocupado ? 'Guardando…' : 'Guardar como presentado'}</button><button type="button" className="au-hb" onClick={alCerrar}>Cancelar</button></>}>
      <label className="au-campo"><span>Justificante en PDF (el de la Sede o el de ERP10)</span>
        <input className="au-control" type="file" accept="application/pdf,.pdf" aria-label="Justificante en PDF" disabled={leyendo || ocupado} onChange={(x) => void leer(x.target.files?.[0])} />
      </label>
      {leyendo && <p className="au-nota"><FileText aria-hidden size={14} /> Leyendo {nombre}…</p>}
      {error && <div className="au-caja" data-tono="mal" role="alert" data-prueba="justificante-no-leido"><span className="au-ic">!</span><div>{error}</div></div>}
      {j && (<>
        <div className="au-caja" data-tono="ok" data-prueba="justificante-leido"><span className="au-ic">✓</span><div>
          Leído el 130 de <b>{j.nifDeclarante}</b>: presentado el <b>{fechaEs(j.presentadoEl)}</b>{j.justificante ? <>, justificante <b>{j.justificante}</b></> : ', sin número de justificante'}{j.csv ? <>, CSV <b>{j.csv}</b></> : ''}. Resultado (casilla 19): <b>{eur(j.casillas['19'])} €</b>.
        </div></div>
        {sinLeer.length > 0 && <div className="au-caja" data-tono="rev" role="alert" data-prueba="otros-130-sin-leer"><span className="au-ic">!</span><div>
          En el PDF hay {sinLeer.length === 1 ? 'otro 130 que no se ha podido leer' : `otros ${sinLeer.length} 130 que no se han podido leer`}: {[...new Set(sinLeer)].join(' ')} Antes de guardar, mira que no sea uno posterior de este mismo trimestre.
        </div></div>}
        <div className="m1-tabla-dif" data-prueba="casillas-justificante"><span /><span>Justificante</span><span>Sumied hoy</span>
          {filas.map((k) => <Fragment key={k}><span>Casilla {k}</span><b>{eur(j.casillas[k])}</b><b data-cambia={hoy && hoy[k] !== j.casillas[k] ? 'si' : undefined}>{hoy ? eur(hoy[k]) : '—'}</b></Fragment>)}
        </div>
        <p className="au-nota">{nDif
          ? `${nDif} ${nDif === 1 ? 'casilla no coincide' : 'casillas no coinciden'} con lo que Sumied calcula hoy con los libros. Se guarda lo del justificante, que es lo presentado; la diferencia se seguirá viendo en el 130.`
          : 'Coincide con lo que Sumied calcula hoy con los libros.'}</p>
      </>)}
    </Panel>
  )
}
