// src/modules/conta/cinta360/SegunCinta.tsx
//
// Paso 2 de Sumied · El contenido que cambia con la cinta: con ella (la cuenta en el ordenador, o la persona con el menú
// nuevo), la pantalla hecha para la cinta; si no, o mientras no se sabe, la de hoy. El marco lo elige MarcoSegun con la
// misma regla (usePiel). Solo lo usan el Inicio, su Resumen y el Color (module.tsx): el resto de pantallas es la misma.

import type { ReactNode } from 'react'
import { useFeatureGate } from '@/platform/feature-gate/useFeatureGate'
import { usePiel } from './interruptor'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'

/**
 * AUD1 (23/12) · Mientras los interruptores de la cuenta no se han leído, «lo de hoy» puede no ser lo suyo: una redirección
 * ahí se lleva a la persona a otra pantalla al abrir o recargar la dirección. Lo que redirige espera a saberlo.
 */
export function CuandoSeSepaLaPiel({ children }: { children: ReactNode }) {
  const { ready } = useFeatureGate()
  return ready ? <>{children}</> : <p className="s-apoyo" role="status" aria-busy="true">Cargando…</p>
}

export function SegunCinta({ hoy, cinta }: { hoy: ReactNode; cinta: ReactNode }) {
  const piel = usePiel()
  // Con el menú nuevo, también en el móvil: estas pantallas se adaptan solas.
  if (useMenuNuevo()) return <>{cinta}</>
  return <>{piel === 'cinta' ? cinta : hoy}</>
}
