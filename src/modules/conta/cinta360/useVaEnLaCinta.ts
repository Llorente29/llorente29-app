// src/modules/conta/cinta360/useVaEnLaCinta.ts
//
// ¿Esta pantalla, que trae su propio marco (el CRM, el alta), se abre dentro del menú? En el ordenador, sí,
// salvo que ya esté dentro de una ventana que lo trae.

import { usePestana } from '@/modules/conta/diseno/plantillas/pestana'
import { usePiel } from './interruptor'

export function useVaEnLaCinta(): 'cinta' | 'hoy' {
  const enPestana = usePestana() !== null
  const piel = usePiel()
  return enPestana ? 'hoy' : piel
}
