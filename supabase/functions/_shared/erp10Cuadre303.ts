// supabase/functions/_shared/erp10Cuadre303.ts
//
// CN3b (19/12) · «EL 303 SEGÚN ERP10»: las casillas del 303 de un trimestre sumadas desde los documentos que ERP10 devuelve (forma corta
// del cuadre), con las reglas de ERP10 ya medidas (CUA1, SYN2b), sin tocar la base. PURO: sin red ni base. Es el otro lado del nivel 2:
// el lado Sumied es lo que enseña su pantalla (conta_impuesto_303_desde_libro, que ya lleva la regularización).
//
// Reglas (las mismas casillas que conta_impuesto_303_cajas de Sumied, aplicadas a lo de ERP10):
//   · trimestre por la `Fecha` del documento;
//   · emitida: por tramo, 4 % → [01]/[03], 10 % → [04]/[06], 21 % → [07]/[09], 0 % → [150]/[152] (base y cuota). REQ1: un tramo con
//     recargo de equivalencia lleva además el recargo a la casilla de su tipo ([22]/[24] 5,2 %, [156]/[158] 1,75 %, [19]/[21] 1,4 %,
//     [168]/[170] 0,5 %), como conta_impuesto_303_cajas; si el tipo del recargo no casa con el del I.V.A., el tramo no entra (Sumied:
//     «recargo»); un tipo que no es ninguno de esos, tampoco. UEV1: con TipoFactura 5 (venta a la UE) a un NIF de otro país, al 0 % y sin cuota, a la [59];
//   · recibida por su TipoFactura: 7 u 11 (inversión del sujeto pasivo) → [12]/[13] y [28]/[29]; 5, 3 u 8 (intracomunitaria) → [10]/[11] y [36]/[37];
//     cualquier otro → [28]/[29] (base y cuota). Sin cuota, no entra; con recargo o con la marca de recargo (REQ3), tampoco: es de una actividad en recargo y no se
//     deduce (REQ1, como Sumied);
//   · un bien de inversión (una ficha de Inmovilizado con su factura y fecha de compra) va a [30]/[31] ([38]/[39] si es intracomunitaria);
//   · regularización (solo 2T a 4T): lo que dice HOY el libro de ERP10 de los trimestres anteriores del año que están presentados en
//     Sumied, menos lo presentado, por casilla (misma lista de casillas que conta_impuesto_303_regularizacion).
//   · PRO1 · con prorrata (la de Sumied: el % de ERP10 no sale por su API), la cuota deducible es su % provisional, con la base entera; general,
//     todas las recibidas; especial, las que llevan la marca. En el 4T, con la definitiva puesta, la [44] lleva lo del año a la definitiva
//     menos lo deducido (como conta_impuesto_303_prorrata). Mismo redondeo que la base: por recibida, al céntimo, la mitad hacia fuera.
//     El % deducible propio de una recibida (supplier_invoice.vat_deductible_pct) no está en ERP10: si la lleva, sale como diferencia.
//   · CAJ1 · una recibida en criterio de caja (la marca CriterioCaja: su proveedor está acogido): en su trimestre, base y cuota a la [74] y la
//     [75], y nada a la [28]/[29]. Se deduce al pagarla, y ERP10 no da esa fecha (medido 22/12: las 15 marcadas vienen sin pago) ni su 303:
//     cuáles van en caja y lo deducido es lo que dice Sumied, así que aquí el cuadre solo contrasta la marca, la base y la cuota.
// Los importes, en céntimos.
//
// Lo prueba tests/conta/cuadre/erp10Cuadre303.test.ts (datos inventados).

import type { DocCuadre } from './erp10Cuadre.ts'

export type Casillas303 = Record<string, number>

const suma = (c: Casillas303, caja: string, v: number) => { if (v !== 0) c[caja] = (c[caja] ?? 0) + v }

