// src/modules/conta/services/emitirQboService.ts
//
// R23 · PR 3 · Emitir las facturas de QBO del mes: cómo está el mes (retirado de Cegid, emitido, si se puede volver),
// qué facturas ya salieron, emitir un lote (conta_qbo_emitir: todo o nada, comprobado en la base) y el PDF de cada una,
// con el modelo de QBO (_shared/facturaQboPdf.ts), guardado con la factura (conta_venta_pdf_guardar).

import type { FacturaContasimple } from '@/modules/conta/gestoria/r23u/otrasSeries'
import { jsPDF } from 'jspdf'
import { supabase } from '@/lib/supabase'
import { rpc, tabla } from '@/modules/conta/services/bd'
import { facturaQboPdf, type DatosFacturaQbo } from '../../../../supabase/functions/_shared/facturaQboPdf'
import type { Cuenta521, FacturaAEmitir, FacturaFuera } from '@/modules/conta/gestoria/r23/emitir'
import { avanceDeLaBase, emitidaDeLaBase, type AvanceEmision, type EmitidaGuardada, type FacturaParaPedir, type FechasDeSerie } from '@/modules/conta/gestoria/r23/lote'
import { simplificadasDeLaBase, type SimplificadasMes } from '@/modules/conta/gestoria/r23n/simplificadas'

type Fila = Record<string, unknown>

export interface MesQbo {
  retiradaAt: string | null
  retiradas: number | null
  quedanEnCegid: number | null
  emitidaAt: string | null
  puedeVolver: boolean
  porQueNoVolver: string | null
}
export interface EmitidaQbo { cliente: number; serie: string; invoiceId: string; numero: string | null; fecha: string | null; totalCent: number; prueba: boolean; conPdf: boolean }

export async function leerMesQbo(companyId: string, mes: string): Promise<MesQbo> {
  const { data, error } = await tabla('conta_factura_sumied_mes').select('retirada_at, retiradas, quedan_en_cegid, emitida_at').eq('company_id', companyId).eq('mes', mes).maybeSingle()
  if (error) throw new Error(`No se ha podido leer cómo está el mes: ${error.message}`)
  const m = (data ?? {}) as Fila
  const v = await rpc<Fila>('conta_factura_sumied_puede_volver', { p_company: companyId, p_mes: mes })
  return { retiradaAt: (m.retirada_at as string | null) ?? null, retiradas: m.retiradas == null ? null : Number(m.retiradas),
    quedanEnCegid: m.quedan_en_cegid == null ? null : Number(m.quedan_en_cegid), emitidaAt: (m.emitida_at as string | null) ?? null,
    puedeVolver: v.puede === true, porQueNoVolver: (v.porque as string | null) ?? null }
}

export async function leerEmitidasQbo(companyId: string, mes: string): Promise<EmitidaQbo[]> {
  const { data, error } = await tabla('conta_factura_sumied_emitida').select('cliente, serie, invoice_id, prueba, customer_invoice(number_text, issue_date, total, pdf_path)')
    .eq('company_id', companyId).eq('mes', mes)
  if (error) throw new Error(`No se han podido leer las facturas emitidas: ${error.message}`)
  return ((data ?? []) as Fila[]).map((x) => {
    const f = (x.customer_invoice ?? {}) as Fila
    return { cliente: Number(x.cliente), serie: String(x.serie), invoiceId: String(x.invoice_id), numero: (f.number_text as string | null) ?? null, fecha: (f.issue_date as string | null) ?? null,
      totalCent: Math.round(Number(f.total ?? 0) * 100), prueba: x.prueba === true, conPdf: !!f.pdf_path }
  })
}

/**
 * A32 · De estos cobros (las líneas del mes), los que ya están en una factura emitida (conta_gc_cobro_factura). Desde diciembre de
 * 2026, lo ya facturado no se vuelve a revisar ni a emitir: «Emitir lo nuevo» es lo demás. Por tandas de 100 (la dirección de la
 * consulta no puede crecer sin fin); si una falla, falla entera: nunca una lista a medias.
 */
export async function leerCobrosFacturados(companyId: string, claves: readonly string[]): Promise<Set<string>> {
  const hay = new Set<string>()
  const todas = [...new Set(claves)]
  for (let i = 0; i < todas.length; i += 100) {
    const { data, error } = await tabla('conta_gc_cobro_factura').select('gc_id').eq('company_id', companyId).in('gc_id', todas.slice(i, i + 100))
    if (error) throw new Error(`No se ha podido leer qué cobros ya tienen factura: ${error.message}. Sin eso no se emite.`)
    for (const x of (data ?? []) as Fila[]) hay.add(String(x.gc_id))
  }
  return hay
}

