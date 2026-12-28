// src/modules/conta/movil/interruptor.ts
//
// Sumied (21/12) · Hoy y la Bandeja en el móvil (menos de 768 px, shell/useIsMobile): el Inicio es Hoy en su versión de móvil
// (hoy/HoyMovil.tsx) y la Bandeja se abre con su forma de móvil (bandeja/BandejaPage.tsx): revisar, aprobar en bloque y
// Corregir desde el teléfono.

import { useIsMobile } from '@/shell/useIsMobile'

/** ¿Hoy y la Bandeja de móvil? */
export function useSumiedMovil(): boolean {
  return useIsMobile()
}
