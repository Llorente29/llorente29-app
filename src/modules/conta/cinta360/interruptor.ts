// src/modules/conta/cinta360/interruptor.ts
//
// Paso 2 de Sumied (20/12) · La cinta: pestañas de módulo arriba, la cinta de botones grandes por grupo, la barra de contexto
// (empresa · periodo · recientes) y Ctrl K, sin barra lateral.
//
// Va detrás de su propio interruptor, `sumied_cinta`, por CUENTA, en feature_flags, apagado de fábrica: sin la fila, nada
// cambia. Es otro que `conta_nucleo` (el marco de ERP10). En el móvil: lo de hoy, como el núcleo.
//
// 26/12 (Julio: «para no ir dejando cadáveres por el camino») · Se ha borrado la barra clara, el otro aspecto que se
// probaba. La cuenta que la tuviera encendida (`sumied_barra`) ve la cinta: nadie se queda en el aspecto de antes.
//
// Se lee del gate (platform/feature-gate), que ya ha leído todos los interruptores de la cuenta al entrar: ni una lectura
// más ni una espera.

import { useIsMobile } from '@/shell/useIsMobile'
import { useFeatureGate } from '@/platform/feature-gate/useFeatureGate'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'

export const INTERRUPTOR_CINTA = 'sumied_cinta'
/** El de la barra clara, que ya no existe: encendido, vale por la cinta. */
export const INTERRUPTOR_BARRA_RETIRADA = 'sumied_barra'

/** ¿Se pinta la piel de la cinta? Solo si se SABE encendido y no es el móvil; mientras no se sabe (null), lo de hoy. */
export function conCinta({ encendido, movil }: { encendido: boolean | null; movil: boolean }): boolean {
  return encendido === true && !movil
}

/** ¿Alguno de los dos interruptores que hoy significan «la cinta»? */
export function llevaCinta(tiene: (interruptor: string) => boolean): boolean {
  return tiene(INTERRUPTOR_CINTA) || tiene(INTERRUPTOR_BARRA_RETIRADA)
}

/** ¿La cuenta tiene la cinta encendida? null mientras el gate no está cargado. */
export function useCintaEncendida(): boolean | null {
  const gate = useFeatureGate()
  return gate.ready ? llevaCinta(gate.has) : null
}

/** La piel de esta pantalla, según la persona (el menú nuevo), la cuenta y el ordenador. */
export function usePiel(): 'cinta' | 'hoy' {
  const encendido = useCintaEncendida()
  const movil = useIsMobile()
  // 26/12 · Quien lleva el menú nuevo (menu/) ve las pantallas con el aspecto de la cinta, tenga lo que tenga su cuenta.
  if (useMenuNuevo()) return movil ? 'hoy' : 'cinta'
  return conCinta({ encendido, movil }) ? 'cinta' : 'hoy'
}

/** 21/12 · Con la cinta (y fuera de una pestaña del núcleo), las XSegun enseñan la pantalla del núcleo dentro de
 *  NucleoEnCinta, no la de antes: la pantalla no cambia, solo el marco. */
export function useNucleoEnCinta(): boolean {
  return usePiel() === 'cinta'
}