/** Casillas con importe de la liquidación que entran en la regularización (la lista de conta_impuesto_303_regularizacion). */
export const CASILLAS_REGULARIZACION: readonly string[] = [
  '150', '152', '165', '167', '01', '03', '153', '155', '04', '06', '07', '09', '10', '11', '12', '13', '14', '15',
  '156', '158', '168', '170', '16', '18', '19', '21', '22', '24', '25', '26',
  '28', '29', '30', '31', '32', '33', '34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44',
]
const CASILLAS_27 = ['152', '167', '03', '155', '06', '09', '11', '13', '15', '158', '170', '18', '21', '24', '26']
const CASILLAS_45 = ['29', '31', '33', '35', '37', '39', '41', '42', '43', '44']

/**
 * REQ1 · Las casillas del recargo de equivalencia de un tramo de emitida (céntimos; el % en centésimas), o null si no casa. El tipo del
 * recargo sale de recargo ÷ base (al céntimo, o al 0,05 % de la base si es grande), y tiene que ir con el del I.V.A.
 */
export function cajasRecargo(t: { base: number; pct: number; recargo: number }): [string, string] | null {
  if (t.recargo === 0) return null
  const pares: [number, number, [string, string]][] = [[2100, 520, ['22', '24']], [2100, 175, ['156', '158']], [1000, 140, ['19', '21']], [400, 50, ['168', '170']]]
  const tol = Math.max(1, Math.abs(t.base) * 0.0005)
  const dif = (p: number) => Math.abs(Math.abs(t.recargo) - Math.round((Math.abs(t.base) * p) / 10000))
  const mejor = [520, 175, 140, 50].filter((p) => dif(p) <= tol).sort((a, b) => dif(a) - dif(b))[0]
  return pares.find(([iva, re]) => iva === t.pct && re === mejor)?.[2] ?? null
}

const trimestreDe = (fecha: string | null): number | null => {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}/.test(fecha)) return null
  return Math.floor((Number(fecha.slice(5, 7)) - 1) / 3) + 1
}

/** Una ficha de bien de inversión: la factura de compra y su fecha (como conta_impuesto_303_apuntes: misma factura y misma fecha). */
export interface CompraBien { factura: string; fecha: string }

/** UEV1 · NIF con prefijo de dos letras de otro país (no ES), como conta_impuesto_303_apuntes. */
const nifOtroPais = (nif: string | null | undefined) => { const p = (nif ?? '').trim().slice(0, 2).toUpperCase(); return /^[A-Z]{2}$/.test(p) && p !== 'ES' }

/** PRO1 · La prorrata del año, como la dice conta_prorrata_de: general (todas las recibidas) o especial (las marcadas), y sus % (60 = 60 %). */
export interface Prorrata303 { tipo: 'G' | 'E'; provisional: number; definitiva: number | null }

/** El % de una cuota, al céntimo y con la mitad hacia fuera del cero, como round() de la base. */
export const parteDe = (cent: number, pct: number): number => Math.sign(cent) * Math.round((Math.abs(cent) * Math.round(pct * 100)) / 10000)
const conProrrata = (d: DocCuadre, p: Prorrata303 | null): p is Prorrata303 => !!p && (p.tipo === 'G' || d.prorrata === true)

/** La [44] del 4T: las recibidas del año con prorrata, a la definitiva menos lo que se dedujo a la provisional. */
export function regularizacionProrrata(recibidas: readonly DocCuadre[], ejercicio: number, p: Prorrata303 | null, enCaja: (d: DocCuadre) => boolean = () => false): number {
  if (!p || p.definitiva == null) return 0
  const def = p.definitiva
  return recibidas.reduce((s, d) => {
    if (d.ejercicio !== ejercicio || d.fecha?.slice(0, 4) !== String(ejercicio) || !seDeduce(d) || !conProrrata(d, p) || enCaja(d)) return s
    const cuota = d.tramos.reduce((x, t) => x + t.cuota, 0)
    return s + parteDe(cuota, def) - parteDe(cuota, p.provisional)
  }, 0)
}

// Sumied deja fuera del 303 una recibida sin cuota, y una con recargo («recargo»).
// REQ3 · Y una con la marca de recargo aunque no lleve cuota de recargo: es de un minorista en recargo, no se deduce.
// COM1 · Ni la que lleva su I.V.A. al gasto (el grupo 19 de ERP10): o es gasto, o se deduce.
const seDeduce = (d: DocCuadre): boolean => d.tramos.reduce((s, t) => s + t.cuota, 0) !== 0 && !d.tramos.some((t) => t.recargo !== 0) && !d.recargoEq && d.ivaGasto === undefined

