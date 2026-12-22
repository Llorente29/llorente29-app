// src/modules/conta/facturacion/recibos/semaforo.ts
//
// RS3 (Julio, 19/12) · Lo puro del semáforo antes de suspender: cuándo deja salir las suspensiones de hoy.
import type { Semaforo } from '@/modules/conta/services/cobrosService'

/** El motivo más corto que admite la base (conta_recobro_semaforo_saltar). */
export const MOTIVO_MINIMO = 5

export type EstadoSemaforo = Semaforo | { fallo: string }

/** ¿Por qué no puede salir todavía? Null si puede. Sin leer o sin poder leer, no sale: nunca se suspende a ciegas. */
export function frenoDelSemaforo(s: EstadoSemaforo | undefined, motivo: string): string | null {
  if (!s) return 'Revisando lo que puede estar en camino…'
  if ('fallo' in s) return `No se ha podido revisar: ${s.fallo}`
  if (s.rojos > 0 && motivo.trim().length < MOTIVO_MINIMO) return 'Con algo en rojo no sale: escribe el motivo. Lo demás se envía igual.'
  return null
}

/** Devueltos que nadie ha cogido: la frase de «Hoy toca». Vacía si no hay. */
export function fraseSinRecorrido(n: number): string {
  if (!n) return ''
  return n === 1 ? '1 devuelto sin recorrido: ni aviso ni gestión' : `${n} devueltos sin recorrido: ni aviso ni gestión`
}
