// src/modules/conta/estimacion/remesas.ts
//
// BAN2 (13/12) · «Revisar el banco» de un autónomo en estimación: las remesas de GoCardless. Lo puro.
//   · QUÉ remesa es cada abono lo decide el criterio de Bancos del plan general (abonoDeGocardless, del motor de
//     conciliación: el neto exacto, la llegada ese día o en los 4 de alrededor, el banco nombra a GoCardless y no hay otro
//     igual), sin copiarlo; o el casado que ya hizo el agente de Bancos (conta_gc_payout.match_id), que solo se lee.
//   · Se casa solo si hay UNA remesa y al menos un cobro suyo tiene su factura en el libro (las emitidas entran solas en el
//     libro de ingresos: casar no añade nada). Si hay varias, o el banco no nombra a GoCardless, o ningún cobro tiene
//     factura, no se casa y se dice por qué.
//   · Los cobros de la remesa sin factura (o con una factura que no está en el libro) se dicen en la fila, no se esconden.
//   · La comisión de cada remesa es un gasto que queda «Por aprobar»; nunca entra sola.
// Sin red ni base: se prueba suelto (tests/unit/modules/conta/estimacion/remesas.test.ts).

import { abonoDeGocardless, type AbonoGocardless, type Movimiento as MovimientoBancos } from '@/modules/conta/lib/conciliacion'
import { eur, fechaEs } from './libro'
import type { Contadores, Movimiento } from './banco'

/** Un cobro de una remesa, con las facturas a las que está atado (conta_gc_cobro_factura). Importes en céntimos. */
export interface CobroRemesa {
  id: string
  fecha: string
  importe: number
  descripcion: string | null
  facturas: { id: string; numero: string; enLibro: boolean }[]
}

/** Una remesa de GoCardless (conta_gc_payout pagado), con sus cobros. Importes en céntimos. */
export interface Remesa {
  id: string
  llegada: string
  neto: number
  comision: number
  referencia: string | null
  /** El movimiento con el que la casó el agente de Bancos (bank_match vivo de su match_id), si lo hizo. */
  casadaEnBancos: string | null
  cobros: CobroRemesa[]
}

/** La comisión de una remesa casada (conta_banco_comision). Importe en céntimos, en positivo. */
export interface Comision {
  id: string
  movimientoId: string
  payout: string
  fecha: string
  importe: number
  /** en_factura: va en la factura mensual de GoCardless de su mes (facturaId); no se aprueba aparte. */
  estado: 'por_aprobar' | 'aprobado' | 'apartado' | 'en_factura'
  facturaId: string | null
  grupo: string
  concepto: string
  porque: string
  otroId: string | null
  lote: string | null
  quien: string | null
  cuando: string | null
}

export type LecturaRemesa =
  | { tipo: 'casa'; remesa: Remesa; porBancos: boolean }
  | { tipo: 'no'; porque: string; remesa: Remesa | null }

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const cobros = (n: number) => `${n} ${n === 1 ? 'cobro' : 'cobros'}`

/** Los cobros de la remesa que tienen al menos una factura en el libro. */
export const conFactura = (r: Remesa) => r.cobros.filter((c) => c.facturas.some((f) => f.enLibro))

/**
 * ¿Qué remesa es este abono? `usadas`: payout → movimiento que ya la tiene (casada en estimación o por Bancos); no se coge
 * dos veces. Null si no parece de GoCardless (ninguna remesa con ese neto esos días).
 */
