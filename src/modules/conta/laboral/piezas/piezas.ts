// src/modules/conta/laboral/piezas/piezas.ts
//
// Las cuentas sin React de las piezas de Laboral (maqueta aprobada por Julio el 27/12): las iniciales y el color de cada
// persona, y el reparto de la barra partida. Las usan «Dar de alta» y, después, vencimientos, traer de Cegid, equipo y ficha.

/** Dos letras de un nombre («Lucía Ejemplo Prueba» → «LE»); «?» si no hay ninguno. */
export function inicialesDe(nombre: string): string {
  const p = nombre.trim().split(/\s+/).filter(Boolean)
  if (p.length === 0) return '?'
  return (p[0][0] + (p[1]?.[0] ?? '')).toLocaleUpperCase('es-ES')
}

/** Cuántos colores de avatar hay en piezas.css (.lab-av[data-color]). */
export const COLORES_AVATAR = 6

/** El color de una persona: siempre el mismo para el mismo nombre. */
export function colorDe(nombre: string): number {
  let suma = 0
  for (const c of nombre.trim().toLocaleLowerCase('es-ES')) suma += c.codePointAt(0) ?? 0
  return suma % COLORES_AVATAR
}

export interface Parte {
  id: string
  texto: string
  cantidad: number
  /** El tono de su trozo de barra. */
  tono: 'ok' | 'sol' | 'gris' | 'falta' | 'azul' | 'medio' | 'claro' | 'naranja'
}

/** La cifra grande es la suma de sus partes: así el desglose que se ve cuadra siempre (norma de Julio, 21/12). */
export const totalDePartes = (partes: readonly Parte[]): number => partes.reduce((s, p) => s + p.cantidad, 0)
