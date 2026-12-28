// src/modules/conta/cinta360/interruptor.ts
//
// El aspecto de las pantallas: el nuevo («cinta», por la prueba de la que salió) en el ordenador y la tableta; en el móvil,
// las pantallas de móvil. Hasta el 28/12 dependía además del menú que llevara la persona: ya solo hay uno.

import { useIsMobile } from '@/shell/useIsMobile'

/** La piel de esta pantalla: la nueva, salvo en el móvil. */
export function usePiel(): 'cinta' | 'hoy' {
  return useIsMobile() ? 'hoy' : 'cinta'
}

/** Las XSegun enseñan la pantalla del núcleo dentro de NucleoEnCinta, salvo en el móvil. */
export function useNucleoEnCinta(): boolean {
  return usePiel() === 'cinta'
}
