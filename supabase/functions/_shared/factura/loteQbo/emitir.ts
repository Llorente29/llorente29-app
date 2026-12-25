// src/modules/conta/gestoria/r23/emitir.ts
//
// R23 · PR 3 · De la revisión de QBO (R22) a lo que se emite. Puro: sin base ni pantalla.
//   · El texto añadido de una línea (R22g, «Corregir» › «Añadir un texto») ya viene en la fila detrás del mes
//     («… · octubre 2026 · <texto>»): la línea emitida lo lleva tal cual.
//   · Cada factura de la revisión con líneas sale como una factura de Sumied: su cliente (el código de Cegid), sus cobros
//     (las líneas mandadas que se facturan) y sus líneas, las mismas filas que ve QBO en el PDF (cada servicio con su mes;
//     la gestión laboral, un trabajador por línea), con su base y su IVA al 21 %.
//   · R23r (30/11, decisión de Julio) · El IVA de cada línea es el de la revisión (Borrador.ivaFilas, r22/iva.ts): su
//     base por el tipo, redondeada en cada línea; la cuota de la factura y la 477 del asiento son su suma. Ya no se reparte
//     ningún céntimo: con ese cálculo la factura da lo cobrado, y si no lo diera la revisión no la enseña.
//   · R23d · Los SUPLIDOS (lo que QBO paga por el cliente: notaría, registro…) van en la factura, en su línea «Suplidos»,
//     sin IVA y fuera de la base, como en la revisión (R22e): base + IVA + suplidos = lo cobrado, al céntimo. En el asiento,
//     cada uno al haber de la 521 del cliente (cuentaDeSuplido: la única, la que cuadra con su saldo, la que se elija en
//     pantalla o una nueva de la 5210 «Suplidos <cliente>»; nunca la genérica 52100000 sin que alguien la elija).
//   · A03 · La RETENCIÓN (la autónoma, persona física): cada línea lleva la suya (retencion_cent, el 15 % de su base
//     redondeado en la línea, como la revisión: Borrador.lineas[].retencionCent) y la factura da base + IVA − retención = lo
//     cobrado. Su factura es igual que la de QBO (Julio, 01/12, 21:42): la laboral, en su grupo y un trabajador por línea;
//     cada trabajador lleva la retención de su línea (la de un cobro partido entre varios, el 15 % de su parte, y la suma
//     tiene que ser la de la factura). Con suplidos, queda FUERA con su porqué. El servidor (conta_qbo_emitir) lo vuelve a
//     comprobar y solo la admite en la empresa que retiene. El servidor comprueba también que lo emitido + lo de fuera da el
//     visto bueno de QBO.
//   · A09 · Una línea partida como Cegid (un cobro del banco repartido): con su cantidad y su precio de 4 decimales; el IVA de su
//     factura, el de la revisión (r22/iva.ts, como Cegid: sobre la suma sin redondear). conta_qbo_emitir lo vuelve a comprobar.

import type { Borrador, NoCuadra } from './borradores.ts'
import { exactaDe } from './lineas.ts'
import { euros } from '../facturarMes.ts'
import { RETENCION_PCT } from '../../cegidMandar.ts'

export interface LineaAEmitir { concepto: string; base_cent: number; iva_cent: number; /** A03 · La retención de la línea (persona física); sin ella, no va. */ retencion_cent?: number
  /**
   * A09 · Una línea partida como Cegid: su cantidad y su precio (hasta 4 decimales); base_cent = cantidad × precio redondeado.
   * Con alguna así, el IVA de la factura va sobre la suma sin redondear (conta_qbo_emitir lo comprueba igual). Sin ellas, 1 × base.
   */
  cantidad?: number; precio?: number }
export interface SuplidoAEmitir { frase: string; cent: number }
export interface FacturaAEmitir { cliente: number; cobros: string[]; lineas: LineaAEmitir[]; suplidos: SuplidoAEmitir[]; total_cent: number; nombre: string }
export interface FacturaFuera { cliente: number; nombre: string; total_cent: number; porque: string }
export interface LoteAEmitir { facturas: FacturaAEmitir[]; fuera: FacturaFuera[]; totalCent: number }

