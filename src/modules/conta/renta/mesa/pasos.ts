// src/modules/conta/renta/mesa/pasos.ts
//
// REN6 · Cómo se ve cada paso de una renta (el inicio y la mesa usan el mismo color) y a cuál se vuelve. Los pasos son los del embudo «renta»
// de la base; uno que aquí no se conozca sale en gris, nunca se esconde.
import type { PasoEmbudo } from '@/modules/conta/crm/embudos/modelo'

export type TonoPaso = 'gris' | 'ambar' | 'cielo' | 'violeta' | 'azul' | 'verde'
const VISTA: Readonly<Record<string, { tono: TonoPaso; vacia: string }>> = {
  por_pedir: { tono: 'gris', vacia: 'Rentas recién abiertas, sin pedir aún la documentación.' },
  pedidos: { tono: 'ambar', vacia: 'Las que esperan la documentación del cliente.' },
  preparar: { tono: 'cielo', vacia: 'Con la documentación aquí, haciéndose.' },
  aprobar: { tono: 'violeta', vacia: 'Hechas, a la espera del visto bueno del cliente.' },
  presentar: { tono: 'azul', vacia: 'Aprobadas, listas para enviar a Hacienda.' },
  presentada: { tono: 'verde', vacia: 'Las que ya están en Hacienda.' },
  no_se_hace: { tono: 'gris', vacia: 'Las que al final no se hacen.' },
}
export const tonoDelPaso = (clave: string): TonoPaso => VISTA[clave]?.tono ?? 'gris'
export const quePaso = (clave: string): string => VISTA[clave]?.vacia ?? 'Ninguna en este paso.'

/** El paso de antes, para volver si se ha avanzado por error. El primero no tiene; desde «Presentada» se vuelve al último vivo, y desde «No la hacemos», al principio. */
export function pasoAnterior(pasos: readonly PasoEmbudo[], paso: PasoEmbudo): PasoEmbudo | null {
  const vivos = pasos.filter((p) => !p.cierre && p.orden < paso.orden).sort((a, b) => a.orden - b.orden)
  return (paso.cierre === 'perdido' ? vivos[0] : vivos[vivos.length - 1]) ?? null
}
