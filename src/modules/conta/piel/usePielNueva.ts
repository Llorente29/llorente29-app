// src/modules/conta/piel/usePielNueva.ts
//
// D2 · ¿Va esta pantalla con la piel nueva? Solo dentro de una pestaña del núcleo y con el aspecto nuevo de esta persona
// (el interruptor de la D1). Sin el interruptor, nunca: la pantalla de hoy, tal cual.

import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'
import { useAspectoNuevo } from './useAspecto'

export function useEnPielNueva(): boolean {
  const enPestana = usePestana() !== null
  const nuevo = useAspectoNuevo()
  return enPestana && nuevo
}
