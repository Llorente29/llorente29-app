// src/modules/conta/piel/EnPielNueva.tsx
//
// D2 · Una pantalla de hoy o la suya con la piel nueva: la nueva SOLO dentro de una pestaña del núcleo y con el aspecto
// nuevo de esta persona (useEnPielNueva). En cualquier otro caso, la de hoy, tal cual: sin el interruptor nada cambia.
// 21/12 (Julio, «todas las pantallas al diseño nuevo») · En la cinta, siempre la nueva: es el diseño de esa plantilla.
// La usan las pantallas de la fase 2 que se pasan enteras a las piezas .pl-* (la lista de expedidas, la primera).

import type { ReactNode } from 'react'
import { useVaEnLaCinta } from '@/modules/conta/cinta360/useVaEnLaCinta'
import { useEnPielNueva } from './usePielNueva'

export function EnPielNueva({ hoy, nueva }: { hoy: ReactNode; nueva: ReactNode }) {
  const enCinta = useVaEnLaCinta() === 'cinta'
  const enPiel = useEnPielNueva()
  return <>{enCinta || enPiel ? nueva : hoy}</>
}
