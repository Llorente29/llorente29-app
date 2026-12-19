// src/modules/conta/crm/clientes/ficha/BotonesArreglo.tsx
//
// CB3 · Los botones de arreglo de UNA comprobación fallida, los mismos en «Así se le cobra» y en «Revisar el cobro». Cada uno hace lo suyo en la
// base y dice en la propia pantalla lo que hizo (regla 8) o por qué no pudo. «Facturar a esta ficha igualmente» pide su motivo en la fila.
import { useState } from 'react'
import type { Comprobacion, FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'
import { arreglosDe, motivoValido, type Arreglo } from '@/modules/conta/crm/clientes/ficha/modeloArreglos'
import { hacerArreglo } from '@/modules/conta/crm/clientes/ficha/datosArreglos'
import './arreglos.css'

export interface PropsBotonesArreglo {
  ficha: Pick<FichaCobro, 'party_id' | 'pagador' | 'tipo'>
  comprobacion: Pick<Comprobacion, 'ok' | 'accion' | 'clave'>
  empresaId: string | undefined
  mes: string
  /** Se llama cuando el arreglo ya está hecho, con su frase (quien llama vuelve a leer lo que haga falta). */
  alHecho: (frase: string) => void
  /** Otro arreglo de la pantalla está en marcha. */
  ocupadoFuera?: boolean
}

export default function BotonesArreglo({ ficha, comprobacion, empresaId, mes, alHecho, ocupadoFuera }: PropsBotonesArreglo) {
  const [haciendo, setHaciendo] = useState<string | null>(null)
  const [pidiendo, setPidiendo] = useState<Arreglo | null>(null)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const lista = arreglosDe(ficha, comprobacion)
  if (lista.length === 0 || !empresaId) return null
  const ocupado = haciendo !== null || !!ocupadoFuera
  const hacer = async (a: Arreglo) => {
    setHaciendo(a.id); setError(null)
    try {
      const frase = await hacerArreglo(a, empresaId, ficha.party_id, mes, a.pideMotivo ? motivo : undefined)
      setPidiendo(null); setMotivo('')
      alHecho(frase)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setHaciendo(null)
    }
  }
  return (
    <span className="fc-arreglo" data-arreglo={comprobacion.clave}>
      {pidiendo ? (
        <span className="fc-arreglo-motivo">
          <input type="text" className="fc-arreglo-campo" aria-label="Por qué se factura a esta ficha aunque pague otra" placeholder="Por qué (obligatorio)" value={motivo} maxLength={200}
            onChange={(e) => setMotivo(e.target.value)} />
          <button type="button" className="fc-arreglo-boton" data-tipo="primario" disabled={ocupado || !motivoValido(motivo)} onClick={() => hacer(pidiendo)}>
            {haciendo === pidiendo.id ? 'Guardando…' : 'Guardar'}
          </button>
          <button type="button" className="fc-arreglo-enlace" disabled={ocupado} onClick={() => { setPidiendo(null); setMotivo(''); setError(null) }}>Cancelar</button>
        </span>
      ) : lista.map((a, i) => (
        <button key={a.id} type="button" className="fc-arreglo-boton" data-tipo={i === 0 ? 'primario' : undefined} disabled={ocupado}
          onClick={() => (a.pideMotivo ? setPidiendo(a) : hacer(a))}>
          {haciendo === a.id ? 'Haciéndolo…' : a.texto}
        </button>
      ))}
      {error && <span className="fc-arreglo-error" role="alert">{error}</span>}
    </span>
  )
}
