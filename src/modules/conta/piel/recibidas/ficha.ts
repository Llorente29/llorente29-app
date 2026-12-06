// src/modules/conta/piel/recibidas/ficha.ts
//
// D2 · Lo que decide la ficha de recibida con la piel nueva, sin React (tests/unit/modules/conta/d2recibidas/ficha.test.ts):
// de qué color sale cada casilla (leída del PDF en verde, propuesta por Sumied a trazos), los asientos de abajo con su
// debe, su haber y su descuadre, y la bandeja.

import type { Origen } from '@/modules/conta/nucleo/recibida/origen'

/** De dónde viene lo de la casilla: leído del PDF (verde) o propuesto por Sumied (azul, a trazos). Lo demás, nada. */
export type VieneDe = 'leido' | 'propuesto' | undefined

/** Una casilla con origen «PDF» o «por NIF» se leyó del documento: va en verde. «De su ficha» o «Sumied», no. */
export const leidoDe = (o: Origen | undefined): VieneDe => (o === 'PDF' || o === 'por NIF' ? 'leido' : undefined)

/**
 * La cuenta de gasto propuesta por Sumied (la del asiento propuesto, o la de su ficha) y sin tocar: a trazos. La que
 * escribe la persona, o la de una contabilizada, no.
 */
export function gastoPropuesto(o: { escribir: boolean; cuenta: string; propuesta: string | null; tocada: boolean }): VieneDe {
  return o.escribir && !o.tocada && !!o.cuenta && o.cuenta === o.propuesta ? 'propuesto' : undefined
}

export interface LineaAsientoPiel { cuenta: string; nombre: string; concepto: string; importe: number; lado: 'debe' | 'haber' }
export interface GrupoAsiento { titulo: string; lineas: readonly LineaAsientoPiel[] }

const r2 = (n: number) => Math.round(n * 100) / 100

/** El total del debe, el del haber y el descuadre (siempre en positivo; 0,00 si cuadra) de lo que se ve. */
export function totalesDelAsiento(grupos: readonly GrupoAsiento[]): { debe: number; haber: number; descuadre: number } {
  let debe = 0, haber = 0
  for (const g of grupos) for (const l of g.lineas) { if (l.lado === 'debe') debe += l.importe; else haber += l.importe }
  return { debe: r2(debe), haber: r2(haber), descuadre: Math.abs(r2(debe - haber)) }
}

/** La bandeja: la posición (desde 1) en la cola y las vecinas; fuera de la cola, sin bandeja. */
export function bandeja(ids: readonly string[], id: string): { pos: number | null; total: number; antes: string | null; despues: string | null } {
  const i = ids.indexOf(id)
  if (i < 0) return { pos: null, total: ids.length, antes: null, despues: null }
  return { pos: i + 1, total: ids.length, antes: i > 0 ? ids[i - 1] : null, despues: i < ids.length - 1 ? ids[i + 1] : null }
}

/**
 * D3 · «De dónde lo he leído»: la clave (la de dondeEnElPdf) de cada casilla de la ficha, por el id de su casilla, y al
 * revés. El proveedor (su código) y su nombre señalan lo mismo: el nombre en el PDF.
 */
const CASILLAS: Record<string, readonly string[]> = {
  numero: ['kf-numero'], nif: ['kf-nif'], fecha: ['kf-fecha'], proveedor: ['kf-proveedor', 'kf-nombre'], total: ['kr-total'],
}
export function campoDeLaCasilla(id: string): string | null {
  for (const [k, ids] of Object.entries(CASILLAS)) if (ids.includes(id)) return k
  const m = /^kr-(base|cuota)-(\d+)$/.exec(id)
  return m ? `${m[1]}-${m[2]}` : null
}
export const casillasDelCampo = (clave: string): readonly string[] => CASILLAS[clave] ?? (/^(base|cuota)-\d+$/.test(clave) ? [`kr-${clave}`] : [])
