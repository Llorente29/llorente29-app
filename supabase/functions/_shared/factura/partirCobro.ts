// supabase/functions/_shared/factura/partirCobro.ts
//
// A09 (Julio, 02/12) · PARTIR UN COBRO EN VARIAS LÍNEAS, COMO LAS FACTURA CEGID. Un cobro del banco que paga varios servicios
// del mismo cliente (la transferencia de 69,10 € que paga «Asesoría Emprendimiento» 50,00 con retención, «Vigilancia de
// notificaciones» 10,00 y dos «Recargo por cobro devuelto» de 1,6529) se parte en líneas, cada una con su concepto, su
// cantidad, su precio (hasta 4 decimales) y si lleva la retención del 15 %. Puro: lo usan la pantalla («Facturar el mes ›
// Resolver lo pendiente»), el plan del cobro (cegidBanco.ts) y la revisión (r22/iva.ts); la base lo vuelve a calcular igual
// (_conta_cifras_como_cegid, la 20261202T1700) antes de guardar y de emitir.
//
// CÓMO CALCULA CEGID (medido en las 8 facturas de 2026 de un cliente de la autónoma, 02/12):
//   · el importe de cada línea es cantidad × precio; en la factura se ENSEÑA redondeado a 2 decimales (3,3058 → 3,31);
//   · la base imponible es la suma SIN redondear de las líneas, redondeada al final (63,3058 → 63,31);
//   · el IVA, el 21 % de esa suma sin redondear, redondeado al final (13,294218 → 13,29), no la suma del IVA de cada línea
//     redondeada (que da 13,30 y la factura 69,11);
//   · la retención, el 15 % de la base de cada línea que la lleva (50,00 → 7,50);
//   · total = base + IVA − retención (69,10).
// Una factura cuyas líneas son todas céntimos exactos (lo de siempre: precios de 2 decimales y cantidad entera) sale como
// hasta hoy: el IVA línea a línea (R23r, r22/iva.ts). Así no cambia ninguna factura que hoy ya cuadra (medido el 02/12 en
// noviembre de QBO y de la autónoma: con el IVA sobre la suma cambiaría una de QBO, Vemporti; con esta regla, ninguna).
// Lo prueba tests/unit/modules/conta/a09/partirCobro.test.ts (con las 8 facturas).

/** El IVA y la retención con los que se parte: el 21 % general y el 15 % de un profesional (RETENCION_PCT de cegidMandar.ts). */
export const IVA_PARTIR = 21
export const RETENCION_PARTIR = 15
/** Como mucho 9 líneas por cobro (conta_banco_decision_linea.n, de 1 a 9). */
export const MAX_LINEAS = 9

export interface LineaPartida {
  /** El concepto de Cegid de la línea (00026, 0023…). */
  concepto: string
  /** El texto de la línea («Asesoría Emprendimiento»), o null: el nombre del concepto. */
  texto: string | null
  /** Cuántas: 1, 2… (hasta 3 decimales). */
  cantidad: number
  /** El precio de una, sin IVA, en euros, hasta 4 decimales (1,6529). */
  precio: number
  /** Si lleva la retención del 15 % (solo en una empresa que retiene). */
  retencion: boolean
}

export interface LineaCifrada extends LineaPartida {
  /** cantidad × precio, en diezmillonésimas de euro (sin redondear: 3,3058 € = 33.058.000). */
  exacta: bigint
  /** El importe de la línea, redondeado a céntimos: lo que se enseña (3,31 €). */
  importeCent: number
  /** El IVA que le toca a la línea (su parte del de la factura: la suma da el de la factura). */
  ivaCent: number
  retencionCent: number
  /** importe + IVA − retención de la línea: la suma de todas es lo cobrado. */
  totalCent: number
}

export type Cifras =
  | { ok: true; lineas: LineaCifrada[]; baseCent: number; ivaCent: number; retencionCent: number; totalCent: number
      /** Alguna línea no es de céntimos exactos: base e IVA sobre la suma sin redondear, como Cegid. */
      comoCegid: boolean }
  | { ok: false; frase: string }

/** Diezmillonésimas de euro por céntimo. */
const POR_CENT = 100_000n
const redondear = (x: bigint, d: bigint): bigint => (x >= 0n ? (x + d / 2n) / d : -((-x + d / 2n) / d))

