// src/modules/conta/crm/piel/forma.ts
//
// CRM11 · «Tu forma de verlo» (identidad «Definitiva ronda 2», aprobada por Julio el 12/12): cómodo o compacto, claro u
// oscuro. Es de cada persona y de cada ordenador (localStorage), como en Linear o Attio: no cambia nada a nadie más.
//
// La parte pura (qué vale lo guardado) se prueba sin navegador (tests/unit/modules/conta/crm/forma.test.ts).
import { useCallback, useSyncExternalStore } from 'react'

export type Densidad = 'comodo' | 'compacto'
export type Tema = 'claro' | 'oscuro'
export interface Forma { densidad: Densidad; tema: Tema }

export const FORMA_DE_FABRICA: Forma = { densidad: 'comodo', tema: 'claro' }
export const CLAVE_FORMA = 'sumied.crm.forma'

/** Lo guardado, si vale; si no (vacío, roto o de otra versión), lo de fábrica, campo a campo. */
export function formaGuardada(texto: string | null): Forma {
  if (!texto) return FORMA_DE_FABRICA
  try {
    const v = JSON.parse(texto) as Partial<Record<keyof Forma, unknown>>
    return {
      densidad: v.densidad === 'compacto' ? 'compacto' : 'comodo',
      tema: v.tema === 'oscuro' ? 'oscuro' : 'claro',
    }
  } catch { return FORMA_DE_FABRICA }
}

const almacen = (): Storage | null => { try { return window.localStorage } catch { return null } }
let actual: Forma = typeof window === 'undefined' ? FORMA_DE_FABRICA : formaGuardada((() => { try { return almacen()?.getItem(CLAVE_FORMA) ?? null } catch { return null } })())
const oyentes = new Set<() => void>()

function suscribir(f: () => void) { oyentes.add(f); return () => { oyentes.delete(f) } }

/** La forma de verlo de esta persona en este ordenador, y cómo cambiarla. */
export function useForma(): [Forma, (cambio: Partial<Forma>) => void] {
  const forma = useSyncExternalStore(suscribir, () => actual, () => FORMA_DE_FABRICA)
  const cambiar = useCallback((cambio: Partial<Forma>) => {
    actual = { ...actual, ...cambio }
    try { almacen()?.setItem(CLAVE_FORMA, JSON.stringify(actual)) } catch { /* sin almacén: vale hasta recargar */ }
    oyentes.forEach((f) => f())
  }, [])
  return [forma, cambiar]
}
