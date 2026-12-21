// src/modules/conta/lib/corregirAsiento.ts
//
// CAV · «Corregir» un asiento validado (Julio, 21/12). Lo validado no se toca: se anula con su contraasiento y se valida
// la copia buena, las dos cosas de una vez en la base (journal_entry_corregir). Aquí, lo que no necesita la base: la copia
// rellena para la hoja del asiento a mano y las frases que se dicen al hacerlo (regla 8).

import type { AsientoDiario, LineaMano } from '@/modules/conta/lib/diario'
import { NOMBRE_SERIE, type Serie } from '@/modules/conta/lib/libro'

/** Un importe para la hoja, como se escribe («1234,5» → «1234,50»); el cero, vacío. */
const importe = (n: number): string => (n ? n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }) : '')

/** La copia del asiento para la hoja a mano: los mismos apuntes, en su orden, con su local, su marca y su concepto. */
export function copiaParaCorregir(a: Pick<AsientoDiario, 'serie' | 'fecha' | 'concepto' | 'apuntes'>): { serie: Serie; fecha: string; concepto: string; lineas: LineaMano[] } {
  const lineas = [...a.apuntes].sort((x, y) => x.posicion - y.posicion).map((l): LineaMano => ({
    cuenta: l.cuenta, debe: importe(l.debe), haber: importe(l.haber), localId: l.localId, comun: l.comun, concepto: l.concepto ?? '', marcaId: l.marcaId,
  }))
  return { serie: a.serie, fecha: a.fecha, concepto: a.concepto, lineas }
}

export interface Corregido { serieAnulado: Serie; numeroAnulado: number; numeroContraasiento: number; serie: Serie; numero: number }

/** Lo que se dice al corregir, con sus números. */
export function textoCorregido(c: Corregido): string {
  const n = (x: number) => x.toLocaleString('es-ES')
  return `Corregido: el ${NOMBRE_SERIE[c.serieAnulado]} nº ${n(c.numeroAnulado)} queda anulado con su contraasiento nº ${n(c.numeroContraasiento)}, y este, ${NOMBRE_SERIE[c.serie]} nº ${n(c.numero)}, validado en su lugar.`
}
