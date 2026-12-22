// src/modules/conta/erp10/x36.ts
//
// X36 (29/11) · La contabilidad de noviembre de QBO, de Sumied a ERP10, lo que dice la pantalla. Puro:
//   · la línea de arriba de «Salida a ERP10»: «Noviembre: N asientos, X €, cuadra con la relación de cobros y facturas»
//     (o por qué no cuadra todavía, y que mientras tanto no sale nada de ese mes);
//   · los cobros que no son de GoCardless (conta_x36_del_mes): banco, tarjeta, el abono del TPV, el pago de una factura
//     de antes, con su asiento o una nota; y, sin asiento y en «Pendiente de revisar», el cobro sin cliente y el que no
//     está en ninguna factura (no hay «pendientes de aplicar», Julio 29/11). Mientras quede alguno, el mes no sale.
// X36 · 2005 (30/11): con la relación de verdad (en céntimos, serie a serie), cada factura de Sumied con su PDF (si falta
// uno, no sale nada del mes y se dice cuál), las simplificadas de la serie S, los suplidos recibidos y los pagos a cuenta.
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
  /** Las facturas de Sumied del mes (y las simplificadas) con su PDF guardado en Sumied, y el número de las que no lo tienen. */
  facturasConPdf: number; sinPdf: string[]
  /** Los suplidos recibidos (su asiento, nunca una factura). */
  suplidos: number; totalSuplidos: number
  /** Las facturas de cada serie (1, 3, 4, S…): cuántas y cuántos céntimos. */
  porSerie: Record<string, { n: number; cent: number }>
  /** Lo cobrado que sube, en céntimos (el cuadre). */
  cobrosCent: number
}

/** La relación de cobros y facturas, resumida: sus facturas de Sumied (emitidas), serie a serie, y lo cobrado. */
export type RelacionResumen = {
  facturas: number; totalFacturas: number; totalCobros: number
  porEmitir: number; porSerie: Record<string, { n: number; cent: number }>; cobradoCent: number; pendienteCent: number; cuadra: boolean
}

