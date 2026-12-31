// src/modules/conta/nucleo/mayorNuevo/cifras.ts
//
// MAY1 · Las cifras del mayor nuevo: ninguna cuenta nueva. Salen de saldosCuentas (la lista) y del árbol del mayor de
// siempre (arbolMayorCon); aquí solo se juntan. Puro, en céntimos.

import type { SaldoPartido } from '@/modules/conta/lib/sumasSaldos'
import type { Arbol } from '../listado/arbol'

const c = (n: number) => Math.round(n * 100)

export interface CuentaConSaldo { codigo: string; nombre: string; saldo: number }

/** El saldo de una cuenta con sus cinco partes (inicial, apertura, periodo, regularización y cierre), en céntimos. */
export const saldoEnCentimos = (s: SaldoPartido): number =>
  c(s.inicialDebe) + c(s.aperturaDebe) + c(s.periodoDebe) + c(s.regularizacionDebe) + c(s.cierreDebe)
  - c(s.inicialHaber) - c(s.aperturaHaber) - c(s.periodoHaber) - c(s.regularizacionHaber) - c(s.cierreHaber)

/** Las cuentas de la lista (con saldo o movimiento), por su número. */
export function cuentasDeLaLista(saldos: readonly SaldoPartido[]): CuentaConSaldo[] {
  const m = new Map<string, { nombre: string; cent: number }>()
  for (const s of saldos) {
    const x = m.get(s.code) ?? { nombre: s.name, cent: 0 }
    x.cent += saldoEnCentimos(s)
    m.set(s.code, x)
  }
  return [...m.entries()].map(([codigo, x]) => ({ codigo, nombre: x.nombre, saldo: x.cent / 100 })).sort((a, b) => a.codigo.localeCompare(b.codigo))
}

export interface CifrasDelMayor { inicial: number; debe: number; haber: number; final: number }

/** El saldo al empezar, el debe, el haber y el saldo final de las cuentas del árbol (deudor en positivo). */
export function cifrasDelMayor(a: Arbol): CifrasDelMayor {
  const neto = (d: unknown, h: unknown) => c(typeof d === 'number' ? d : 0) - c(typeof h === 'number' ? h : 0)
  let inicial = 0, debe = 0, haber = 0, final = 0
  for (const id of a.raiz) {
    const f = a.filas.get(id)!
    debe += c(f.celdas[3] as number); haber += c(f.celdas[4] as number); final += neto(f.celdas[5], f.celdas[6])
    const i = f.hijos.map((h) => a.filas.get(h)!).find((h) => h.clase === 'inicial')
    if (i) inicial += neto(i.celdas[5], i.celdas[6])
  }
  return { inicial: inicial / 100, debe: debe / 100, haber: haber / 100, final: final / 100 }
}

/** La cifra principal y la cuenta que la suma, del lado que sea: «605,00 al empezar + 2.090,00 de debe − …». */
export function frasesDelSaldo(x: CifrasDelMayor, cifra: (n: number) => string): { titulo: string; importe: number; cuenta: string } {
  const acreedor = c(x.final) < 0
  const s = acreedor ? -1 : 1
  const [suma, resta] = acreedor ? [['haber', x.haber], ['debe', x.debe]] as const : [['debe', x.debe], ['haber', x.haber]] as const
  return {
    titulo: acreedor ? 'Saldo acreedor' : 'Saldo deudor',
    importe: Math.abs(x.final),
    cuenta: `${cifra(c(x.inicial) === 0 ? 0 : s * x.inicial)} al empezar + ${cifra(suma[1])} de ${suma[0]} − ${cifra(resta[1])} de ${resta[0]}`,
  }
}
