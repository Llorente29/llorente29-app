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
// A09 (02/12) · Salvo una factura con una línea partida como Cegid (precio de 4 decimales): ese tipo, como Cegid (cuotasDeLineas).
// Lo prueba tests/unit/modules/conta/r22/iva.test.ts (A09: tests/unit/modules/conta/a09/partirCobro.test.ts).

/** La cuota de una línea: su base por el tipo, redondeada al céntimo. */
export const ivaDeLinea = (baseCent: number, pct: number): number => Math.round((baseCent * pct) / 100)

export interface LineaDeIva {
  baseCent: number; pct: number
  /**
   * A09 · Una línea partida como Cegid (cantidad × precio con 4 decimales): su importe SIN redondear, en diezmillonésimas de euro
   * (_shared/factura/partirCobro.ts). Si alguna línea de un tipo no es de céntimos exactos, la cuota de ese tipo es la de Cegid:
   * el tipo sobre la suma sin redondear, redondeado al final; y cada línea, su parte (cuotasDeLineas).
   */
  exacta?: bigint
}
export interface ResumenDeTipo { tipo: number; baseCent: number; ivaCent: number }

const POR_CENT = 100_000n
const exactaDe = (l: LineaDeIva): bigint => l.exacta ?? BigInt(l.baseCent) * POR_CENT
const redondear = (x: bigint, d: bigint): bigint => (x >= 0n ? (x + d / 2n) / d : -((-x + d / 2n) / d))
/** A09 · Un tipo «como Cegid»: alguna de sus líneas no es de céntimos exactos. */
const comoCegid = (ls: readonly LineaDeIva[]) => ls.some((l) => l.exacta != null && l.exacta % POR_CENT !== 0n)

/**
 * La cuota de cada línea, en su orden: su base por el tipo, redondeada (R23r). A09 · En un tipo como Cegid, la cuota del tipo
 * (sobre la suma sin redondear) repartida entre sus líneas: cada una la suya sin redondear y el céntimo que falte o sobre, a la
 * más grande; la suma es la del tipo.
 */
export function cuotasDeLineas(ls: readonly LineaDeIva[]): number[] {
  const r = ls.map((l) => ivaDeLinea(l.baseCent, l.pct))
  for (const pct of new Set(ls.map((l) => l.pct))) {
    const idx = ls.map((_, i) => i).filter((i) => ls[i].pct === pct)
    const del = idx.map((i) => ls[i])
    if (!comoCegid(del)) continue
    const p = BigInt(Math.round(pct * 100))
    for (const i of idx) r[i] = Number(redondear(exactaDe(ls[i]) * p, POR_CENT * 10_000n))
    const total = Number(redondear(del.reduce((t, l) => t + exactaDe(l), 0n) * p, POR_CENT * 10_000n))
    let falta = total - idx.reduce((t, i) => t + r[i], 0)
    const orden = [...idx].sort((a, b) => { const d = exactaDe(ls[b]) - exactaDe(ls[a]); return d > 0n ? 1 : d < 0n ? -1 : a - b })
    for (let k = 0; falta !== 0 && k < 100; k++) { const i = orden[k % orden.length]; const s = falta > 0 ? 1 : -1; r[i] += s; falta -= s }
  }
  return r
}

/** El resumen por tipo (de mayor a menor): la base y la cuota, suma de las cuotas de sus líneas (cuotasDeLineas). */
export function resumenPorTipo(ls: readonly LineaDeIva[]): ResumenDeTipo[] {
  const m = new Map<number, ResumenDeTipo>()
  const cuotas = cuotasDeLineas(ls)
  ls.forEach((l, i) => {
    const x = m.get(l.pct) ?? { tipo: l.pct, baseCent: 0, ivaCent: 0 }
    x.baseCent += l.baseCent; x.ivaCent += cuotas[i]
    m.set(l.pct, x)
  })
  return [...m.values()].sort((a, b) => b.tipo - a.tipo)
}

/** La base de UNA línea que, con su cuota, da exactamente `totalCent`; null si ninguna. */
export function baseDeLinea(totalCent: number, pct: number): number | null {
  const b0 = Math.round(totalCent / (1 + pct / 100))
  for (const b of [b0, b0 - 1, b0 + 1]) if (b >= 0 && b + ivaDeLinea(b, pct) === totalCent) return b
  return null
}