export interface Emitidas { emitidas: { cliente: number; factura: string; numero: string; fecha: string; total_cent: number }[]; frase: string }
/**
 * Emite un lote. `cuentas521`: la 521 elegida en pantalla para los suplidos de cada cliente (sin elegir, la decide la base:
 * la única del cliente, la que cuadra con su saldo o una nueva «Suplidos <cliente>»).
 */
// R23g · Cada factura lleva lo que pinta su PDF (`pdf`): la base lo comprueba contra sus líneas y lo guarda con ella.
const paraLaBase = (facturas: readonly (FacturaAEmitir & { pdf?: FacturaParaPedir['pdf'] })[], cuentas521: ReadonlyMap<number, string>) => facturas.map((f) => ({ cliente: f.cliente, cobros: f.cobros, lineas: f.lineas,
  suplidos: f.suplidos.map((x) => ({ frase: x.frase, cent: x.cent, cuenta_id: cuentas521.get(f.cliente) ?? null })), pdf: f.pdf ?? null }))
const fueraParaLaBase = (fuera: readonly FacturaFuera[]) => fuera.map((f) => ({ cliente: f.cliente, total_cent: f.total_cent, porque: f.porque }))

// R23g (Julio, 30/11): no se emite una factura suelta desde la pantalla: el mes se emite de una vez, con conta_qbo_emision_pedir.

/**
 * Respuesta 6 al R23, puntos 2 y 4 · El lote entero en seco (conta_qbo_comprobar): las mismas comprobaciones que al emitir,
 * sin escribir nada y sin pedir el mes retirado de Cegid. Cada factura por su lado (qué falla y de qué cliente) y después el
 * lote contra el visto bueno de QBO.
 */
export interface Comprobado { ok: boolean; fallos: { cliente: number; porque: string }[]; lote: string | null; frase: string }
export const comprobarQbo = (companyId: string, mes: string, serie: string, facturas: readonly (FacturaAEmitir & { pdf?: FacturaParaPedir['pdf'] })[], fuera: readonly FacturaFuera[], quien: string | null,
  cuentas521: ReadonlyMap<number, string> = new Map()) =>
  rpc<Comprobado>('conta_qbo_comprobar', {
    p_company: companyId, p_mes: mes, p_serie: serie, p_facturas: paraLaBase(facturas, cuentas521), p_fuera: fueraParaLaBase(fuera), p_quien_nombre: quien,
  })

/** R23d · Las 521 de cada cliente (las que llevan su nombre, con su saldo) y la siguiente libre de la 5210. */
export interface CuentasSuplido { siguiente: string | null; porCliente: Map<number, Cuenta521[]> }
export async function leerCuentasSuplido(companyId: string, clientes: readonly number[]): Promise<CuentasSuplido> {
  if (!clientes.length) return { siguiente: null, porCliente: new Map() }
  const r = await rpc<{ siguiente: string | null; clientes: { cliente: number; cuentas: Cuenta521[] }[] }>('conta_qbo_cuentas_suplido', { p_company: companyId, p_clientes: [...clientes] })
  return { siguiente: r.siguiente ?? null, porCliente: new Map((r.clientes ?? []).map((x) => [Number(x.cliente), x.cuentas.map((c) => ({ ...c, saldo_cent: Number(c.saldo_cent) }))])) }
}

