// src/modules/conta/gestoria/r22/iva.ts
//
// R23r · EL IVA DE LAS FACTURAS QUE EMITE SUMIED PARA QBO, en un solo sitio (decisión de Julio, 30/11, 22:32, opción A):
//   · el IVA se calcula LÍNEA A LÍNEA (cada línea de la factura, la que sale en el PDF), redondeado en cada línea;
//   · la cuota de cada tipo es la SUMA de las cuotas de sus líneas; la de la factura, la suma de todas;
//   · en la factura no hay columna de IVA por línea: las líneas van sin IVA y abajo el resumen por tipo (base, % y cuota).
// Lo usan la revisión (borradores.ts: la factura, el PDF y el cuadre con lo cobrado), los suplidos (suplidos.ts) y la
// emisión (r23/emitir.ts: la cuota de cada línea emitida, y con ella el asiento: 477 = suma de las cuotas de línea). Nada
// más lo calcula: así no puede salir de otra forma en ningún sitio.
// Antes (hasta el 30/11) el IVA de cada tipo se calculaba sobre la suma de sus bases: con varias líneas podía faltar o
// sobrar un céntimo frente a lo cobrado (Vemporti: 754,19 € por 754,20 € cobrados).
// Lo prueba tests/unit/modules/conta/r22/iva.test.ts.

/** La cuota de una línea: su base por el tipo, redondeada al céntimo. */
export const ivaDeLinea = (baseCent: number, pct: number): number => Math.round((baseCent * pct) / 100)

export interface LineaDeIva { baseCent: number; pct: number }
export interface ResumenDeTipo { tipo: number; baseCent: number; ivaCent: number }

/** El resumen por tipo (de mayor a menor): la base y la cuota, suma de las cuotas de sus líneas. */
export function resumenPorTipo(ls: readonly LineaDeIva[]): ResumenDeTipo[] {
  const m = new Map<number, ResumenDeTipo>()
  for (const l of ls) {
    const x = m.get(l.pct) ?? { tipo: l.pct, baseCent: 0, ivaCent: 0 }
    x.baseCent += l.baseCent; x.ivaCent += ivaDeLinea(l.baseCent, l.pct)
    m.set(l.pct, x)
  }
  return [...m.values()].sort((a, b) => b.tipo - a.tipo)
}

/** La base de UNA línea que, con su cuota, da exactamente `totalCent`; null si ninguna. */
export function baseDeLinea(totalCent: number, pct: number): number | null {
  const b0 = Math.round(totalCent / (1 + pct / 100))
  for (const b of [b0, b0 - 1, b0 + 1]) if (b >= 0 && b + ivaDeLinea(b, pct) === totalCent) return b
  return null
}
