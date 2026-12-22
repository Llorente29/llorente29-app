// supabase/functions/_shared/traer/textos.ts
//
// ESP5 (22/12) · Los textos pequeños que comparten la pantalla de «Traer de ERP10» y la traída que va sola. Mudados tal cual de
// src/modules/conta/lib (importarPlan.ts, nif.ts y traer/excel.ts, que los reexportan).

import { eurosExactos } from '../euros.ts'

/** «  GLOVO   SPAIN  » → «GLOVO SPAIN». No corrige palabras: eso lo hace el lector con la posición de cada letra. */
export const limpiar = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** Quita espacios, guiones y puntos, y pasa a mayúsculas. Un "ES" delante se quita. */
export function normalizarNif(entrada: string): string {
  const s = entrada.toUpperCase().replace(/[\s.\-_/]/g, '')
  return s.startsWith('ES') && s.length === 11 ? s.slice(2) : s
}

/** Un importe en céntimos, como se lee en ERP10: «1.200,00». */
export const cifra = (cent: number): string => eurosExactos(cent / 100).replace(' €', '')

/** 2026-01-20 → 20/01/2026. */
export const fechaDeGente = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

/** «1 asiento», «2 asientos»; los miles con punto. */
export const cuantos = (n: number, uno: string, varios: string): string =>
  `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} ${n === 1 ? uno : varios}`
