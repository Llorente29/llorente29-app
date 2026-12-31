// src/modules/conta/gestoria/cuotas/PedirAprobacion.tsx
//
// PAP1 · Dentro de «Aprobar el cobro de {mes}»: quién ha cambiado qué desde la última aprobación, la petición de quien lo prepara y su respuesta.
// Puede aprobar la misma persona que hizo los cambios (Julio, 31/12), pero se le dice antes y queda escrito. Solo pinta: lo dice y lo guarda la base
// (conta_cobro_quien_prepara, conta_cobro_pedir y conta_cobro_peticion_contestar).
import { useState } from 'react'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { cambiosTexto } from './quienPrepara'
import type { VistaAprobacion } from './datos'

const cuando = (iso: string) => new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function PedirAprobacion({ vista, mesTexto, alPedir, alContestar }: {
  vista: VistaAprobacion; mesTexto: string
  alPedir: (n: number, totalCent: number, nota: string) => Promise<string>
  alContestar: (id: string, que: 'devolver' | 'retirar', motivo: string) => Promise<string>
}) {
  const [abierto, setAbierto] = useState<'pedir' | 'devolver' | null>(null)
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const q = vista.quien, p = vista.para
  if (!q) return vista.quienError ? <p className="g5-frase" data-tono="mal" role="status">No se ha podido leer quién ha cambiado este cobro: {vista.quienError}</p> : null
  const hacer = async (f: () => Promise<string>) => {
    setOcupado(true)
    try { setAviso({ tono: 'bien', texto: await f() }); setAbierto(null); setTexto('') } catch (e) { setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
    setOcupado(false)
  }
  const abrir = (que: 'pedir' | 'devolver') => { setAbierto(que); setTexto(''); setAviso(null) }
  const pe = q.peticion
  const yaNoEs = pe && p && (pe.total_cent !== p.total_cent || pe.n !== p.n)
  if (q.n === 0 && !pe && !q.devuelta && !q.puedo_pedir && !aviso) return null
  const pedible = q.puedo_pedir && !!p && p.n > 0 && p.problemas.length === 0
  return (
    <div className="g5-peticion" data-prueba="cobro-quien-prepara">
      {q.n > 0 && (
        <details className="g5-apoyo">
          <summary>{cambiosTexto(q.n)} desde la última aprobación{q.mios > 0 ? ` (${q.mios === q.n ? 'todos tuyos' : `${q.mios} tuyo${q.mios === 1 ? '' : 's'}`})` : ''}</summary>
          <ul aria-label="Quién ha cambiado qué">
            {q.cambios.map((c, i) => <li key={i}>{cuando(c.cuando)} · {c.mio ? 'Tú' : c.quien ?? 'Una persona'} · {c.cliente ?? 'todos los clientes'} · {c.que}</li>)}
            {q.n > q.cambios.length && <li>…y {q.n - q.cambios.length} más, anteriores.</li>}
          </ul>
        </details>
      )}
      {q.devuelta && !pe && <p className="g5-frase" data-tono="mal" role="status">{q.devuelta.por ?? 'Quien aprueba'} lo devolvió el {cuando(q.devuelta.cuando)}: «{q.devuelta.motivo}»</p>}
      {pe && (
        <div className="g5-frase" data-tono="aviso" role="status">
          <p>{pe.mia ? 'Has pedido' : `${pe.por ?? 'Una persona'} pide`} que se apruebe: {euros(pe.total_cent)}, {pe.n} cliente{pe.n === 1 ? '' : 's'}, el {cuando(pe.cuando)}.{pe.nota ? ` «${pe.nota}»` : ''}</p>
          {yaNoEs && <p>Después ha cambiado: ahora son {euros(p.total_cent)}, {p.n} cliente{p.n === 1 ? '' : 's'}.</p>}
        </div>
      )}
      {aviso && <p className="g5-frase" data-tono={aviso.tono} role="status">{aviso.texto}</p>}
      <div className="g4-cabecera-acciones">
        {pedible && (!pe || (yaNoEs && pe.mia)) && abierto !== 'pedir' && <button type="button" className="g4-boton" disabled={ocupado} onClick={() => abrir('pedir')}>{pe || q.devuelta ? 'Volver a pedir la aprobación' : 'Pedir la aprobación'}</button>}
        {pe && vista.soy_aprobador && !pe.mia && abierto !== 'devolver' && <button type="button" className="g4-boton" disabled={ocupado} onClick={() => abrir('devolver')}>Devolver sin aprobar</button>}
        {pe?.mia && <button type="button" className="g4-boton" disabled={ocupado} onClick={() => void hacer(() => alContestar(pe.id, 'retirar', ''))}>Retirar la petición</button>}
      </div>
      {abierto && (
        <form className="g5-peticion-form" aria-label={abierto === 'pedir' ? 'Pedir la aprobación' : 'Devolver sin aprobar'}
          onSubmit={(e) => { e.preventDefault(); void hacer(() => (abierto === 'pedir' ? alPedir(p!.n, p!.total_cent, texto) : alContestar(pe!.id, 'devolver', texto))) }}>
          <label className="g4-campo g4-campo-azul">{abierto === 'pedir' ? `Nota para quien aprueba ${mesTexto} (si hace falta)` : 'Qué hay que corregir'}
            <input value={texto} maxLength={500} required={abierto === 'devolver'} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <div className="g4-cabecera-acciones">
            <button type="submit" className="g4-boton" data-tipo="primario" disabled={ocupado || (abierto === 'devolver' && !texto.trim())}>{ocupado ? 'Enviando…' : abierto === 'pedir' ? `Pedir que se aprueben ${euros(p!.total_cent)}` : 'Devolver'}</button>
            <button type="button" className="g4-boton" disabled={ocupado} onClick={() => setAbierto(null)}>Cancelar</button>
          </div>
        </form>
      )}
    </div>
  )
}
