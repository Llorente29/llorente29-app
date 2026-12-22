// src/modules/conta/barra/plantilla.ts
//
// Sumied (Julio, 21/12) · Las dos plantillas, vivas a la vez. Julio quiere comercializar con la cinta verde (la de la
// maqueta «Sumied, diseño puntero»: franja de módulos y cinta de iconos por grupo), que es la que más se parece a lo que
// ya usan los despachos, sin perder la barra clara («El despacho que se hace solo»), por si más adelante se migra.
//
// Cada una sigue detrás de su interruptor por cuenta (`sumied_cinta`, `sumied_barra`). Si una cuenta tiene las DOS, cada
// persona elige cuál ve desde el menú de su nombre, y se recuerda en este navegador. Sin elegir, la barra (lo de antes del
// 21/12: si había las dos, ganaba la barra), así que a nadie le cambia la pantalla sin pedirlo.

import { useCallback, useSyncExternalStore } from 'react'

export type Plantilla = 'barra' | 'cinta'

export const CLAVE_PLANTILLA = 'sumied:plantilla'
const EVENTO = 'sumied:plantilla'

/** Lo guardado, si se entiende; si no, null (manda la de fábrica). */
export function plantillaGuardada(valor: string | null): Plantilla | null {
  return valor === 'cinta' || valor === 'barra' ? valor : null
}

/** ¿Gana la barra? Solo si la cuenta la tiene y la persona no ha elegido la cinta teniendo también la cinta. */
export function ganaLaBarra({ barra, cinta, elegida }: { barra: boolean; cinta: boolean; elegida: Plantilla | null }): boolean {
  if (!barra) return false
  return !(cinta && elegida === 'cinta')
}

function leer(): Plantilla | null {
  try { return plantillaGuardada(window.localStorage.getItem(CLAVE_PLANTILLA)) } catch { return null }
}

function suscribir(aviso: () => void): () => void {
  window.addEventListener(EVENTO, aviso)
  window.addEventListener('storage', aviso)
  return () => { window.removeEventListener(EVENTO, aviso); window.removeEventListener('storage', aviso) }
}

/** La plantilla elegida en este navegador y cómo cambiarla (el cambio se ve al momento, sin recargar). */
export function usePlantillaElegida(): [Plantilla | null, (p: Plantilla) => void] {
  const elegida = useSyncExternalStore(suscribir, leer, () => null)
  const elegir = useCallback((p: Plantilla) => {
    try { window.localStorage.setItem(CLAVE_PLANTILLA, p) } catch { /* sin almacenamiento no se puede recordar */ }
    window.dispatchEvent(new Event(EVENTO))
  }, [])
  return [elegida, elegir]
}
