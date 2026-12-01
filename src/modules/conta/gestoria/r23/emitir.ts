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
//   · Lo que aún no se puede emitir queda FUERA, con su porqué: la retención. El servidor comprueba que lo emitido + lo de
//     fuera da el visto bueno de QBO.

import type { Borrador } from '@/modules/conta/gestoria/r22/borradores'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'

export interface LineaAEmitir { concepto: string; base_cent: number; iva_cent: number }
export interface SuplidoAEmitir { frase: string; cent: number }
export interface FacturaAEmitir { cliente: number; cobros: string[]; lineas: LineaAEmitir[]; suplidos: SuplidoAEmitir[]; total_cent: number; nombre: string }
export interface FacturaFuera { cliente: number; nombre: string; total_cent: number; porque: string }
export interface LoteAEmitir { facturas: FacturaAEmitir[]; fuera: FacturaFuera[]; totalCent: number }

const conMes = (nombre: string, mes: string | null) => (mes ? `${nombre} · ${mes}` : nombre)

/** Las líneas de una factura, como sus filas en el PDF de QBO, con su base (sin IVA todavía). */
function lineasDe(f: Borrador): { concepto: string; base_cent: number }[] {
  const ls: { concepto: string; base_cent: number }[] = []
  for (const a of f.filas) {
    const x = a.fila
    if (x.tipo === 'linea') ls.push({ concepto: conMes(x.nombre, x.mes), base_cent: x.importeCent })
    else for (const t of x.trabajadores) ls.push({ concepto: `${conMes(x.nombre, x.mes)} · ${t.nombre}`, base_cent: t.importeCent })
  }
  return ls
}

/** Lo que se emite de una serie: las facturas de la revisión con líneas, y lo que queda fuera con su porqué. */
export function loteAEmitir(facturas: readonly Borrador[]): LoteAEmitir {
  const lote: LoteAEmitir = { facturas: [], fuera: [], totalCent: 0 }
  for (const f of facturas) {
    if (!f.lineas.length) continue
    const fuera = (porque: string) => lote.fuera.push({ cliente: f.cliente.codigo, nombre: f.cliente.nombre, total_cent: f.totalCent, porque })
    if (f.retencion) { fuera('Lleva retención: aún no se emite desde aquí.'); continue }
    const ls = lineasDe(f)
    const base = ls.reduce((s, l) => s + l.base_cent, 0)
    if (base !== f.baseCent) { fuera(`Sus líneas suman ${euros(base)} de base y la factura ${euros(f.baseCent)}: míralo en la revisión.`); continue }
    const suplidos = f.suplidos.map((x) => ({ frase: x.frase, cent: x.cent }))
    const supCent = suplidos.reduce((t, x) => t + x.cent, 0)
    // R23r · La cuota de cada línea es la de la revisión (iva.ts, línea a línea): la misma que sale en el PDF.
    const iva = f.ivaFilas
    if (iva.length !== ls.length || base + iva.reduce((t, x) => t + x, 0) + supCent !== f.totalCent) {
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
 */
export function asientoDe(f: FacturaAEmitir, cuentas: { c430: string; c705: string; c477: string; c521: readonly string[] }): Apunte[] {
  const base = f.lineas.reduce((t, l) => t + l.base_cent, 0), iva = f.lineas.reduce((t, l) => t + l.iva_cent, 0)
  const ap: Apunte[] = [{ cuenta: cuentas.c430, debe: f.total_cent, haber: 0 }, { cuenta: cuentas.c705, debe: 0, haber: base }, { cuenta: cuentas.c477, debe: 0, haber: iva }]
  f.suplidos.forEach((x, i) => ap.push({ cuenta: cuentas.c521[i], debe: 0, haber: x.cent }))
  return ap
}
