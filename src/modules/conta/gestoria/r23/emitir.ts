// src/modules/conta/gestoria/r23/emitir.ts
//
// R23 · PR 3 · De la revisión de QBO (R22) a lo que se emite. Puro: sin base ni pantalla.
//   · Cada factura de la revisión con líneas sale como una factura de Sumied: su cliente (el código de Cegid), sus cobros
//     (las líneas mandadas que se facturan) y sus líneas, las mismas filas que ve QBO en el PDF (cada servicio con su mes;
//     la gestión laboral, un trabajador por línea), con su base y su IVA al 21 %.
//   · El IVA de cada línea es el 21 % de su base, redondeado; la diferencia de céntimos con lo cobrado (cada cobro lleva su
//     IVA ya redondeado) se reparte de céntimo en céntimo, empezando por la línea más grande. Así la factura da
//     exactamente lo cobrado. Si para eso una línea tuviera que moverse más de un céntimo, no se emite y se dice.
//   · Lo que aún no se puede emitir queda FUERA, con su porqué: los suplidos (Sumied aún no los emite en una factura) y la
//     retención. El servidor comprueba que lo emitido + lo de fuera da el visto bueno de QBO.

import type { Borrador } from '@/modules/conta/gestoria/r22/borradores'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'

export interface LineaAEmitir { concepto: string; base_cent: number; iva_cent: number }
export interface FacturaAEmitir { cliente: number; cobros: string[]; lineas: LineaAEmitir[]; total_cent: number; nombre: string }
export interface FacturaFuera { cliente: number; nombre: string; total_cent: number; porque: string }
export interface LoteAEmitir { facturas: FacturaAEmitir[]; fuera: FacturaFuera[]; totalCent: number }

const IVA = 0.21
const conMes = (nombre: string, mes: string | null) => (mes ? `${nombre} · ${mes}` : nombre)

/**
 * R22g («Añadir un texto», de la sesión R, sin fusionar el 29/11): el texto libre de una línea, que «Corregir» guarda en
 * conta_factura_correccion (tipo 'servicio', campo texto) y sale en la factura. Lectura preparada: si la fila lo trae
 * (`texto`), va en la línea emitida detrás del servicio y su mes, igual que en la revisión. Hoy ninguna fila lo trae.
 */
const textoDe = (x: object): string | null => {
  const t = (x as { texto?: unknown }).texto
  return typeof t === 'string' && t.trim() ? t.trim() : null
}
const conTexto = (concepto: string, x: object) => { const t = textoDe(x); return t ? `${concepto} · ${t}` : concepto }

/** Las líneas de una factura, como sus filas en el PDF de QBO, con su base (sin IVA todavía). */
function lineasDe(f: Borrador): { concepto: string; base_cent: number }[] {
  const ls: { concepto: string; base_cent: number }[] = []
  for (const a of f.filas) {
    const x = a.fila
    if (x.tipo === 'linea') ls.push({ concepto: conTexto(conMes(x.nombre, x.mes), x), base_cent: x.importeCent })
    else for (const t of x.trabajadores) ls.push({ concepto: `${conMes(x.nombre, x.mes)} · ${t.nombre}`, base_cent: t.importeCent })
  }
  return ls
}

/** El IVA de cada línea, de modo que la suma dé exactamente `ivaCent`; null si una línea tendría que moverse más de 1 céntimo. */
export function repartirIva(bases: readonly number[], ivaCent: number): number[] | null {
  const iva = bases.map((b) => Math.round(b * IVA))
  let resto = ivaCent - iva.reduce((s, x) => s + x, 0)
  if (Math.abs(resto) > bases.length) return null
  const orden = bases.map((b, i) => ({ b, i })).sort((x, y) => y.b - x.b || x.i - y.i).map((x) => x.i)
  for (const i of orden) {
    if (resto === 0) break
    const paso = resto > 0 ? 1 : -1
    iva[i] += paso; resto -= paso
  }
  return resto === 0 ? iva : null
}

/** Lo que se emite de una serie: las facturas de la revisión con líneas, y lo que queda fuera con su porqué. */
export function loteAEmitir(facturas: readonly Borrador[]): LoteAEmitir {
  const lote: LoteAEmitir = { facturas: [], fuera: [], totalCent: 0 }
  for (const f of facturas) {
    if (!f.lineas.length) continue
    const fuera = (porque: string) => lote.fuera.push({ cliente: f.cliente.codigo, nombre: f.cliente.nombre, total_cent: f.totalCent, porque })
    if (f.suplidos.length) { fuera('Lleva suplidos: Sumied aún no los emite en una factura.'); continue }
    if (f.retencion) { fuera('Lleva retención: aún no se emite desde aquí.'); continue }
    const ls = lineasDe(f)
    const base = ls.reduce((s, l) => s + l.base_cent, 0)
    if (base !== f.baseCent) { fuera(`Sus líneas suman ${euros(base)} de base y la factura ${euros(f.baseCent)}: míralo en la revisión.`); continue }
    const iva = repartirIva(ls.map((l) => l.base_cent), f.totalCent - f.baseCent)
    if (!iva) { fuera('El IVA de sus líneas no da lo cobrado ni moviendo un céntimo por línea: míralo en la revisión.'); continue }
    lote.facturas.push({ cliente: f.cliente.codigo, nombre: f.cliente.nombre, cobros: f.lineas.map((l) => l.gcCobroId),
      lineas: ls.map((l, i) => ({ ...l, iva_cent: iva[i] })), total_cent: f.totalCent })
    lote.totalCent += f.totalCent
  }
  return lote
}
