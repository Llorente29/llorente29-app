// src/modules/conta/cinta360/useVaEnLaCinta.ts
//
// ¿Esta pantalla, que trae su propio marco (el CRM, el alta), se abre dentro de la cinta? La misma regla que MarcoSegun: la
// barra clara va por delante; dentro de una pestaña de trabajo del núcleo ya hay marco.

import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'
import { usePielBarra } from '@/modules/conta/barra/interruptor'
import { usePiel } from './interruptor'

export function useVaEnLaCinta(): 'cinta' | 'hoy' | 'comparando' {
  const enPestana = usePestana() !== null
  const piel = usePiel()
  const barra = usePielBarra()
  return enPestana || barra !== 'hoy' ? 'hoy' : piel
}