const conMes = (nombre: string, mes: string | null) => (mes ? `${nombre} · ${mes}` : nombre)

/** A09 · La cantidad y el precio, si no es el de siempre (SBE1: también en un trabajador). */
const precioDe = (x: { cantidad: number; precioCent: number }) => (exactaDe(x) ? { cantidad: x.cantidad, precio: Math.round(x.precioCent * 100) / 10_000 } : {})

/** Las líneas de una factura, como sus filas en el PDF de QBO, con su base (sin IVA todavía) y, A03, su retención. */
function lineasDe(f: Borrador): Omit<LineaAEmitir, 'iva_cent'>[] {
  const ls: Omit<LineaAEmitir, 'iva_cent'>[] = []
  const ret = new Map(f.lineas.map((l) => [l.gcCobroId, l.retencionCent ?? 0]))
  // A03 · La de una fila: la de su línea; un trabajador de una línea partida en varios, el 15 % de su parte (la suma la
  // comprueba loteAEmitir contra la de la factura).
  const conRet = (clave: string | undefined, base: number, partida: boolean) => {
    const r = clave ? ret.get(clave) ?? 0 : 0
    if (!r) return {}
    return { retencion_cent: partida ? Math.round((base * RETENCION_PCT) / 100) : r }
  }
  for (const a of f.filas) {
    const x = a.fila
    // A09 · Con su cantidad y su precio si va partida como Cegid (2 × 1,6529 €).
    if (x.tipo === 'linea') ls.push({ concepto: conMes(x.nombre, x.mes), base_cent: x.importeCent, ...conRet(a.claves[0], x.importeCent, a.claves.length !== 1),
      ...precioDe(x) })
    else x.trabajadores.forEach((t, i) => ls.push({ concepto: `${conMes(x.nombre, x.mes)} · ${t.nombre}`, base_cent: t.importeCent,
      ...conRet(a.claves[i], t.importeCent, (a.partidas?.[a.claves[i]] ?? 1) > 1), ...precioDe(t) }))
  }
  return ls
}

/** Lo que se emite de una serie: las facturas de la revisión con líneas, y lo que queda fuera con su porqué. */
/** `noCuadran`, los de la revisión: los que salen aparte de la factura de su cliente (SBE1) se dicen fuera, con su porqué. */
export function loteAEmitir(facturas: readonly Borrador[], noCuadran: readonly NoCuadra[] = []): LoteAEmitir {
  const aparte = noCuadran.filter((x) => x.aparte)
  const lote: LoteAEmitir = { facturas: [],
    fuera: aparte.map((x) => ({ cliente: x.cliente, nombre: x.nombre ?? `Cliente ${x.cliente} de Cegid`, total_cent: x.mandadoCent, porque: x.porque })), totalCent: 0 }
  for (const f of facturas) {
    if (!f.lineas.length) continue
    const fuera = (porque: string) => lote.fuera.push({ cliente: f.cliente.codigo, nombre: f.cliente.nombre, total_cent: f.totalCent, porque })
    // A03 · Con retención y suplidos, no se adivina cómo repartirla.
    if (f.retencion && f.suplidos.length) { fuera('Lleva retención y suplidos: aún no se emite así.'); continue }
    const ls = lineasDe(f)
    const retCent = ls.reduce((t, l) => t + (l.retencion_cent ?? 0), 0)
    if (retCent !== (f.retencion?.cent ?? 0)) { fuera(`Sus líneas suman ${euros(retCent)} de retención y la factura ${euros(f.retencion?.cent ?? 0)}: míralo en la revisión.`); continue }
    const base = ls.reduce((s, l) => s + l.base_cent, 0)
    if (base !== f.baseCent) { fuera(`Sus líneas suman ${euros(base)} de base y la factura ${euros(f.baseCent)}: míralo en la revisión.`); continue }
    const suplidos = f.suplidos.map((x) => ({ frase: x.frase, cent: x.cent }))
    const supCent = suplidos.reduce((t, x) => t + x.cent, 0)
    // R23r · La cuota de cada línea es la de la revisión (iva.ts, línea a línea): la misma que sale en el PDF.
    const iva = f.ivaFilas
    if (iva.length !== ls.length || base + iva.reduce((t, x) => t + x, 0) - retCent + supCent !== f.totalCent) {
      fuera('El IVA de sus líneas no da lo cobrado: míralo en la revisión.'); continue
    }
    lote.facturas.push({ cliente: f.cliente.codigo, nombre: f.cliente.nombre, cobros: f.lineas.map((l) => l.gcCobroId),
      lineas: ls.map((l, i) => ({ ...l, iva_cent: iva[i] })), suplidos, total_cent: f.totalCent })
    lote.totalCent += f.totalCent
  }
  return lote
}

