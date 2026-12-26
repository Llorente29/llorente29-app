// src/modules/conta/movil/interruptor.ts
//
// Sumied (21/12) · Hoy y la Bandeja en el móvil. La barra clara (`sumied_barra`) y la cinta (`sumied_cinta`) se apagan en
// el móvil (barra/interruptor.ts y cinta360/interruptor.ts: «en el móvil, lo de hoy»), así que hasta hoy el teléfono
// enseñaba el Inicio de siempre sin Hoy ni la Bandeja. Con cualquiera de las dos encendida en la cuenta y en el móvil
// (menos de 768 px, shell/useIsMobile), el Inicio es Hoy en su versión de móvil (hoy/HoyMovil.tsx) y la Bandeja se abre
// con su forma de móvil (bandeja/BandejaPage.tsx): revisar, aprobar en bloque y Corregir desde el teléfono.
//
// No toca las marcas: las lee del gate, como ellas. Sin ninguna encendida (de fábrica), el móvil sigue igual. El marco es
// el de siempre del móvil (el cajón); con `?piel=siempre`, el Inicio de siempre, para comparar.

import { useSearchParams } from 'react-router-dom'
import { useIsMobile } from '@/shell/useIsMobile'
import { useFeatureGate } from '@/platform/feature-gate/useFeatureGate'
import { INTERRUPTOR_BARRA } from '@/modules/conta/barra/interruptor'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'
import { INTERRUPTOR_CINTA } from '@/modules/conta/cinta360/interruptor'

/** ¿Hoy y la Bandeja de móvil? Solo en el móvil, si se SABE encendida la barra o la cinta, y sin `?piel=siempre`. */
export function conSumiedMovil({ barra, cinta, movil, pedida }: {
  barra: boolean | null; cinta: boolean | null; movil: boolean; pedida: string | null
}): boolean {
  return movil && (barra === true || cinta === true) && pedida !== 'siempre'
}

/** Lo mismo, leído de la cuenta, la pantalla y la dirección. */
export function useSumiedMovil(): boolean {
  const gate = useFeatureGate()
  const movil = useIsMobile()
  const [params] = useSearchParams()
  if (useMenuNuevo()) return movil
  return conSumiedMovil({
    barra: gate.ready ? gate.has(INTERRUPTOR_BARRA) : null,
    cinta: gate.ready ? gate.has(INTERRUPTOR_CINTA) : null,
    movil,
    pedida: params.get('piel'),
  })
}
