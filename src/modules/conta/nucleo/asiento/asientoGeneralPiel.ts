// src/modules/conta/nucleo/asiento/asientoGeneralPiel.ts
//
// D2c · Lo que decide la cara nueva del asiento general (la pestaña «Asiento manual» de la maqueta aprobada el 06/12),
// sin pantalla: qué ejes de la analítica salen (solo los encendidos) y la frase del pie. La lógica del asiento (subir la
// línea, lo que falta para cuadrar, grabar) es la de siempre (asientoGeneral.ts). Lo prueba tests/unit/modules/conta/d2c.

import type { Analitica } from '@/modules/conta/esqueleto/productos'
import { formatoImporte } from '@/modules/conta/nucleo/piezas/logica'

export type EjeApunte = 'local' | 'marca' | 'plataforma'

/** Los ejes de la analítica que salen en el apunte: solo los encendidos en la empresa, en el orden de siempre. */
export function ejesDelApunte(a: Analitica): { eje: EjeApunte; nombre: string }[] {
  const out: { eje: EjeApunte; nombre: string }[] = []
  if (a.local) out.push({ eje: 'local', nombre: a.local.nombre })
  if (a.marca) out.push({ eje: 'marca', nombre: a.marca.nombre })
  if (a.plataforma) out.push({ eje: 'plataforma', nombre: a.plataforma.nombre })
  return out
}

/**
 * La frase del pie, a la izquierda de los totales (la maqueta): con descuadre, lo que falta y a qué lado (la línea de
 * abajo ya lo trae: subirLinea); cuadrado y con apuntes, que se puede contabilizar. `descuadre` = debe − haber.
 */
export function frasePie(descuadre: number, apuntes: number): { texto: string; tono: 'falta' | 'cuadra' } | null {
  if (descuadre !== 0) return { texto: `Falta ${formatoImporte(Math.abs(descuadre))} al ${descuadre > 0 ? 'haber' : 'debe'}: te lo propongo en la línea de abajo.`, tono: 'falta' }
  if (apuntes >= 2) return { texto: 'Cuadrado: Ctrl ↵ lo contabiliza.', tono: 'cuadra' }
  return null
}

/** El botón «Mayor» de la barra hace lo mismo que F5 en el marco (abre el mayor de la cuenta de la línea). */
export const MAYOR_TECLA = 'F5'
