// src/modules/conta/facturacion/recibos/PerdonarRecargo.tsx
//
// REC2 · Perdonar el recargo por devolución (o volver a cobrarlo). Una persona del despacho quita el recargo de UNA cuota devuelta o de
// TODAS las del cliente, y deja el motivo; la base anota quién y cuándo. Al guardar dice, con contenido, qué ha quedado (regla 8).
import { useState } from 'react'
import { AlertTriangle, CircleCheck, Info } from 'lucide-react'
import { euros } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { perdonarRecargo, restaurarRecargo } from './datos'
import type { FilaRecibo } from './modelo'

const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`

export type ModoPerdon = 'perdonar' | 'restaurar'

export default function PerdonarRecargo({ empresa, f, modo, gcId: objetivo, recargoCent, cerrar }: {
  empresa: string; f: FilaRecibo; modo: ModoPerdon; /** Al volver a cobrar: la cuota (null = el perdón de todo el cliente). */ gcId: string | null; recargoCent: number; cerrar: (frase: string | null) => void
}) {
  // Las cuotas devueltas que aún debe y llevan recargo (para perdonar) o ya perdonado (para volver a cobrar).
  const sinPerdonar = f.cuotasDebe.filter((c) => c.devuelta && !c.sinRecargo)
  const perdonadas = f.recargoPerdonado.filter((p) => p.devuelta && (objetivo === null ? p.alcance === 'cliente' : p.gcId === objetivo))
  const [alcance, setAlcance] = useState<'cuota' | 'cliente'>(sinPerdonar.length > 1 ? 'cliente' : 'cuota')
  const [gcId, setGcId] = useState<string>(sinPerdonar[0]?.gcId ?? '')
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const quitar = modo === 'restaurar'
  const elDelCliente = objetivo === null ? perdonadas[0] : undefined
  const motivoOk = motivo.trim().length >= 3
  const n = alcance === 'cliente' ? sinPerdonar.length : 1

  const guardar = async () => {
    if (guardando || !f.partyId || (!quitar && (!motivoOk || (alcance === 'cuota' && !gcId)))) return
    setGuardando(true)
    setFallo(null)
    try {
      const frase = quitar
        ? await restaurarRecargo(empresa, f.partyId, objetivo)
        : await perdonarRecargo(empresa, f.partyId, alcance === 'cliente' ? null : gcId, motivo.trim())
      cerrar(frase)
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e))
      setGuardando(false)
    }
  }

  return (
    <>
      <div className="velo" onClick={() => !guardando && cerrar(null)} />
      <div className="dlg dlg-op" role="dialog" aria-modal="true" aria-label={quitar ? 'Volver a cobrar el recargo' : 'Perdonar el recargo por devolución'}>
        <header>
          <h2>{quitar ? 'Volver a cobrar el recargo' : 'Perdonar el recargo por devolución'} · {f.nombre}</h2>
          <span className="nchip">{quitar ? 'Perdonado' : `Recargo ${euros(recargoCent)} por cuota`}</span>
        </header>
        <div className="dlg-c">
          {quitar ? (
            <>
              <ul className="hara">
                {(elDelCliente ? [elDelCliente] : perdonadas).map((p) => (
                  <li key={p.gcId}><CircleCheck aria-hidden="true" /><span>
                    {p.alcance === 'cliente' ? 'Perdonado a todo el cliente' : `Perdonado en la cuota del ${ddmm(p.fecha)}`}
                    {p.por ? ` por ${p.por}` : ''}{p.el ? ` el ${ddmm(p.el)}` : ''}{p.motivo ? `: «${p.motivo}»` : ''}.
                  </span></li>
                ))}
              </ul>
              <p className="otro">{elDelCliente ? 'Se quita el perdón de todo el cliente.' : 'Se quita el perdón de esta cuota.'} El recargo vuelve a pedirse en avisos, enlaces, cartas y cuadre.</p>
            </>
          ) : (
            <>
              <div className="dg">
                <label className="campo ancho">
                  <span>Qué se perdona</span>
                  <select value={alcance} onChange={(e) => setAlcance(e.target.value as 'cuota' | 'cliente')} disabled={guardando}>
                    <option value="cuota">Solo una cuota devuelta de este recibo</option>
                    <option value="cliente">Todas las cuotas devueltas del cliente (también las que lleguen)</option>
                  </select>
                </label>
                {alcance === 'cuota' && (
                  <label className="campo ancho">
                    <span>Cuota</span>
                    <select value={gcId} onChange={(e) => setGcId(e.target.value)} disabled={guardando}>
                      {sinPerdonar.map((c) => <option key={c.gcId} value={c.gcId}>Cargo del {ddmm(c.fecha)} · {euros(c.cent)}</option>)}
                    </select>
                  </label>
                )}
                <label className="campo ancho">
                  <span>Motivo (queda anotado con tu nombre)</span>
                  <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={3} disabled={guardando} autoFocus
                    placeholder="Por qué se perdona: error del banco, cliente al día, acuerdo con el despacho…" />
                </label>
              </div>
              <h3>Al guardar, Sumied</h3>
              <ul className="hara">
                <li><CircleCheck aria-hidden="true" /><span>Quita {euros(recargoCent * n)} de recargo ({n} {n === 1 ? 'cuota' : 'cuotas'} × {euros(recargoCent)}) de este recibo{alcance === 'cliente' ? ', y el de las cuotas devueltas del cliente en otros recibos o que lleguen' : ''}.</span></li>
                <li><CircleCheck aria-hidden="true" /><span>Lo deja de pedir en el aviso, el enlace de pago, la carta y el cuadre del banco.</span></li>
                <li><CircleCheck aria-hidden="true" /><span>Anota quién lo perdona, cuándo y el motivo.</span></li>
              </ul>
            </>
          )}
          {fallo && <p className="fallo" role="alert"><AlertTriangle aria-hidden="true" />No se ha guardado: {fallo}</p>}
        </div>
        <footer>
          <span className="izq"><Info aria-hidden="true" />No se manda nada al cliente.</span>
          <button type="button" className="btn" onClick={() => cerrar(null)} disabled={guardando}>Cancelar</button>
          <button type="button" className="prim" onClick={guardar} disabled={guardando || (!quitar && (!motivoOk || (alcance === 'cuota' && !gcId)))}>
            {guardando ? 'Guardando…' : quitar ? 'Volver a cobrarlo' : 'Perdonar el recargo'}
          </button>
        </footer>
      </div>
    </>
  )
}
