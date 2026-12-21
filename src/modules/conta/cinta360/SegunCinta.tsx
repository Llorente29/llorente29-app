// src/modules/conta/cinta360/SegunCinta.tsx
//
// Paso 2 de Sumied · El contenido que cambia con la cinta: con `sumied_cinta` encendido en la cuenta y en el ordenador,
// la pantalla hecha para la cinta; si no (o mientras no se sabe, o con `?piel=siempre`), la de hoy. El marco lo elige
// MarcoSegun con la misma regla (usePiel). Solo lo usa el Inicio (module.tsx): el resto de pantallas es la misma.
//
// Para comparar (Julio, 20/12: «¿podré ver los dos modelos?»): `?piel=siempre` enseña la pantalla de siempre con un
// botón flotante para volver a la cinta (MarcoSegun); la cinta tiene «Ver esta pantalla como siempre».

import type { ReactNode } from 'react'
import { usePiel } from './interruptor'
import { usePielBarra } from '@/modules/conta/barra/interruptor'

// Paso 2 de Sumied (20/12) · Con la barra clara (`sumied_barra`) por delante, la pantalla de siempre: la de la cinta
// solo se ve dentro de la cinta.
// Y si se le da `barra`, con la barra encendida se ve esa (Hoy del despacho, hoy/HoyDespacho.tsx); `?piel=siempre`, la de siempre.
export function SegunCinta({ hoy, cinta, barra: conLaBarra }: { hoy: ReactNode; cinta: ReactNode; barra?: ReactNode }) {
  const piel = usePiel()
  const barra = usePielBarra()
  if (barra === 'barra' && conLaBarra !== undefined) return <>{conLaBarra}</>
  return <>{piel === 'cinta' && barra !== 'barra' ? cinta : hoy}</>
}
