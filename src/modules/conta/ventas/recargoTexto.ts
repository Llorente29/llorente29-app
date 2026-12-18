// src/modules/conta/ventas/recargoTexto.ts
// REC1/REC2 · El importe del recargo por devolución como texto y de vuelta (aparte del componente: un fichero de componentes solo exporta componentes).
const FMT = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })

/** Céntimos → «2,00». */
export const centATexto = (c: number): string => FMT.format(c / 100)

/** «2,5», «2.50» o «2,50 €» → céntimos; null si no es un importe. */
export function centDeTexto(t: string): number | null {
  const x = t.replace(/€/g, '').replace(/\s/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(x)) return null
  return Math.round(Number(x) * 100)
}
