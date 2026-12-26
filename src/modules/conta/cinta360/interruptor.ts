// src/modules/conta/cinta360/interruptor.ts
//
// El aspecto de las pantallas: el nuevo («cinta», por la prueba de la que salió) lo lleva quien tiene el menú nuevo
// (menu/preferencias.ts), y solo en el ordenador y la tableta; en el móvil, las pantallas de móvil.
//
// 26/12 (Julio: «para no ir dejando cadáveres por el camino») · Se han borrado la barra clara y el marco de la cinta, los dos
// menús que se probaron antes de este, y con ellos sus interruptores de cuenta (`sumied_barra`, `sumied_cinta`): ya no los
// lee nadie. Quien elige «Volver al menú de antes» ve el marco de siempre de su cuenta (nucleo/MarcoSegun.tsx).

import { useIsMobile } from '@/shell/useIsMobile'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'

/** La piel de esta pantalla, según la persona (el menú nuevo) y el ordenador. */
export function usePiel(): 'cinta' | 'hoy' {
  const movil = useIsMobile()
  return useMenuNuevo() && !movil ? 'cinta' : 'hoy'
}

/** 21/12 · Con la cinta (y fuera de una pestaña del núcleo), las XSegun enseñan la pantalla del núcleo dentro de
 *  NucleoEnCinta, no la de antes: la pantalla no cambia, solo el marco. */
export function useNucleoEnCinta(): boolean {
  return usePiel() === 'cinta'
}