// ALT8e (26/12) · 8 y 11 son la 3 y la 7 cuando lo comprado es un bien de inversión, como la 6 lo es de la 1. Medido en las seis que hay (2025): todas
// tienen su ficha de bien, llevan cuota y su total es la base; la 8, de la UE; la 11, también de China. La casilla exacta en un 303 de ERP10, sin ver.
const esIntra = (d: DocCuadre): boolean => d.tipoFactura === 3 || d.tipoFactura === 5 || d.tipoFactura === 8
const esIsp = (d: DocCuadre): boolean => d.tipoFactura === 7 || d.tipoFactura === 11

// COM1 · Esa misma, si es autoliquidada: su I.V.A. se declara igual, y se deducen 0 €.
const soloSeDevenga = (d: DocCuadre): boolean => d.ivaGasto !== undefined && (esIntra(d) || esIsp(d)) && seDeduce({ ...d, ivaGasto: undefined })

/**
 * CAJ1 · Lo que dice Sumied (conta_impuesto_303_desde_libro) de las facturas en criterio de caja: las claves de ERP10 de las que van en caja
 * y lo que se deduce en cada trimestre. Cuáles van en caja depende de lo que llevó cada 303 presentado: se decide una vez, en la base.
 */
export interface Caja303 { claves: ReadonlySet<string>; deducido: ReadonlyMap<number, Casillas303> }
export const SIN_CAJA: Caja303 = { claves: new Set(), deducido: new Map() }

/** CAJ1 · ¿Va en caja? Lo dice Sumied; si ERP10 no la tiene marcada, la diferencia sale en su documento. */
export const enCriterioDeCaja = (d: DocCuadre, caja: Caja303): boolean => caja.claves.has(`${d.ejercicio}/${d.actividad}/${d.numero}`)

/** Las casillas de un trimestre del libro de ERP10, sin la regularización. */
export function casillas303Libro(emitidas: readonly DocCuadre[], recibidas: readonly DocCuadre[], ejercicio: number, trimestre: number, compras: readonly CompraBien[] = [], prorrata: Prorrata303 | null = null, caja: Caja303 = SIN_CAJA): Casillas303 {
  const inversion = (d: DocCuadre) => !!d.factura && compras.some((b) => b.fecha === d.fecha && b.factura === d.factura)
  const c: Casillas303 = {}
  for (const d of emitidas) {
    if (d.ejercicio !== ejercicio || trimestreDe(d.fecha) !== trimestre || d.fecha?.slice(0, 4) !== String(ejercicio)) continue
    for (const t of d.tramos) {
      // REQ1: un tramo con recargo lleva el recargo a su casilla; si no casa, el tramo entero no entra (Sumied: «recargo»).
      const re = cajasRecargo(t)
      if (t.recargo !== 0 && !re) continue
      // UEV1 (21/12) · La venta a la UE (TipoFactura 5), al 0 % y sin cuota: a la [59], solo la base (como conta_impuesto_303_apuntes).
      if (d.tipoFactura === 5 && nifOtroPais(d.nif) && t.pct === 0 && t.cuota === 0 && t.recargo === 0) { suma(c, '59', t.base); continue }
      const cajas = t.pct === 400 ? ['01', '03'] : t.pct === 1000 ? ['04', '06'] : t.pct === 2100 ? ['07', '09'] : t.pct === 0 ? ['150', '152'] : null
      if (!cajas) continue
      suma(c, cajas[0], t.base); suma(c, cajas[1], t.cuota)
      if (re) { suma(c, re[0], t.base); suma(c, re[1], t.recargo) }
    }
  }
  for (const d of recibidas) {
    if (d.ejercicio !== ejercicio || trimestreDe(d.fecha) !== trimestre || d.fecha?.slice(0, 4) !== String(ejercicio)) continue
    // ALT8c (20/12, 303 1T 2026 del 22 en ERP10): un tramo exento (0 % y sin cuota) de una recibida con I.V.A. no suma su base en
    // la [28]: ERP10 da 2.078,14 donde la suma de todas las bases da 2.088,49 (los 1,80 + 8,55 de dos tramos al 0 %).
    const base = d.tramos.reduce((s, t) => s + (t.pct === 0 && t.cuota === 0 ? 0 : t.base), 0), cuota = d.tramos.reduce((s, t) => s + t.cuota, 0)
    if (!seDeduce(d) && !soloSeDevenga(d)) continue
    if (enCriterioDeCaja(d, caja)) { suma(c, '74', base); suma(c, '75', cuota); continue }
    const ded = d.ivaGasto !== undefined ? 0 : conProrrata(d, prorrata) ? parteDe(cuota, prorrata!.provisional) : cuota
    // Un bien de inversión (su ficha lleva esta factura y fecha) va a [30]/[31] (autoliquidado, [38]/[39]) en lugar de [28]/[29] ([36]/[37]).
    const [bb, bc] = inversion(d) ? ['30', '31'] : ['28', '29']
    if (esIsp(d)) { suma(c, '12', base); suma(c, '13', cuota); suma(c, bb, base); suma(c, bc, ded) }
    // ALT8c: el TipoFactura 3 de ERP10 (las de Stripe, de Irlanda) también es intracomunitaria: [10]/[11] y [36]/[37] (303 1T 2026 del 22).
    else if (esIntra(d)) { const [ib, ic] = inversion(d) ? ['38', '39'] : ['36', '37']; suma(c, '10', base); suma(c, '11', cuota); suma(c, ib, base); suma(c, ic, ded) }
    else { suma(c, bb, base); suma(c, bc, ded) }
  }
  for (const k of ['28', '29', '30', '31']) suma(c, k, caja.deducido.get(trimestre)?.[k] ?? 0)   // CAJ1
  return c
}