async function hex(bytes: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** El PDF de una factura de QBO ya emitida (con su número y su fecha), guardado con ella. */
export async function guardarPdfQbo(accountId: string, invoiceId: string, datos: DatosFacturaQbo): Promise<string> {
  if (!supabase) throw new Error('No hay conexión con la base de datos.')
  if (!datos.numero || !datos.fecha) throw new Error('El PDF de una factura emitida lleva su número y su fecha.')
  const pdf = facturaQboPdf(jsPDF, datos)
  const sha = await hex(pdf)
  const ruta = `${accountId}/ventas/${invoiceId}/${sha.slice(0, 16)}.pdf`
  const sub = await supabase.storage.from('conta-documentos').upload(ruta, new Blob([pdf as BlobPart], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: false })
  if (sub.error && !/exists|duplicate/i.test(sub.error.message)) throw new Error(`No se ha podido subir el PDF de la ${datos.numero} (${sub.error.message}).`)
  const g = await rpc<{ ruta: string }>('conta_venta_pdf_guardar', { p_id: invoiceId, p_ruta: ruta, p_sha256: sha, p_bytes: pdf.length })
  return g.ruta
}

// ── R23g · Emitir el mes en segundo plano ─────────────────────────────────────────────────────────────────────────────

/** Contasimple (serie 3) del mes, como la arma la base (R23u: con las líneas de la serie 3 mandadas, como la 3/54 del banco): sus facturas (una por cliente) y los cobros que no se pueden facturar. */
export interface ContasimpleMes {
  /** R23u · Con lo que pinta su PDF (sus filas, la forma de pago y el cobro), para verla en «Revisar las facturas». */
  facturas: { cliente: number; nombre: string; cobros: string[]; lineas: FacturaAEmitir['lineas']; total_cent: number; pdf?: FacturaContasimple['pdf'] }[]
  fuera: { gc_id: string; nombre: string; total_cent: number; porque: string }[]
  n: number
  cent: number
  mesServicio: string | null
}
export async function leerContasimple(companyId: string, mes: string): Promise<ContasimpleMes> {
  const r = await rpc<Fila>('conta_qbo_contasimple_del_mes', { p_company: companyId, p_mes: mes })
  return { facturas: ((r.facturas ?? []) as ContasimpleMes['facturas']).map((f) => ({ ...f, cliente: Number(f.cliente), total_cent: Number(f.total_cent) })),
    fuera: ((r.fuera ?? []) as ContasimpleMes['fuera']).map((f) => ({ ...f, total_cent: Number(f.total_cent) })), n: Number(r.n ?? 0), cent: Number(r.cent ?? 0),
    mesServicio: (r.mes_servicio as string | null) ?? null }
}

/**
 * A32 (Julio, 06/12) · Desde diciembre de 2026, antes de confirmar «Emitir lo nuevo»: por serie, de qué fecha a qué fecha salen
 * (la de su cobro) y cuántas llevan la de la última factura de la serie (conta_qbo_fechas_del_lote, solo lee). La serie 1, la de
 * la pantalla (sus cobros); la 3, la que arma la base.
 */
export async function leerFechasDelLote(companyId: string, mes: string, serie1: readonly { cobros: readonly string[] }[], contasimple: boolean): Promise<FechasDeSerie[]> {
  const r = await rpc<Fila>('conta_qbo_fechas_del_lote', { p_company: companyId, p_mes: mes, p_serie1: { facturas: serie1.map((f) => ({ cobros: [...f.cobros] })) }, p_contasimple: contasimple })
  return ((r.series ?? []) as Fila[]).map((s) => ({ serie: String(s.serie), n: Number(s.n ?? 0), desde: String(s.desde), hasta: String(s.hasta),
    arrastradas: Number(s.arrastradas ?? 0), ultima: s.ultima == null ? null : String(s.ultima) }))
}

/** Cómo va el trabajo de emitir del mes. */
export const leerAvanceEmision = async (companyId: string, mes: string): Promise<AvanceEmision> =>
  avanceDeLaBase(await rpc<Fila>('conta_qbo_emision_avance', { p_company: companyId, p_mes: mes }))

/** Pedir que se emita el mes: la serie 1 de la pantalla y, si se quiere, Contasimple (la arma la base). */
export const pedirEmision = async (companyId: string, mes: string, serie1: { facturas: readonly FacturaParaPedir[]; fuera: readonly unknown[] }, contasimple: boolean, quien: string | null): Promise<AvanceEmision> =>
  avanceDeLaBase(await rpc<Fila>('conta_qbo_emision_pedir', { p_company: companyId, p_mes: mes, p_serie1: { facturas: serie1.facturas, fuera: serie1.fuera }, p_contasimple: contasimple, p_quien_nombre: quien }))

/** «Seguir emitiendo» un trabajo que se paró: sigue donde iba, con los números siguientes. */
export const seguirEmision = async (companyId: string, mes: string): Promise<AvanceEmision> =>
  avanceDeLaBase(await rpc<Fila>('conta_qbo_emision_seguir', { p_company: companyId, p_mes: mes }))

/** Las facturas emitidas del mes con todo lo que las pinta, de lo guardado (para su PDF). */
export const leerEmitidasGuardadas = async (companyId: string, mes: string): Promise<EmitidaGuardada[]> =>
  ((await rpc<Fila[]>('conta_qbo_pdf_de_emitidas', { p_company: companyId, p_mes: mes })) ?? []).map(emitidaDeLaBase)

// ── R23n · Las facturas simplificadas (serie S, sin destinatario) ─────────────────────────────────────────────────────

/** Las simplificadas del mes: cada cobro con su texto, su nota interna y, si está emitida, su número y lo que pinta su PDF. */
export const leerSimplificadas = async (companyId: string, mes: string): Promise<SimplificadasMes> =>
  simplificadasDeLaBase(await rpc<Fila>('conta_qbo_simplificadas_del_mes', { p_company: companyId, p_mes: mes }))

/**
 * Emite de una vez (todo o nada) las simplificadas por emitir del mes: las que se ven en pantalla (la base comprueba que son
 * exactamente las que quedan). Devuelve la frase de la base o lanza.
 */
export async function emitirSimplificadas(companyId: string, mes: string, claves: readonly string[], quien: string | null): Promise<string> {
  const r = await rpc<Fila>('conta_qbo_simplificadas_emitir', { p_company: companyId, p_mes: mes, p_claves: [...claves], p_quien_nombre: quien })
  return String(r?.frase ?? 'Emitidas.')
}
