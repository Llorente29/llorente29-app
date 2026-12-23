// src/modules/conta/crm/tareas/useTostada.ts
//
// TAR3 · Lo que se está diciendo en pantalla y cuánto dura (lo pinta Tostada.tsx). Lo comparten Tareas y Embudos.
// Si dos acciones seguidas acaban casi a la vez, la frase de la segunda espera su turno: ninguna tapa a otra antes de que
// se pueda leer (regla 8; se vio en la e2e de constituciones: pasar de paso borraba «Tarea creada»).
import { useCallback, useEffect, useRef, useState } from 'react'

export interface Aviso { ok: boolean; texto: string; deshacer?: () => void }

/** Lo que se ve como poco cada frase cuando hay otra esperando. */
const MINIMO = 1500

/** Lo que se está diciendo: 4 segundos, 8 si se puede deshacer y 12 si ha fallado; si hay otra esperando, lo justo para leerla. */
export function useTostada() {
  const [cola, setCola] = useState<readonly Aviso[]>([])
  const puesta = useRef<{ aviso: Aviso; desde: number } | null>(null)
  const decir = useCallback((ok: boolean, texto: string, deshacer?: () => void) => setCola((c) => [...c, { ok, texto, deshacer }]), [])
  const callar = useCallback(() => setCola((c) => c.slice(1)), [])
  useEffect(() => {
    const aviso = cola[0]
    if (!aviso) { puesta.current = null; return }
    if (puesta.current?.aviso !== aviso) puesta.current = { aviso, desde: Date.now() }
    const lleva = Date.now() - puesta.current.desde
    const dura = cola.length > 1 ? MINIMO : aviso.ok ? (aviso.deshacer ? 8000 : 4000) : 12000
    const t = window.setTimeout(() => setCola((c) => (c[0] === aviso ? c.slice(1) : c)), Math.max(0, dura - lleva))
    return () => window.clearTimeout(t)
  }, [cola])
  return { tostada: cola[0] ?? null, decir, callar }
}
