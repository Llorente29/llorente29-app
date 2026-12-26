// src/modules/conta/movil/interruptor.ts
//
// Sumied (21/12) · Hoy y la Bandeja en el móvil. Con el menú nuevo y en el móvil (menos de 768 px, shell/useIsMobile), el
// Inicio es Hoy en su versión de móvil (hoy/HoyMovil.tsx) y la Bandeja se abre con su forma de móvil
// (bandeja/BandejaPage.tsx): revisar, aprobar en bloque y Corregir desde el teléfono. Con el menú de antes, el de siempre.

import { useIsMobile } from '@/shell/useIsMobile'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'

/** ¿Hoy y la Bandeja de móvil? */
export function useSumiedMovil(): boolean {
  const movil = useIsMobile()
  return useMenuNuevo() && movil
}
