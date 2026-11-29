// src/modules/conta/erp10/x36.ts
//
// X36 (29/11) · La contabilidad de noviembre de QBO, de Sumied a ERP10, lo que dice la pantalla. Puro:
//   · la línea de arriba de «Salida a ERP10»: «Noviembre: N asientos, X €, cuadra con la relación de cobros y facturas»
//     (o por qué no cuadra todavía, y que mientras tanto no sale nada de ese mes);
//   · los cobros que no son de GoCardless (conta_x36_del_mes): banco, tarjeta, el abono del TPV, el pago de una factura
//     de antes, con su asiento o una nota; y, sin asiento y en «Pendiente de revisar», el cobro sin cliente y el que no
//     está en ninguna factura (no hay «pendientes de aplicar», Julio 29/11). Mientras quede alguno, el mes no sale.
// Palabras de la calle, las mismas de «Salida a ERP10».

import { importe } from '@/modules/conta/erp10/salida'

export type ClaseCobro = 'banco' | 'tarjeta' | 'abono_tpv' | 'factura_de_antes' | 'sin_cliente' | 'sin_factura'
const CLASES: ClaseCobro[] = ['banco', 'tarjeta', 'abono_tpv', 'factura_de_antes', 'sin_cliente', 'sin_factura']

export type FilaCobro = {
  clave: string; clase: ClaseCobro; fecha: string; importe: number; nombre: string | null; cuenta: string | null; concepto: string
  pendiente: string[]; nota: string | null; entryId: string | null; numero: string | null; estado: string | null
}

export type LoDelMes = {
  asientos: number; importe: number; facturas: number; totalFacturas: number; cobros: number; totalCobros: number
  /** Lo cobrado este mes de facturas que ya existían. */
  totalFacturasDeAntes: number
  /** Los cobros sin resolver (sin cliente o sin factura), sin asiento: mientras haya alguno, el mes no sale. */
  pendientes: number; importePendientes: number
}

export type DelMesX36 = {
  antesDeNoviembre: boolean
  /** Hay facturas de Sumied este mes («Facturar el mes»). Sin ninguna, el mes lo factura Cegid. */
  facturaSumied: boolean
  hayRelacion: boolean
  cuadra: boolean
  relacion: { facturas: number; totalFacturas: number; totalCobros: number } | null
  loDelMes: LoDelMes
  porPreparar: number
  filas: FilaCobro[]
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)

/** Lo que devuelve conta_x36_del_mes. Una fila rara no tumba la pantalla. */
export function aDelMesX36(x: Record<string, unknown> | null | undefined): DelMesX36 {
  const l = (x?.lo_del_mes ?? {}) as Record<string, unknown>
  const r = x?.relacion && typeof x.relacion === 'object' ? (x.relacion as Record<string, unknown>) : null
  const filas = Array.isArray(x?.filas) ? (x!.filas as Record<string, unknown>[]) : []
  return {
    antesDeNoviembre: x?.antes_de_noviembre === true,
    facturaSumied: x?.factura_sumied === true,
    hayRelacion: x?.hay_relacion === true,
    cuadra: x?.cuadra === true,
    relacion: r ? { facturas: num(r.facturas), totalFacturas: num(r.total_facturas), totalCobros: num(r.total_cobros) } : null,
    loDelMes: {
      asientos: num(l.asientos), importe: num(l.importe), facturas: num(l.facturas), totalFacturas: num(l.total_facturas),
      cobros: num(l.cobros), totalCobros: num(l.total_cobros), totalFacturasDeAntes: num(l.total_facturas_de_antes),
      pendientes: num(l.pendientes), importePendientes: num(l.importe_pendientes),
    },
    porPreparar: num(x?.por_preparar),
    filas: filas.map((f) => ({
      clave: String(f.clave ?? ''), clase: (CLASES.includes(f.clase as ClaseCobro) ? f.clase : 'banco') as ClaseCobro,
      fecha: String(f.fecha ?? ''), importe: num(f.importe), nombre: txt(f.nombre), cuenta: txt(f.cuenta), concepto: txt(f.concepto) ?? '',
      pendiente: Array.isArray(f.pendiente) ? (f.pendiente as unknown[]).map(String) : [], nota: txt(f.nota),
      entryId: txt(f.entry_id), numero: txt(f.numero), estado: txt(f.estado),
    })),
  }
}

const QUE: Record<ClaseCobro, string> = {
  banco: 'Cobro por el banco', tarjeta: 'Cobro con tarjeta', abono_tpv: 'Abono del TPV en el banco',
  factura_de_antes: 'Paga una factura de antes', sin_cliente: 'Cobro sin cliente', sin_factura: 'Cobro sin factura',
}
export const queEsCobro = (c: ClaseCobro) => QUE[c]

const asientos = (n: number) => `${n} ${n === 1 ? 'asiento' : 'asientos'}`
const mayuscula = (s: string) => s.replace(/^./, (x) => x.toUpperCase())

export type LineaDelMes = { tono: 'bien' | 'ambar'; texto: string; resolver: boolean }