/** Un precio con hasta 4 decimales, en diezmilésimas de euro; null si no lo es (o es 0 o menos). */
export function precioEnDiezmilesimas(p: number): bigint | null {
  if (!Number.isFinite(p) || p <= 0) return null
  const x = Math.round(p * 10_000)
  if (Math.abs(x - p * 10_000) > 1e-6 * Math.max(1, p * 10_000)) return null
  return BigInt(x)
}
/** SBE1 · cantidad × precio redondeado a céntimos, con enteros, como la base (2048,595 × 1 = 2.048,60; con decimales daría 2.048,59). */
export const importeCentDe = (cantidad: number, precio: number): number =>
  Number(redondear(BigInt(Math.round(cantidad * 1000)) * BigInt(Math.round(precio * 10_000)), POR_CENT))
/** Una cantidad con hasta 3 decimales, en milésimas; null si no lo es (o es 0 o menos). */
export function cantidadEnMilesimas(q: number): bigint | null {
  if (!Number.isFinite(q) || q <= 0) return null
  const x = Math.round(q * 1000)
  if (Math.abs(x - q * 1000) > 1e-6 * Math.max(1, q * 1000)) return null
  return BigInt(x)
}

const eur = (c: number) => `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' } as Intl.NumberFormatOptions).format(c / 100)} €`

/**
 * Las cifras de una factura partida en líneas, como Cegid: el importe de cada línea, la base, el IVA, la retención y el total;
 * y el reparto del IVA por línea (la suma da el de la factura). `retiene`: si la empresa factura con retención.
 */
export function cifrasDeLineas(ls: readonly LineaPartida[], retiene: boolean, ivaPct = IVA_PARTIR, retPct = RETENCION_PARTIR): Cifras {
  if (!ls.length) return { ok: false, frase: 'Falta al menos una línea.' }
  if (ls.length > MAX_LINEAS) return { ok: false, frase: `Como mucho ${MAX_LINEAS} líneas.` }
  const xs: { l: LineaPartida; exacta: bigint }[] = []
  for (const [i, l] of ls.entries()) {
    const n = i + 1
    if (!/^[0-9A-Z]{1,5}$/.test(String(l.concepto ?? '').trim().toUpperCase())) return { ok: false, frase: `La línea ${n}: elige su concepto.` }
    const q = cantidadEnMilesimas(l.cantidad)
    if (q === null) return { ok: false, frase: `La línea ${n}: la cantidad tiene que ser más de 0, con 3 decimales como mucho.` }
    const p = precioEnDiezmilesimas(l.precio)
    if (p === null) return { ok: false, frase: `La línea ${n}: el precio tiene que ser más de 0, con 4 decimales como mucho.` }
    if (l.retencion && !retiene) return { ok: false, frase: `La línea ${n} lleva retención y esta empresa no factura con retención.` }
    xs.push({ l, exacta: q * p })
  }
  const pct = BigInt(ivaPct)
  const comoCegid = xs.some((x) => x.exacta % POR_CENT !== 0n)
  const importes = xs.map((x) => Number(redondear(x.exacta, POR_CENT)))
  // La base: la suma sin redondear, redondeada al final (Cegid). Con céntimos exactos, es la suma de los importes.
  const suma = xs.reduce((t, x) => t + x.exacta, 0n)
  const baseCent = Number(redondear(suma, POR_CENT))
  if (baseCent !== importes.reduce((t, x) => t + x, 0)) {
    return { ok: false, frase: `Las líneas, redondeadas, suman ${eur(importes.reduce((t, x) => t + x, 0))} y la base sin redondear da ${eur(baseCent)}: cambia un precio para que coincidan.` }
  }
  // El IVA de cada línea: con céntimos exactos, el suyo redondeado (R23r); como Cegid, el de la factura repartido.
  let ivas = xs.map((x, i) => (comoCegid ? Number(redondear(x.exacta * pct, POR_CENT * 100n)) : Math.round((importes[i] * ivaPct) / 100)))
  const ivaCent = comoCegid ? Number(redondear(suma * pct, POR_CENT * 100n)) : ivas.reduce((t, x) => t + x, 0)
  let falta = ivaCent - ivas.reduce((t, x) => t + x, 0)
  if (falta) {
    // El céntimo que falta o sobra, a la línea más grande (y así), para que la suma sea la de la factura.
    const orden = xs.map((_, i) => i).sort((a, b) => (xs[b].exacta > xs[a].exacta ? 1 : xs[b].exacta < xs[a].exacta ? -1 : a - b))
    ivas = [...ivas]
    for (let k = 0; falta !== 0 && k < 100; k++) { const i = orden[k % orden.length]; const s = falta > 0 ? 1 : -1; ivas[i] += s; falta -= s }
  }
  // La retención, la de cada línea que la lleva: el 15 % de su importe, redondeado en la línea (como _conta_venta_cifras).
  const rets = xs.map((x, i) => (x.l.retencion ? Math.round((importes[i] * retPct) / 100) : 0))
  const retencionCent = rets.reduce((t, x) => t + x, 0)
  const lineas: LineaCifrada[] = xs.map((x, i) => ({ ...x.l, concepto: x.l.concepto.trim().toUpperCase(), exacta: x.exacta, importeCent: importes[i], ivaCent: ivas[i],
    retencionCent: rets[i], totalCent: importes[i] + ivas[i] - rets[i] }))
  return { ok: true, lineas, baseCent, ivaCent, retencionCent, totalCent: baseCent + ivaCent - retencionCent, comoCegid }
}

