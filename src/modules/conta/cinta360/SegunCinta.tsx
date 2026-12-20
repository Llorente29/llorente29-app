// src/modules/conta/cinta360/SegunCinta.tsx
//
// Paso 2 de Sumied · El que elige: con `sumied_cinta` encendido en la cuenta y en el ordenador, la pantalla con la piel de
// la cinta; si no (o mientras no se sabe), la de hoy, tal cual. Solo lo usa el Inicio por ahora (module.tsx).

import type { ReactNode } from 'react'
import { useIsMobile } from '@/shell/useIsMobile'
import { conCinta, useCintaEncendida } from './interruptor'

export function SegunCinta({ hoy, cinta }: { hoy: ReactNode; cinta: ReactNode }) {
  const encendido = useCintaEncendida()
  const movil = useIsMobile()
  return <>{conCinta({ encendido, movil }) ? cinta : hoy}</>
}
