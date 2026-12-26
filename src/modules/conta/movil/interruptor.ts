// src/modules/conta/movil/interruptor.ts
//
// Sumied (21/12) · Hoy y la Bandeja en el móvil. La cinta (`sumied_cinta`) se apaga en el móvil (cinta360/interruptor.ts: «en
// el móvil, lo de hoy»). Con ella encendida en la cuenta y en el móvil (menos de 768 px, shell/useIsMobile), el Inicio es Hoy
// en su versión de móvil (hoy/HoyMovil.tsx) y la Bandeja se abre con su forma de móvil (bandeja/BandejaPage.tsx): revisar,
// aprobar en bloque y Corregir desde el teléfono.
//
// No toca la marca: la lee como ella. Apagada (de fábrica), el móvil sigue igual. El marco es el de siempre del móvil.

import { useIsMobile } from '@/shell/useIsMobile'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'
import { useCintaEncendida } from '@/modules/conta/cinta360/interruptor'

/** ¿Hoy y la Bandeja de móvil? Solo en el móvil y si se SABE encendida la cinta. */
export function conSumiedMovil({ cinta, movil }: { cinta: boolean | null; movil: boolean }): boolean {
  return movil && cinta === true
}

/** Lo mismo, leído de la cuenta y la pantalla. */
export function useSumiedMovil(): boolean {
  const cinta = useCintaEncendida()
  const movil = useIsMobile()
  if (useMenuNuevo()) return movil
  return conSumiedMovil({ cinta, movil })
}
