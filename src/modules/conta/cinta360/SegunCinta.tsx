// src/modules/conta/cinta360/SegunCinta.tsx
//
// Paso 2 de Sumied · El contenido que cambia con la cinta: con `sumied_cinta` encendido en la cuenta y en el ordenador,
// la pantalla hecha para la cinta; si no (o mientras no se sabe, o con `?piel=siempre`), la de hoy. El marco lo elige
// MarcoSegun con la misma regla (usePiel). Solo lo usa el Inicio (module.tsx): el resto de pantallas es la misma.
//
// Para comparar (Julio, 20/12: «¿podré ver los dos modelos?»): `?piel=siempre` enseña la pantalla de siempre con un
// botón flotante para volver a la cinta (MarcoSegun); la cinta tiene «Ver esta pantalla como siempre».

import type { ReactNode } from 'react'
import { useFeatureGate } from '@/platform/feature-gate/useFeatureGate'
import { usePiel } from './interruptor'
import { usePielBarra } from '@/modules/conta/barra/interruptor'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'

// Paso 2 de Sumied (20/12) · Con la barra clara (`sumied_barra`) por delante, la pantalla de siempre: la de la cinta
// solo se ve dentro de la cinta.
// Y si se le da `barra`, con la barra encendida se ve esa (Hoy del despacho, hoy/HoyDespacho.tsx); `?piel=siempre`, la de siempre.
/**
 * AUD1 (23/12) · Mientras los interruptores de la cuenta no se han leído, «lo de hoy» puede no ser lo suyo: una redirección
 * ahí se lleva a la persona a otra pantalla al abrir o recargar la dirección. Lo que redirige espera a saberlo.
 */
export function CuandoSeSepaLaPiel({ children }: { children: ReactNode }) {
  const { ready } = useFeatureGate()
  return ready ? <>{children}</> : <p className="s-apoyo" role="status" aria-busy="true">Cargando…</p>
}

export function SegunCinta({ hoy, cinta, barra: conLaBarra }: { hoy: ReactNode; cinta: ReactNode; barra?: ReactNode }) {
  const piel = usePiel()
  const barra = usePielBarra()
  // Con el menú nuevo, también en el móvil: estas pantallas se adaptan solas.
  if (useMenuNuevo()) return <>{cinta}</>
  if (barra === 'barra' && conLaBarra !== undefined) return <>{conLaBarra}</>
  return <>{piel === 'cinta' && barra !== 'barra' ? cinta : hoy}</>
}