export function remesaDe(m: Movimiento, remesas: readonly Remesa[], usadas: ReadonlyMap<string, string>): LecturaRemesa | null {
  if (m.importe <= 0) return null
  // 1 · El casado que ya hizo el agente de Bancos: ese movimiento es esa remesa (no se toca su asiento).
  const porBancos = remesas.find((r) => r.casadaEnBancos === m.id && r.neto === m.importe)
  if (porBancos) return conSusFacturas(porBancos, true)
  // 2 · El criterio de Bancos, con las remesas que no tiene otro movimiento. Se recogen TODAS las que encajan.
  const libres = remesas.filter((r) => { const de = usadas.get(r.id) ?? r.casadaEnBancos; return !de || de === m.id })
  const abonos: AbonoGocardless[] = libres.map((r) => ({ id: r.id, llegada: r.llegada, netoCent: r.neto, referencia: r.referencia, cuenta: '', cobros: r.cobros.length }))
  const mov: MovimientoBancos = { id: m.id, cuentaId: m.cuentaId, fecha: m.fecha, importeCent: m.importe, concepto: m.concepto, conceptoComun: null, referencias: [], antesDelCorte: false }
  const vistas = new Set<string>()
  const encajan: { id: string; seguro: boolean }[] = []
  for (let x = abonoDeGocardless(mov, abonos, vistas); x; x = abonoDeGocardless(mov, abonos, vistas)) {
    encajan.push({ id: x.abono.id, seguro: x.confianza === 'seguro' })
    vistas.add(`gc:${x.abono.id}`)
  }
  if (encajan.length === 0) return null
  const r = libres.find((x) => x.id === encajan[0].id)!
  if (encajan.length > 1) {
    const dias = encajan.map((e) => ddmm(libres.find((x) => x.id === e.id)!.llegada)).join(', ')
    return { tipo: 'no', remesa: null, porque: `Hay ${encajan.length} remesas de GoCardless de ${eur(m.importe)} € esos días (${dias}): no se casa sola porque no se sabe cuál es. Míralo en GoCardless.` }
  }
  if (!encajan[0].seguro) {
    return { tipo: 'no', remesa: r, porque: `Mismo importe que la remesa de GoCardless del ${ddmm(r.llegada)}, pero el banco no nombra a GoCardless: no se casa sola.` }
  }
  return conSusFacturas(r, false)
}

function conSusFacturas(r: Remesa, porBancos: boolean): LecturaRemesa {
  if (conFactura(r).length === 0) {
    const cuantos = r.cobros.length === 1 ? 'su único cobro no tiene' : `ninguno de sus ${r.cobros.length} cobros tiene`
    return { tipo: 'no', remesa: r, porque: `Remesa de GoCardless del ${ddmm(r.llegada)} · ${cuantos} su factura en el libro: no se casa hasta que la tenga.` }
  }
  return { tipo: 'casa', remesa: r, porBancos }
}

/** La línea del porqué de una remesa casada: «Remesa de GoCardless del 18/11 · 3 cobros de facturas que ya están en el libro». */
export function textoRemesa(r: Remesa): string {
  return `Remesa de GoCardless del ${ddmm(r.llegada)} · ${cobros(conFactura(r).length)} de facturas que ya están en el libro`
}

/**
 * Los cobros de la remesa sin factura en el libro, en una frase («1 cobro de esta remesa no tiene factura: 18/11 · Cuota de
 * noviembre · 53,00 €»). Un cobro atado a una factura que no está en el libro lo dice. Null si todos la tienen.
 */
export function sinFactura(r: Remesa): string | null {
  const faltan = r.cobros.filter((c) => !c.facturas.some((f) => f.enLibro))
  if (faltan.length === 0) return null
  const uno = (c: CobroRemesa) => {
    const fuera = c.facturas.filter((f) => !f.enLibro)
    return `${fechaEs(c.fecha).slice(0, 5)} · ${c.descripcion?.trim() || 'sin concepto'} · ${eur(c.importe)} €${fuera.length ? ` (su factura ${fuera.map((f) => f.numero).join(', ')} no está en el libro)` : ''}`
  }
  const lista = faltan.slice(0, 3).map(uno).join('; ') + (faltan.length > 3 ? ` y ${faltan.length - 3} más` : '')
  return `${faltan.length} ${faltan.length === 1 ? 'cobro de esta remesa no tiene factura' : 'cobros de esta remesa no tienen factura'}: ${lista}.`
}

/**
 * BAN4 · Las remesas cuyos cobros se pueden leer uno a uno. Una casada con facturas que vinieron de Cegid no: sus cobros no se
 * atan a ellas (conta_gc_cobro_factura solo admite las emitidas en Sumied) y saldrían «sin factura» estando en el libro. De
 * esas, lo que vale es el porqué de su revisión.
 */
