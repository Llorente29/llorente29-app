// src/modules/conta/barra/interruptor.ts
//
// Paso 2 de Sumied (20/12) · La barra clara del sistema «El despacho que se hace solo» (lienzo aprobado por Julio el 20/12)
// va detrás de su propio interruptor, `sumied_barra`, por CUENTA, en feature_flags, apagado de fábrica: sin la fila, nada
// cambia (Julio: «siempre sin perder lo que hay ahora»). Es otro que `sumied_cinta` y que `conta_nucleo`: se enciende y se
// apaga sin tocar lo que llevan esas cuentas. Si una cuenta tiene las dos, gana la barra (la aprobada). En el móvil, lo de hoy.
//
// Se lee del gate (platform/feature-gate), que ya ha leído todos los interruptores de la cuenta al entrar.

import { useSearchParams } from 'react-router-dom'
import { useIsMobile } from '@/shell/useIsMobile'
import { useFeatureGate } from '@/platform/feature-gate/useFeatureGate'
import { INTERRUPTOR_CINTA, usePiel } from '@/modules/conta/cinta360/interruptor'
import { useMenuNuevo } from '@/modules/conta/menu/preferencias'
import { ganaLaBarra, usePlantillaElegida } from './plantilla'

export const INTERRUPTOR_BARRA = 'sumied_barra'

/** El mismo parámetro que la cinta: `?piel=siempre` enseña la pantalla de siempre, para comparar. */
export const PARAMETRO_PIEL = 'piel'

/** ¿Se pinta la barra? Solo si se SABE encendida y no es el móvil; mientras no se sabe (null), lo de hoy. */
export function conBarra({ encendido, movil }: { encendido: boolean | null; movil: boolean }): boolean {
  return encendido === true && !movil
}

/** La barra; lo de hoy sin más; o lo de hoy pedido a propósito para comparar (con el botón para volver). */
export function cualPielBarra({ puede, pedida }: { puede: boolean; pedida: string | null }): 'barra' | 'hoy' | 'comparando' {
  if (!puede) return 'hoy'
  return pedida === 'siempre' ? 'comparando' : 'barra'
}

/** ¿La cuenta tiene las dos plantillas? Entonces cada persona elige (plantilla.ts). */
export function useLasDosPlantillas(): boolean {
  const gate = useFeatureGate()
  return gate.ready && gate.has(INTERRUPTOR_BARRA) && gate.has(INTERRUPTOR_CINTA)
}

/**
 * La piel de esta pantalla según la barra: la cuenta, el ordenador, la plantilla elegida y la dirección.
 * 21/12 · Con las dos plantillas en la cuenta y la cinta elegida por la persona, la barra se aparta ('hoy') y manda la cinta.
 */
export function usePielBarra(): 'barra' | 'hoy' | 'comparando' {
  const gate = useFeatureGate()
  const [elegida] = usePlantillaElegida()
  const encendido = gate.ready
    ? ganaLaBarra({ barra: gate.has(INTERRUPTOR_BARRA), cinta: gate.has(INTERRUPTOR_CINTA), elegida })
    : null
  const movil = useIsMobile()
  const [params] = useSearchParams()
  // 26/12 · Con el menú nuevo (menu/), la barra se aparta.
  if (useMenuNuevo()) return 'hoy'
  return cualPielBarra({ puede: conBarra({ encendido, movil }), pedida: params.get(PARAMETRO_PIEL) })
}

/** Paso 3 de Sumied (21/12) · Con la barra clara encendida (y fuera de una pestaña del núcleo), las XSegun enseñan la
 *  pantalla del núcleo dentro de NucleoEnBarra, no la de antes.
 *  21/12 · Con la cinta verde, lo mismo (Julio: «Casar» abría Movimientos, la de antes): la pantalla es la del núcleo, sin
 *  cambiar su contenido; solo el marco. */
export function useNucleoEnBarra(): boolean {
  const barra = usePielBarra()
  const cinta = usePiel()
  return barra === 'barra' || cinta === 'cinta'
}