export type DelMesX36 = {
  antesDeNoviembre: boolean
  /** Hay facturas de Sumied este mes («Facturar el mes»). Sin ninguna, el mes lo factura Cegid. */
  facturaSumied: boolean
  hayRelacion: boolean
  cuadra: boolean
  relacion: RelacionResumen | null
  loDelMes: LoDelMes
  porPreparar: number
  filas: FilaCobro[]
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const series = (v: unknown): Record<string, { n: number; cent: number }> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  return Object.fromEntries(Object.entries(v as Record<string, Record<string, unknown>>).map(([k, x]) => [k, { n: num(x?.n), cent: num(x?.cent) }]))
}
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
    relacion: r ? {
      facturas: num(r.facturas), totalFacturas: num(r.total_facturas), totalCobros: num(r.total_cobros), porEmitir: num(r.por_emitir),
      porSerie: series(r.por_serie), cobradoCent: num(r.cobrado_cent), pendienteCent: num(r.pendiente_cent), cuadra: r.cuadra === true,
    } : null,
    loDelMes: {
      asientos: num(l.asientos), importe: num(l.importe), facturas: num(l.facturas), totalFacturas: num(l.total_facturas),
      cobros: num(l.cobros), totalCobros: num(l.total_cobros), totalFacturasDeAntes: num(l.total_facturas_de_antes),
      pendientes: num(l.pendientes), importePendientes: num(l.importe_pendientes),
      facturasConPdf: num(l.facturas_con_pdf), sinPdf: Array.isArray(l.sin_pdf) ? (l.sin_pdf as unknown[]).map(String) : [],
      suplidos: num(l.suplidos), totalSuplidos: num(l.total_suplidos), porSerie: series(l.por_serie), cobrosCent: num(l.cobros_cent),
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

const conPdf = (n: number) => `${n} con su PDF`
const facturasTxt = (n: number) => `${n} ${n === 1 ? 'factura' : 'facturas'}`
const serieTxt = (k: string) => (k === 'S' ? 'la serie S (simplificadas)' : `la serie ${k}`)

/** Las series en las que la relación y lo que sube no dicen lo mismo (cuántas o cuánto), en palabras. */
export function seriesQueNoCuadran(rel: Record<string, { n: number; cent: number }>, sube: Record<string, { n: number; cent: number }>): string[] {
  const claves = [...new Set([...Object.keys(rel), ...Object.keys(sube)])].sort()
  return claves.flatMap((k) => {
    const a = rel[k] ?? { n: 0, cent: 0 }
    const b = sube[k] ?? { n: 0, cent: 0 }
    if (a.n === b.n && a.cent === b.cent) return []
    return [`en ${serieTxt(k)} la relación dice ${facturasTxt(a.n)} (${importe(a.cent / 100)} €) y aquí hay ${b.n} (${importe(b.cent / 100)} €)`]
  })
}

/**
 * La línea de arriba (regla 7: lo que no sale se dice, con su porqué). Null antes de noviembre de 2026 (hasta el 31/10
 * la verdad es ERP10) y en un mes sin nada de Sumied que subir. «resolver»: lleva el enlace a «Facturas del mes», donde
 * se dice de quién es cada cobro. Si cuadra: «Noviembre: N asientos, X €, cuadra con la relación de cobros y facturas ·
 * N con su PDF».
 *
 * ESP1 (22/12) · Con «facturas al emitir», las facturas no esperan al cuadre: salen solas. Lo que espera son los cobros, y es
 * lo que dice la línea.
 *
 * ESP7 (22/12) · Con «cobros al día» también salen solos los cobros casados: solo esperan los que quedan sin resolver.
 */
export function lineaDelMes(d: DelMesX36, mesTexto: string, facturasAlEmitir = false, cobrosAlDia = false): LineaDelMes | null {
  if (d.antesDeNoviembre) return null
  const l = d.loDelMes
  if (!d.facturaSumied && !l.asientos && !l.pendientes && !d.porPreparar) return null
  const cabeza = `${mayuscula(mesTexto)}: ${asientos(l.asientos)}, ${importe(l.importe)} €`
  if (!d.facturaSumied) return { tono: 'bien', texto: `${cabeza}. Las facturas de ${mesTexto} las hizo Cegid: de Sumied no se sube ninguna.`, resolver: false }
  if (d.cuadra) return { tono: 'bien', texto: `${cabeza}, cuadra con la relación de cobros y facturas · ${conPdf(l.facturasConPdf)}.`, resolver: false }
  const nada = cobrosAlDia ? (facturasAlEmitir ? `no sale lo que queda por casar de ${mesTexto}` : `no salen las facturas ni lo que queda por casar de ${mesTexto}`) : facturasAlEmitir ? `no sale ningún cobro de ${mesTexto}` : `no sale nada de ${mesTexto}`
  const solas = [facturasAlEmitir && 'Las facturas salen solas a ERP10 al emitirse', cobrosAlDia && 'Los cobros con su cliente y su factura salen solos cada día']
    .filter(Boolean).map((x) => `. ${x}`).join('')
  // Primero lo que tiene que resolver una persona: mientras quede un cobro sin resolver, el mes no sale.
  if (l.pendientes) {
    return { tono: 'ambar', resolver: true,
      texto: `${cabeza}${solas}. ${mayuscula(nada)} a ERP10: ${l.pendientes === 1 ? 'queda 1 cobro' : `quedan ${l.pendientes} cobros`} sin resolver (${importe(l.importePendientes)} €). Di de quién es cada uno.` }
  }
  const porque: string[] = []
  if (l.sinPdf.length) {
    porque.push(l.sinPdf.length === 1 ? `a la factura ${l.sinPdf[0]} le falta su PDF` : `a ${l.sinPdf.length} facturas les falta su PDF (${l.sinPdf.join(', ')})`)
  }
  if (d.porPreparar) porque.push(`${cobros(d.porPreparar)} por preparar`)
  if (!d.hayRelacion || !d.relacion) {
    return { tono: 'ambar', resolver: false,
      texto: `${cabeza}${solas}. Todavía no hay relación de cobros y facturas${porque.length ? `, y ${porque.join('; ')}` : ''}: hasta que la haya y cuadre, ${nada}.` }
  }
  const r = d.relacion
  if (r.pendienteCent) porque.push(`la relación tiene ${importe(r.pendienteCent / 100)} € por aplicar`)
  if (r.porEmitir) porque.push(`la relación tiene ${facturasTxt(r.porEmitir)} por emitir`)
  porque.push(...seriesQueNoCuadran(r.porSerie, l.porSerie))
  if (r.cobradoCent !== l.cobrosCent) {
    porque.push(`la relación dice ${importe(r.cobradoCent / 100)} € cobrados y aquí hay ${importe(l.cobrosCent / 100)} €`)
  }
  return { tono: 'ambar', resolver: false, texto: `${cabeza}${solas}. No cuadra con la relación de cobros y facturas${porque.length ? `: ${porque.join('; ')}` : ''}. Hasta que cuadre, ${nada}.` }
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

/**
 * X36c · En un mes que factura Sumied, las emitidas van todas o ninguna: si una no puede ir en el fichero (le falta el
 * número, o su retención no cuadra…), no sale nada y se dice cuál y por qué. Null si no hay ninguna así (o el mes no lo
 * factura Sumied). ESP1 · Con «facturas al emitir» cada una va por su cuenta: una que no puede no para a las demás.
 */
export function emitidasQueParanElMes(d: Pick<DelMesX36, 'facturaSumied'> | null, noPuedenSalir: readonly { clase: string; numero: string; porque: string }[], facturasAlEmitir = false): string | null {
  if (!d?.facturaSumied || facturasAlEmitir) return null
  const malas = noPuedenSalir.filter((x) => x.clase === 'emitida')
  if (!malas.length) return null
  const una = (x: (typeof malas)[number]) => `${x.numero || 'sin número'}: ${x.porque}`
  return malas.length === 1
    ? `No sale nada: la factura ${una(malas[0])}`
    : `No sale nada: ${malas.length} facturas no pueden ir a ERP10 (${malas.slice(0, 5).map(una).join(' · ')}${malas.length > 5 ? '…' : ''}).`
}