export function remesasLeibles(remesas: readonly Remesa[], revisiones: Iterable<{ payout?: string | null; documentoIds: readonly string[] }>, facturas: readonly { id: string; deCegid?: true }[]): Map<string, Remesa> {
  const cegid = new Set(facturas.filter((f) => f.deCegid).map((f) => f.id))
  const fuera = new Set([...revisiones].filter((r) => r.payout && r.documentoIds.some((id) => cegid.has(id))).map((r) => r.payout))
  return new Map(remesas.filter((r) => !fuera.has(r.id)).map((r) => [r.id, r] as const))
}

/** El mes (AAAA-MM) del primer cobro sin factura, para abrir «Facturar el mes» donde se arregla. */
export function mesSinFactura(r: Remesa): string {
  const c = r.cobros.find((x) => !x.facturas.some((f) => f.enLibro))
  return (c?.fecha ?? r.llegada).slice(0, 7)
}

/**
 * La factura mensual de GoCardless de un mes de remesas (conta_banco_est_facturas_gc): GoCardless factura el día 8 las
 * comisiones de las remesas del mes anterior. comisiones: lo que suman las de TODAS las remesas pagadas del mes. Céntimos.
 */
export interface FacturaGcMes {
  mes: string
  comisiones: number
  factura: { id: string; numero: string; fecha: string; total: number; enLibro: boolean } | null
  cuadra: boolean
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «2026-11» → «noviembre». */
export const nombreMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1] ?? mes

/** La factura de GoCardless del mes de una comisión, si la hay. */
export const facturaDelMes = (c: Pick<Comision, 'fecha'>, facturas: readonly FacturaGcMes[]) => facturas.find((f) => f.mes === c.fecha.slice(0, 7) && f.factura) ?? null

/** «Va en la factura de GoCardless de noviembre (n.º GC-11)». */
export function textoEnFactura(f: FacturaGcMes): string {
  return `Va en la factura de GoCardless de ${nombreMes(f.mes)} (n.º ${f.factura?.numero ?? 'sin número'})`
}

/** «Se aprobó suelta y la factura de GoCardless de noviembre (n.º GC-11) ya la lleva: cuenta dos veces.» */
export function textoDoble(f: FacturaGcMes): string {
  return `Se aprobó suelta y la factura de GoCardless de ${nombreMes(f.mes)} (n.º ${f.factura?.numero ?? 'sin número'}) ya la lleva: cuenta dos veces.`
}

/** Si las comisiones del mes no suman lo que la factura, las dos cifras; null si cuadran o no hay factura. */
export function noCuadra(f: FacturaGcMes): string | null {
  if (!f.factura || f.cuadra) return null
  return `Las comisiones de las remesas de ${nombreMes(f.mes)} suman ${eur(f.comisiones)} € y la factura de GoCardless, ${eur(f.factura.total)} €: no cuadran. No se aprueba nada solo: revisa la factura.`
}

/** Las comisiones aprobadas sueltas cuyo mes ya tiene la factura de GoCardless: cuentan dos veces. */
export function dobles(comisiones: readonly Comision[], facturas: readonly FacturaGcMes[]): Comision[] {
  return comisiones.filter((c) => c.estado === 'aprobado' && facturaDelMes(c, facturas))
}

/** Por qué no se ofrece «Aprobar también los próximos iguales» en las comisiones (lo dice la ficha). */
export const SIN_PROXIMOS_COMISION =
  '«Aprobar también los próximos iguales» no se ofrece en las comisiones de GoCardless: cambian en cada remesa (un tanto por ciento de lo cobrado más un fijo por cobro), y un margen sobre un importe fijo las dejaría casi todas fuera. Cada comisión se aprueba aquí, o todas juntas con «Aprobar lo propuesto».'

/** Los contadores con las comisiones por aprobar dentro (son gastos que aún no están en el libro). */
export function conComisiones(c: Contadores, comisiones: readonly Comision[]): Contadores {
  const pend = comisiones.filter((x) => x.estado === 'por_aprobar')
  return { ...c, porAprobar: { n: c.porAprobar.n + pend.length, importe: c.porAprobar.importe + pend.reduce((s, x) => s + x.importe, 0) } }
}
