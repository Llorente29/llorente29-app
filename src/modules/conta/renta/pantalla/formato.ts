// src/modules/conta/renta/pantalla/formato.ts
//
// Renta · P1 · Cómo se escriben los importes. El motor da céntimos enteros; la pantalla los escribe como Renta WEB
// («1.234,56 €», con el punto de los miles también en cuatro cifras). Ninguna cuenta fiscal aquí: solo texto.

/** Céntimos → «1.234,56 €» (con el signo menos delante si es negativo). */
export function euros(cents: number): string {
  const neg = cents < 0
  const abs = Math.abs(Math.round(cents))
  const entero = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const dec = (abs % 100).toString().padStart(2, '0')
  return `${neg ? '−' : ''}${entero},${dec} €`
}

/** Lo que dice el resultado (0670): positivo a ingresar, negativo a devolver, cero «Sin resultado» (ni una cosa ni otra). */
export type SentidoResultado = 'devolver' | 'ingresar' | 'cero'
export function sentido(cents: number): SentidoResultado {
  return cents < 0 ? 'devolver' : cents > 0 ? 'ingresar' : 'cero'
}

export const ETIQUETA_SENTIDO: Record<SentidoResultado, string> = { devolver: 'A devolver', ingresar: 'A ingresar', cero: 'Sin cuota' }

/** Los tipos medios del motor van en centésimas de punto (1234 = 12,34 %): no son euros. */
export const CASILLAS_DE_TIPO = new Set(['0534', '0535', '0542', '0543'])

/** El importe de una casilla, escrito como toca: euros, o porcentaje en los tipos medios. */
export function importeDeCasilla(casilla: string, valor: number): string {
  if (!CASILLAS_DE_TIPO.has(casilla)) return euros(valor)
  const abs = Math.abs(Math.round(valor))
  return `${valor < 0 ? '−' : ''}${Math.floor(abs / 100)},${(abs % 100).toString().padStart(2, '0')} %`
}

/**
 * R2 · Las partes de un importe para pintarlo con los céntimos más pequeños (diseno_premium.md §3.3): sin signo (el
 * sentido lo dice la palabra o el color) y con el punto de los miles también en cuatro cifras.
 */
export interface PartesEuros { entero: string; centimos: string; negativo: boolean }
export function partesEuros(cents: number): PartesEuros {
  const abs = Math.abs(Math.round(cents))
  return {
    entero: Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'),
    centimos: (abs % 100).toString().padStart(2, '0'),
    negativo: Math.round(cents) < 0,
  }
}
