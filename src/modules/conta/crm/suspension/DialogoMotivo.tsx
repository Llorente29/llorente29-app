// src/modules/conta/crm/suspension/DialogoMotivo.tsx
//
// SUS2 · El aviso que pide el motivo antes de seguir con un cliente suspendido. Se abre solo, encima de cualquier pantalla
// (no necesita estar montado en ella): lo abre pedirMotivo() de pedirMotivo.ts.
import { useEffect, useId, useRef, useState } from 'react'
import { Ban } from 'lucide-react'
import { errorMotivo, textoAviso, type QuePide, type SuspensionAPreguntar } from '@/modules/conta/crm/suspension/motivo'
import './suspension.css'

const TITULO: Record<QuePide, string> = {
  tarea: 'Tarea nueva con un cliente suspendido', etapa: 'Cambio de etapa con un cliente suspendido',
  presentar: 'Presentar con un cliente suspendido', renta: 'Renta de un cliente suspendido',
}

export function DialogoMotivo({ que, lista, detalle, alSeguir, alVolver }: {
  que: QuePide; lista: readonly SuspensionAPreguntar[]; detalle?: string | null
  alSeguir: (motivo: string) => void; alVolver: () => void
}) {
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const id = useId()
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { area.current?.focus() }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') alVolver() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [alVolver])
  const seguir = () => {
    const e = errorMotivo(motivo)
    if (e) { setError(e); area.current?.focus(); return }
    alSeguir(motivo.trim())
  }
  return (
    <div className="sus-velo" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) alVolver() }}>
      <div className="sus-dialogo" role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} data-prueba="pedir-motivo">
        <h2 id={`${id}-t`} className="sus-dialogo-titulo"><Ban size={18} aria-hidden />{TITULO[que]}</h2>
        <p id={`${id}-d`}>{textoAviso(que, lista)}</p>
        {detalle && <p className="sus-dialogo-detalle">{detalle}</p>}
        <label htmlFor={id}>Motivo</label>
        <textarea id={id} ref={area} rows={3} maxLength={500} value={motivo} onChange={(e) => { setMotivo(e.target.value); setError(null) }}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) seguir() }}
          placeholder="Ej.: vence hoy y hay recargo si no se presenta" aria-invalid={!!error} />
        {error && <p className="sus-falla" role="alert">{error}</p>}
        <div className="sus-botones sus-dialogo-botones">
          <button type="button" className="sus-boton" onClick={alVolver}>Volver</button>
          <button type="button" className="sus-boton sus-principal" onClick={seguir}>Seguir y apuntar el motivo</button>
        </div>
      </div>
    </div>
  )
}
