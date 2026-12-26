// src/modules/conta/renta/mesa/DarPorPresentada.tsx
//
// REN3 · Dar una renta por presentada: el día, lo que ha salido y el justificante. Sumied no presenta nada: apunta lo ya presentado.
import { useState } from 'react'
import { X } from 'lucide-react'
import type { Presentacion } from './api'
import { aTexto } from '@/modules/conta/renta/tarifas/modelo'
import { hoyEnMadrid, leerCentimos, textoResultado } from './modelo'

type Sale = 'devolver' | 'ingresar' | 'cero'

export default function DarPorPresentada({ nombre, ejercicio, aprobado = null, ocupado, alSeguir, cerrar }: { nombre: string; /** REN16 · El resultado que aprobó el cliente, si lo hizo en su enlace. */ aprobado?: number | null; ejercicio: number; ocupado: boolean; alSeguir: (p: Presentacion) => void; cerrar: () => void }) {
  const hoy = hoyEnMadrid(new Date())
  const [dia, setDia] = useState(hoy)
  const [sale, setSale] = useState<Sale | ''>(aprobado === null ? '' : aprobado < 0 ? 'devolver' : aprobado > 0 ? 'ingresar' : 'cero')
  const [importe, setImporte] = useState(aprobado ? aTexto(Math.abs(aprobado)) : '')
  const [justificante, setJustificante] = useState('')
  const [sinVisto, setSinVisto] = useState('')
  const [error, setError] = useState<string | null>(null)
  const cents = sale === 'cero' ? 0 : leerCentimos(importe), loAprobo = aprobado !== null && sale !== '' && cents !== null && (sale === 'devolver' ? -cents : cents) === aprobado
  const enviar = () => {
    if (!dia || dia > hoy || dia <= `${ejercicio}-12-31`) return setError(`El día tiene que estar entre el 1 de enero de ${ejercicio + 1} y hoy.`)
    if (!sale) return setError('Elige qué ha salido: a devolver, a ingresar o cero.')
    const c = sale === 'cero' ? 0 : leerCentimos(importe)
    if (c === null || (sale !== 'cero' && c === 0)) return setError('Escribe el importe, por ejemplo 312,40.')
    if (!loAprobo && !sinVisto.trim()) return setError(aprobado === null ? 'El cliente no la ha aprobado en su enlace. Escribe por qué se ha presentado así.' : 'No es el resultado que aprobó el cliente. Escribe por qué ha cambiado.')
    setError(null)
    alSeguir({ dia, resultadoCents: sale === 'devolver' ? -c : c, justificante: justificante.trim(), ...(loAprobo ? {} : { sinVisto: sinVisto.trim() }) })
  }
  return (
    <div className="tn-velo" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar() }}>
      <form className="tn" role="dialog" tabIndex={-1} aria-modal="true" aria-label={`Dar por presentada la renta de ${nombre}`} onSubmit={(e) => { e.preventDefault(); if (!ocupado) enviar() }}>
        <header><h2>Renta de {nombre}: presentada</h2><button type="button" className="tar-icono tf-cuadro" aria-label="Cerrar sin cambiarla" onClick={cerrar}><X size={16} /></button></header>
        <p className="tar-gris">Se apunta lo que ya has presentado en Hacienda. Desde aquí no se manda nada.{aprobado === null ? '' : ` El cliente aprobó: ${textoResultado(aprobado)!.toLowerCase()}.`}</p>
        <div className="emb-dos">
          <label className="tn-campo"><span>Qué día</span><input autoFocus className="tar-input" type="date" value={dia} max={hoy} onChange={(e) => setDia(e.target.value)} /></label>
          <label className="tn-campo"><span>Ha salido</span>
            <select className="tar-select" value={sale} onChange={(e) => setSale(e.target.value as Sale)}><option value="" disabled>Elige</option><option value="devolver">A devolver</option><option value="ingresar">A ingresar</option><option value="cero">Cero</option></select>
          </label>
          {sale !== 'cero' && <label className="tn-campo"><span>Importe, en euros</span><input className="tar-input" inputMode="decimal" value={importe} placeholder="312,40" onChange={(e) => setImporte(e.target.value)} /></label>}
          <label className="tn-campo"><span>Número de justificante, si lo tienes</span><input className="tar-input" value={justificante} maxLength={40} autoComplete="off" onChange={(e) => setJustificante(e.target.value)} /></label>
          {!loAprobo && <label className="tn-campo"><span>{aprobado === null ? 'Por qué va sin el visto bueno del cliente' : 'Por qué no es lo que aprobó'}</span><input className="tar-input" value={sinVisto} maxLength={300} placeholder="Por ejemplo, la aprobó por teléfono" onChange={(e) => setSinVisto(e.target.value)} /></label>}
        </div>
        {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
        <footer><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Dar por presentada'}</button></footer>
      </form>
    </div>
  )
}