/** Lo no declarado de los trimestres anteriores presentados: su libro de ERP10 de hoy menos lo presentado (casilla a casilla). */
export function regularizacion303(libroDe: (trimestre: number) => Casillas303, presentados: ReadonlyMap<number, Casillas303>, trimestre: number): Casillas303 {
  const r: Casillas303 = {}
  if (trimestre < 2) return r
  const antes = [...presentados.keys()].filter((q) => q < trimestre)
  for (const caja of CASILLAS_REGULARIZACION) {
    let v = 0
    for (const q of antes) v += (libroDe(q)[caja] ?? 0) - (presentados.get(q)?.[caja] ?? 0)
    if (v !== 0) r[caja] = v
  }
  return r
}

/** Las casillas del trimestre según ERP10: su libro más la regularización, con [27], [45] y [46] como las suma Sumied. */
export function casillas303SegunErp10(emitidas: readonly DocCuadre[], recibidas: readonly DocCuadre[], ejercicio: number, trimestre: number, presentados: ReadonlyMap<number, Casillas303>, compras: readonly CompraBien[] = [], prorrata: Prorrata303 | null = null, caja: Caja303 = SIN_CAJA): Casillas303 {
  const libroDe = (q: number) => casillas303Libro(emitidas, recibidas, ejercicio, q, compras, prorrata, caja)
  const c: Casillas303 = { ...libroDe(trimestre) }
  for (const [k, v] of Object.entries(regularizacion303(libroDe, presentados, trimestre))) suma(c, k, v)
  if (trimestre === 4) suma(c, '44', regularizacionProrrata(recibidas, ejercicio, prorrata, (d) => enCriterioDeCaja(d, caja)))
  return conTotales303(c)
}

/** Añade [27], [45] y [46] (= [27] − [45]) a unas casillas. */
export function conTotales303(c: Casillas303): Casillas303 {
  const v27 = CASILLAS_27.reduce((s, k) => s + (c[k] ?? 0), 0)
  const v45 = CASILLAS_45.reduce((s, k) => s + (c[k] ?? 0), 0)
  return { ...c, '27': v27, '45': v45, '46': v27 - v45 }
}

/** Euros (lo que devuelve la base) a céntimos enteros. */
export const eurosACentimos = (x: unknown): number => Math.round(Number(x ?? 0) * 100)