/** Una 521 del cliente, con su saldo (deudor: positivo), como la lee conta_qbo_cuentas_suplido. */
export interface Cuenta521 { id: string; code: string; name: string; saldo_cent: number }
export type CuentaDeSuplido =
  | { tipo: 'esta'; cuenta: Cuenta521; porque: string }
  | { tipo: 'elegir'; cuentas: Cuenta521[] }
  | { tipo: 'abrir' }

/**
 * R23d · A qué 521 va un suplido, igual que lo decide la base (_conta_qbo_cuenta_suplido). Las 521 del cliente son las que
 * llevan su nombre, nunca la genérica 52100000. Una sola: ésa. Varias: la que tiene el saldo deudor igual al suplido; si no
 * hay exactamente una, hay que elegir. Ninguna: se abre la siguiente libre de la 5210 con «Suplidos <cliente>».
 */
export function cuentaDeSuplido(cuentas: readonly Cuenta521[], cent: number): CuentaDeSuplido {
  const suyas = cuentas.filter((c) => c.code !== '52100000')
  if (suyas.length === 1) return { tipo: 'esta', cuenta: suyas[0], porque: 'la 521 del cliente' }
  if (suyas.length > 1) {
    const cuadran = suyas.filter((c) => c.saldo_cent === cent)
    if (cuadran.length === 1) return { tipo: 'esta', cuenta: cuadran[0], porque: `su saldo deudor (${euros(cent)}) cuadra con el suplido` }
    return { tipo: 'elegir', cuentas: suyas }
  }
  return { tipo: 'abrir' }
}

/** Un apunte del asiento de una factura emitida. */
export interface Apunte { cuenta: string; debe: number; haber: number }
/**
 * R23d · El asiento de una factura emitida, como lo hace la base (conta_venta_emitir) y como lo hacía QBO: la 430 del
 * cliente al debe por el total; la 705 al haber por la base; la 477 al haber por el IVA; y cada suplido al haber de su 521.
 * A03 · Con retención, la 473 al debe por ella.
 */
export function asientoDe(f: FacturaAEmitir, cuentas: { c430: string; c705: string; c477: string; c521: readonly string[]; c473?: string }): Apunte[] {
  const base = f.lineas.reduce((t, l) => t + l.base_cent, 0), iva = f.lineas.reduce((t, l) => t + l.iva_cent, 0)
  const ret = f.lineas.reduce((t, l) => t + (l.retencion_cent ?? 0), 0)
  const ap: Apunte[] = [{ cuenta: cuentas.c430, debe: f.total_cent, haber: 0 }, { cuenta: cuentas.c705, debe: 0, haber: base }, { cuenta: cuentas.c477, debe: 0, haber: iva }]
  // A03 · La retención que le hace el cliente es un pago a cuenta suyo: la 473 al debe (conta_venta_emitir: la primera 473).
  if (ret) ap.splice(1, 0, { cuenta: cuentas.c473 ?? '47300000', debe: ret, haber: 0 })
  f.suplidos.forEach((x, i) => ap.push({ cuenta: cuentas.c521[i], debe: 0, haber: x.cent }))
  return ap
}
