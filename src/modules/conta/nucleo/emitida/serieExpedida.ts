// src/modules/conta/nucleo/emitida/serieExpedida.ts
//
// E2 · En la expedida, lo que falta se dice en su casilla (como en la recibida): de la frase de lo que falta, la casilla.

/** La casilla (su `data-sitio` de la maqueta 18e3) de lo que falta; sin casilla conocida, null. */
export function campoQueFalta(que: string): string | null {
  const q = que.toLowerCase()
  if (q.includes('cliente')) return 'f2-1'
  if (q.includes('número de factura')) return 'f3-1'
  if (q.includes('fecha')) return 'f1-6'
  if (q.includes('importe')) return 'c1-4'
  if (q.includes('cuenta de venta') || /\b70\d*/.test(q)) return 'c1-1'
  if (/\b477|iva/.test(q)) return 'iva-3'
  if (/\b473|retenci/.test(q)) return 'iva-10'
  return null
}
