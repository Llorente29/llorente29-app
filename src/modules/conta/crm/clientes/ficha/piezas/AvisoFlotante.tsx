// FD1 · Aviso flotante: abajo al centro, uno a la vez, con «Deshacer» cuando lo que se ha hecho se puede deshacer.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { duracionAviso, siguienteAviso, type AvisoVivo } from '@/modules/conta/crm/clientes/ficha/piezas/avisos'
import { ContextoAvisos, type Avisar } from '@/modules/conta/crm/clientes/ficha/piezas/contextoAvisos'
import '@/modules/conta/crm/clientes/ficha/piezas/piezas.css'


export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<AvisoVivo | null>(null)
  const contador = useRef(0)
  const avisar = useCallback<Avisar>((texto, o) => {
    contador.current += 1
    setAviso((antes) => siguienteAviso(antes, { id: contador.current, texto, mal: !!o?.mal, deshacer: o?.deshacer }))
  }, [])
  useEffect(() => {
    if (!aviso) return
    const t = window.setTimeout(() => setAviso((a) => (a?.id === aviso.id ? null : a)), duracionAviso(aviso))
    return () => window.clearTimeout(t)
  }, [aviso])
  const deshacer = async () => {
    const a = aviso
    if (!a?.deshacer) return
    setAviso(null)
    try { const t = await a.deshacer(); if (t) avisar(t) } catch (e) { avisar(`No se ha podido deshacer: ${(e as Error).message}`, { mal: true }) }
  }
  const valor = useMemo(() => avisar, [avisar])
  return (
    <ContextoAvisos.Provider value={valor}>
      {children}
      <div className="fc-flot-sitio" role="status" aria-live="polite">
        {aviso && (
          <div key={aviso.id} className={`fc-flot${aviso.mal ? ' fc-flot-mal' : ''}`}>
            <span>{aviso.texto}</span>
            {aviso.deshacer && <button type="button" className="fc-flot-deshacer" onClick={() => void deshacer()}>Deshacer</button>}
          </div>
        )}
      </div>
    </ContextoAvisos.Provider>
  )
}