/**
 * SBE1 (25/12) · Un cobro que no sale con ninguna base de céntimos al 21 % (72,40 €: 59,83 da 72,39 y 59,84 da 72,41), en UNA
 * línea como la factura Cegid: el precio, lo cobrado entre 1,21 con 4 decimales (59,8347); la base, ese precio redondeado (59,83);
 * y el IVA, el 21 % del precio sin redondear (12,57). Si por el redondeo a 4 decimales no diera lo cobrado, el precio de al lado
 * que sí lo da. null: ninguno. Solo para un cobro sin base exacta (baseDelCobro de cegidMandar.ts da null).
 */
export function lineaSinBaseExacta(totalCent: number): { precio: number; baseCent: number; ivaCent: number } | null {
  if (!Number.isInteger(totalCent) || totalCent <= 0) return null
  const cerca = Math.round((totalCent * 10_000) / (100 + IVA_PARTIR))
  const precio = precioQueCuadra(cerca / 10_000, [], totalCent)
  if (precio === null || precio <= 0) return null
  const baseCent = Number(redondear(BigInt(Math.round(precio * 10_000)) * 1000n, POR_CENT))
  return baseCent > 0 ? { precio, baseCent, ivaCent: totalCent - baseCent } : null
}

/**
 * SBE1 · El precio (hasta 4 decimales, cantidad 1) más cercano al `suyo` con el que la factura ENTERA da lo cobrado: junto a las
 * demás líneas al 21 % (`otras`, su importe sin redondear en diezmillonésimas de euro), la base redondeada es la suma de las bases y
 * base + 21 % sobre la suma sin redondear = `totalCent`; lo mismo que comprueba conta_qbo_emitir. Solo se mueve el precio sin IVA, y
 * por céntimos: lo cobrado y las demás líneas no cambian. null: ninguno a (nº de líneas + 1) céntimos.
 */
export function precioQueCuadra(suyo: number, otras: readonly bigint[], totalCent: number): number | null {
  const cerca = Math.round(suyo * 10_000)
  const suma = otras.reduce((t, x) => t + x, 0n)
  const bases = otras.reduce((t, x) => t + redondear(x, POR_CENT), 0n)
  const da = (x: number): boolean => {
    // Con otras líneas, ni medio céntimo justo (59,8350: cada programa podría redondearlo para un lado) ni céntimos exactos (59,8400:
    // el IVA de la factura volvería a ir línea a línea y ya no sería esta cuenta).
    if (x <= 0 || (otras.length > 0 && x % 50 === 0)) return false
    const mio = BigInt(x) * 1000n, todo = suma + mio
    const base = redondear(todo, POR_CENT)
    return base === bases + redondear(mio, POR_CENT) && base + redondear(todo * BigInt(IVA_PARTIR), POR_CENT * 100n) === BigInt(totalCent)
  }
  for (let d = 0; d <= 100 * (otras.length + 1); d++) for (const x of [cerca + d, cerca - d]) if (da(x)) return x / 10_000
  return null
}