const cobros = (n: number) => `${n} ${n === 1 ? 'cobro' : 'cobros'}`
const centimos = (x: number) => Math.round(x * 100)

/**
 * La línea de arriba (regla 7: lo que no sale se dice, con su porqué). Null antes de noviembre de 2026 (hasta el 31/10
 * la verdad es ERP10) y en un mes sin nada de Sumied que subir. «resolver»: lleva el enlace a «Facturas del mes», donde
 * se dice de quién es cada cobro.
 */
export function lineaDelMes(d: DelMesX36, mesTexto: string): LineaDelMes | null {
  if (d.antesDeNoviembre) return null
  const l = d.loDelMes
  if (!d.facturaSumied && !l.asientos && !l.pendientes && !d.porPreparar) return null
  const cabeza = `${mayuscula(mesTexto)}: ${asientos(l.asientos)}, ${importe(l.importe)} €`
  if (!d.facturaSumied) return { tono: 'bien', texto: `${cabeza}. Las facturas de ${mesTexto} las hizo Cegid: de Sumied no se sube ninguna.`, resolver: false }
  if (d.cuadra) return { tono: 'bien', texto: `${cabeza}, cuadra con la relación de cobros y facturas.`, resolver: false }
  // Primero lo que tiene que resolver una persona: mientras quede un cobro sin resolver, el mes no sale.
  if (l.pendientes) {
    return { tono: 'ambar', resolver: true,
      texto: `${cabeza}. No sale nada de ${mesTexto} a ERP10: ${l.pendientes === 1 ? 'queda 1 cobro' : `quedan ${l.pendientes} cobros`} sin resolver (${importe(l.importePendientes)} €). Di de quién es cada uno.` }
  }
  const porque: string[] = []
  if (d.porPreparar) porque.push(`${cobros(d.porPreparar)} por preparar`)
  if (centimos(l.totalCobros) !== centimos(l.totalFacturas + l.totalFacturasDeAntes)) {
    porque.push(`lo cobrado (${importe(l.totalCobros)} €) no es lo facturado (${importe(l.totalFacturas + l.totalFacturasDeAntes)} €)`)
  }
  if (!d.hayRelacion) {
    return { tono: 'ambar', resolver: false,
      texto: `${cabeza}. Todavía no hay relación de cobros y facturas${porque.length ? `, y ${porque.join('; ')}` : ''}: hasta que la haya y cuadre, no sale nada de ${mesTexto}.` }
  }
  const r = d.relacion
  if (r && (r.facturas !== l.facturas || centimos(r.totalFacturas) !== centimos(l.totalFacturas))) {
    porque.push(`la relación dice ${r.facturas} ${r.facturas === 1 ? 'factura' : 'facturas'} (${importe(r.totalFacturas)} €) y aquí hay ${l.facturas} (${importe(l.totalFacturas)} €)`)
  }
  if (r && centimos(r.totalCobros) !== centimos(l.totalCobros)) {
    porque.push(`la relación dice ${importe(r.totalCobros)} € cobrados y aquí hay ${importe(l.totalCobros)} €`)
  }
  return { tono: 'ambar', resolver: false, texto: `${cabeza}. No cuadra con la relación de cobros y facturas${porque.length ? `: ${porque.join('; ')}` : ''}. Hasta que cuadre, no sale nada de ${mesTexto}.` }
}

/** Lo pendiente arriba (regla 7: está todo, primero lo que hay que mirar); después, por fecha. */
export function cobrosEnOrden(filas: readonly FilaCobro[]): FilaCobro[] {
  return [...filas].sort((a, b) => Number(b.pendiente.length > 0) - Number(a.pendiente.length > 0) || a.fecha.localeCompare(b.fecha) || a.clave.localeCompare(b.clave))
}

/** «Cómo está» de una fila: el motivo, la nota o su asiento. */
export function comoEstaCobro(f: Pick<FilaCobro, 'pendiente' | 'nota' | 'estado' | 'numero' | 'entryId'>): string {
  if (f.pendiente.length) return `Pendiente de revisar: ${f.pendiente.join(' · ')}`
  if (f.nota) return f.nota
  if (!f.entryId) return '—'
  return f.estado === 'validado' ? `Validado · ${f.numero ?? '—'}` : 'Por revisar'
}

/** El resumen de la tarjeta. Sin nada, null. */
export function resumenCobros(d: DelMesX36, mesTexto: string): { fuerte: string; resto: string } | null {
  if (!d.filas.length && !d.porPreparar) return null
  const pend = d.filas.filter((f) => f.pendiente.length).length
  const prep = d.filas.length - pend
  const partes = [`${prep} ${prep === 1 ? 'preparado' : 'preparados'}`, `${pend} en «Pendiente de revisar»`]
  if (d.porPreparar) partes.push(`${d.porPreparar} por preparar`)
  return { fuerte: `Cobros por el banco y con tarjeta de ${mesTexto} · ${d.filas.length + d.porPreparar}`, resto: `${partes.join(' · ')}. Se preparan por revisar: no sale ninguno hasta que se valida.` }
}
