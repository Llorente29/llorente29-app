// src/modules/conta/gestoria/g05/VolverAPasar.tsx
//
// C6 (17/12) · En el cuadre de «Revisar el cobro», volver a pasar el cargo devuelto de una nota de cargo, OTRO día
// (Julio, 16/12: el reintento del devuelto, otro día; nunca dos cargos el mismo día). Se abre en la fila, dice lo que
// sale (nota, cliente, importe, motivo), deja elegir el día entre los hábiles libres (reintento.ts, la misma regla que el
// servidor) y confirma o falla en pantalla con la frase del servidor (regla 8). Si no se puede, dice por qué.

import { useEffect, useState } from 'react'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { diasElegibles } from '../../../../../supabase/functions/_shared/cobro/reintento'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { OpcionesDevuelto } from './datos'

const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const largo = (d: string) => `${SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

export function VolverAPasar({ recibo, leer, alPasar, alCerrar }: {
  recibo: string
  leer: (recibo: string) => Promise<OpcionesDevuelto>
  alPasar: (dia: string, confirmar: { nota: string; dia: string; cent: number }) => Promise<string>
  alCerrar: () => void
}) {
  const [o, setO] = useState<OpcionesDevuelto | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dia, setDia] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [frase, setFrase] = useState<{ texto: string; mal: boolean } | null>(null)
  useEffect(() => {
    let vivo = true
    leer(recibo).then((x) => { if (!vivo) return; setO(x); setDia(diasElegibles(hoyEnMadrid(), x)[0] ?? '') }, (e: unknown) => vivo && setError(e instanceof Error ? e.message : String(e)))
    return () => { vivo = false }
  }, [recibo, leer])

  if (error) return <div className="g5-reintento" role="alert" data-prueba="reintento"><p className="g5-frase" data-tono="mal">No se ha podido leer el cargo devuelto: {error}</p><button type="button" className="g4-boton" onClick={alCerrar}>Cerrar</button></div>
  if (!o) return <div className="g5-reintento" data-prueba="reintento"><p className="g5-apoyo">Leyendo el cargo devuelto…</p></div>
  const dias = diasElegibles(hoyEnMadrid(), o)
  const nota = o.nota ?? 'la nota'
  const pasar = async () => {
    if (!o.nota || !dia) return
    setOcupado(true)
    setFrase(null)
    try {
      setFrase({ texto: await alPasar(dia, { nota: o.nota, dia, cent: o.importeCent }), mal: false })
    } catch (e) {
      setFrase({ texto: e instanceof Error ? e.message : String(e), mal: true })
    } finally {
      setOcupado(false)
    }
  }
  const hecho = !!frase && !frase.mal
  return (
    <div className="g5-reintento" data-prueba="reintento" role="group" aria-label={`Volver a pasar el cargo de ${nota}`}>
      <p className="g5-apoyo">
        <strong>{nota}</strong> · {o.cliente} · {euros(o.importeCent)}
        {o.cargadoEl ? ` · cargo del ${o.cargadoEl.slice(8, 10)}/${o.cargadoEl.slice(5, 7)} devuelto` : ''}{o.motivo ? `: ${o.motivo}` : ''}.
        {o.vecesPasado > 0 ? ` Ya se ha vuelto a pasar ${o.vecesPasado === 1 ? 'una vez' : `${o.vecesPasado} veces`}.` : ''}
      </p>
      {!o.puede
        ? <p className="g5-frase" data-tono="aviso" data-prueba="reintento-no">{o.porque}</p>
        : !hecho && (
          <>
            <label className="g5-apoyo">
              Volver a pasarlo el{' '}
              <select value={dia} onChange={(e) => setDia(e.target.value)} disabled={ocupado} data-prueba="reintento-dia">
                {dias.map((d) => <option key={d} value={d}>{largo(d)}</option>)}
              </select>
            </label>
            <p className="g5-apoyo">
              Solo los días hábiles de los bancos, nunca el del cargo devuelto ni uno con otro cargo de este cliente. El recobro sigue como siempre
              {o.entorno === 'real' ? '. Es un cargo REAL en su cuenta.' : ' (conexión de pruebas: no se cobra nada de verdad).'}
            </p>
            <div className="g5-acciones">
              <button type="button" className="g4-boton" data-tipo="primario" disabled={ocupado || !dia} onClick={pasar} data-prueba="reintento-si">
                {ocupado ? 'Pasándolo…' : `Volver a pasar ${nota} el ${dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : '…'} (${euros(o.importeCent)})`}
              </button>
              <button type="button" className="g4-boton" disabled={ocupado} onClick={alCerrar}>Cancelar</button>
            </div>
          </>
        )}
      {frase && <p role={frase.mal ? 'alert' : 'status'} className="g5-frase" data-tono={frase.mal ? 'mal' : 'bien'} data-prueba="reintento-frase">{frase.texto}</p>}
      {(hecho || !o.puede) && <button type="button" className="g4-boton" onClick={alCerrar}>Cerrar</button>}
    </div>
  )
}
