// src/modules/conta/cinta360/interruptor.ts
//
// Paso 2 de Sumied (20/12) · La piel de la maqueta «ERP 360 del despacho»: pestañas de módulo arriba, la cinta de botones
// grandes por grupo, la barra de contexto (empresa · periodo · recientes) y Ctrl K, sin barra lateral.
//
// Va detrás de su propio interruptor, `sumied_cinta`, por CUENTA, en feature_flags, apagado de fábrica: sin la fila, nada
// cambia. Es otro que `conta_nucleo` (el marco de ERP10): la maqueta no es definitiva (Julio, 20/12), así que se prueba sin
// tocar lo que ya llevan las cuentas con el núcleo. Encendido en el móvil: lo de hoy, como el núcleo.
//
// Se lee del gate (platform/feature-gate), que ya ha leído todos los interruptores de la cuenta al entrar: ni una lectura
// más ni una espera.

import { useSearchParams } from 'react-router-dom'
import { useIsMobile } from '@/shell/useIsMobile'
import { useFeatureGate } from '@/platform/feature-gate/useFeatureGate'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'

export const INTERRUPTOR_CINTA = 'sumied_cinta'

/** ¿Se pinta la piel de la cinta? Solo si se SABE encendido y no es el móvil; mientras no se sabe (null), lo de hoy. */
export function conCinta({ encendido, movil }: { encendido: boolean | null; movil: boolean }): boolean {
  return encendido === true && !movil
}

/** ¿La cuenta tiene la cinta encendida? null mientras el gate no está cargado. */
export function useCintaEncendida(): boolean | null {
  const gate = useFeatureGate()
  return gate.ready ? gate.has(INTERRUPTOR_CINTA) : null
}

/** El parámetro de la dirección para comparar: `?piel=siempre` enseña el Inicio de siempre aunque la cinta esté encendida. */
export const PARAMETRO_PIEL = 'piel'

/**
 * Qué se pinta: la cinta; lo de hoy sin más (cinta apagada o móvil); o lo de hoy pedido a propósito para comparar
 * (`comparando`: con el botón para volver a la cinta).
 */
export function cualPiel({ puede, pedida }: { puede: boolean; pedida: string | null }): 'cinta' | 'hoy' | 'comparando' {
  if (!puede) return 'hoy'
  return pedida === 'siempre' ? 'comparando' : 'cinta'
}

/** La piel de esta pantalla, según la cuenta, el ordenador y la dirección (`?piel=siempre`). */
export function usePiel(): 'cinta' | 'hoy' | 'comparando' {
  const encendido = useCintaEncendida()
  const movil = useIsMobile()
  const [params] = useSearchParams()
  // 26/12 · Quien lleva el menú nuevo (menu/) ve las pantallas con el aspecto de la cinta, tenga lo que tenga su cuenta.
  if (useMenuNuevo()) return movil ? 'hoy' : 'cinta'
  return cualPiel({ puede: conCinta({ encendido, movil }), pedida: params.get(PARAMETRO_PIEL) })
}
