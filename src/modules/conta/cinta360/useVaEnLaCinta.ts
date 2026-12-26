// src/modules/conta/cinta360/useVaEnLaCinta.ts
//
// ¿Esta pantalla, que trae su propio marco (el CRM, el alta), se abre dentro de la cinta? La misma regla que MarcoSegun:
// dentro de una pestaña de trabajo del núcleo ya hay marco.

import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'
import { usePiel } from './interruptor'

export function useVaEnLaCinta(): 'cinta' | 'hoy' {
  const enPestana = usePestana() !== null
  const piel = usePiel()
  return enPestana ? 'hoy' : piel
}
