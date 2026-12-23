// src/modules/conta/crm/tareas/useTostada.ts
//
// TAR3 · Lo que se está diciendo en pantalla y cuánto dura (lo pinta Tostada.tsx). Lo comparten Tareas y Embudos.
import { useCallback, useEffect, useState } from 'react'

export interface Aviso { ok: boolean; texto: string; deshacer?: () => void }

/** Lo que se está diciendo: 4 segundos, 8 si se puede deshacer y 12 si ha fallado. */
export function useTostada() {
  const [tostada, setTostada] = useState<Aviso | null>(null)
  const decir = useCallback((ok: boolean, texto: string, deshacer?: () => void) => setTostada({ ok, texto, deshacer }), [])
  const callar = useCallback(() => setTostada(null), [])
  useEffect(() => {
    if (!tostada) return
    const t = window.setTimeout(() => setTostada(null), tostada.ok ? (tostada.deshacer ? 8000 : 4000) : 12000)
    return () => window.clearTimeout(t)
  }, [tostada])
  return { tostada, decir, callar }
}