/** Si las líneas dan exactamente lo cobrado; si no, la frase que lo dice. */
export function comprobarReparto(ls: readonly LineaPartida[], cobroCent: number, retiene: boolean): Cifras & { cuadra: boolean; frase: string } {
  const c = cifrasDeLineas(ls, retiene)
  if (!c.ok) return { ...c, cuadra: false }
  const d = c.totalCent - cobroCent
  return { ...c, cuadra: d === 0,
    frase: d === 0 ? `Base ${eur(c.baseCent)} + IVA ${eur(c.ivaCent)}${c.retencionCent ? ` − retención ${eur(c.retencionCent)}` : ''} = ${eur(c.totalCent)}: lo cobrado.`
      : `Base ${eur(c.baseCent)} + IVA ${eur(c.ivaCent)}${c.retencionCent ? ` − retención ${eur(c.retencionCent)}` : ''} = ${eur(c.totalCent)}, y se cobraron ${eur(cobroCent)}: ${d > 0 ? 'sobran' : 'faltan'} ${eur(Math.abs(d))}.` }
}

/** Una factura de Cegid leída (conta_cegid_factura), lo que hace falta para proponer cómo partir. */
export interface FacturaCegidParaPartir {
  ejercicio: number; serie: string; codigo: number; cliente: number | null; fecha: number | null; total: number | null
  lineas: readonly Record<string, unknown>[] | null
}
export interface PropuestaPartir {
  /** «1/519». */
  factura: string
  /** «octubre»: el mes de la factura, en palabras de la calle. */
  mes: string
  lineas: LineaPartida[]
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** El texto de una línea de Cegid en formato normal: «Asesoria Emprendimiento» tal cual; «VIGILANCIA DE NOTIFICACIONES» → «Vigilancia de notificaciones». */
export function textoDeLineaCegid(t: string): string {
  const s = t.replace(/\s+/g, ' ').trim()
  if (s !== s.toUpperCase()) return s
  const m = s.toLowerCase()
  return m.charAt(0).toUpperCase() + m.slice(1)
}

/**
 * La propuesta para partir un cobro: la ÚLTIMA factura de 2026 del cliente en Cegid, si su total es el del cobro; con sus
 * mismas líneas (concepto, texto, cantidad, precio y retención). Si su total no es el del cobro, o sus líneas no dan su
 * total con el cálculo de Cegid, ninguna (null): se reparte a mano.
 */
export function propuestaDeSuFactura(facturas: readonly FacturaCegidParaPartir[], cliente: number, cobroCent: number, retiene: boolean, anio = 2026): PropuestaPartir | null {
  const suyas = facturas.filter((f) => f.cliente === cliente && Number(f.ejercicio) === anio && f.fecha != null && Math.floor(Number(f.fecha) / 10000) === anio)
    .sort((a, b) => Number(b.fecha) - Number(a.fecha) || b.codigo - a.codigo)
  const f = suyas[0]
  if (!f || f.total == null || Math.round(Number(f.total) * 100) !== cobroCent) return null
  const lineas: LineaPartida[] = []
  for (const l of f.lineas ?? []) {
    const concepto = String(l.codigoConcepto ?? '').trim()
    const cantidad = Number(l.cantidad ?? 0), precio = Number(l.importe ?? 0)
    if (!concepto || !(cantidad > 0) || !(precio > 0)) continue
    const titulo = String(l.tituloConcepto ?? l.texto ?? '').trim()
    lineas.push({ concepto, texto: titulo ? textoDeLineaCegid(titulo) : null, cantidad, precio, retencion: l.llevaRetencion === true })
  }
  if (!lineas.length || lineas.length > MAX_LINEAS) return null
  const c = comprobarReparto(lineas, cobroCent, retiene)
  if (!c.cuadra) return null
  const m = String(f.fecha)
  return { factura: `${String(f.serie).trim() || '1'}/${f.codigo}`, mes: MESES[Number(m.slice(4, 6)) - 1] ?? m.slice(4, 6), lineas }
}

/** El precio para enseñarlo: con 2 decimales y, si los tiene, hasta 4 (1,6529). */
export const precioEnPalabras = (p: number): string =>
  `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: 'always' } as Intl.NumberFormatOptions).format(p)} €`

/** Un número escrito a la española («1,6529», «1.234,50»); NaN si no lo es. Lo usa «Repartir a mano». */
export const numeroEscrito = (t: string): number => {
  const s = t.trim().replace(/\s|€/g, '')
  if (!s) return NaN
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) ? n : NaN
}
