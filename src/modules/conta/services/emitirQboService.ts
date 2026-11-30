// src/modules/conta/services/emitirQboService.ts
//
// R23 · PR 3 · Emitir las facturas de QBO del mes: cómo está el mes (retirado de Cegid, emitido, si se puede volver),
// qué facturas ya salieron, emitir un lote (conta_qbo_emitir: todo o nada, comprobado en la base) y el PDF de cada una,
// con el modelo de QBO (_shared/facturaQboPdf.ts), guardado con la factura (conta_venta_pdf_guardar).

import { jsPDF } from 'jspdf'
import { supabase } from '@/lib/supabase'
import { rpc, tabla } from '@/modules/conta/services/bd'
import { facturaQboPdf, type DatosFacturaQbo } from '../../../../supabase/functions/_shared/facturaQboPdf'
import type { Cuenta521, FacturaAEmitir, FacturaFuera } from '@/modules/conta/gestoria/r23/emitir'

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

export interface Emitidas { emitidas: { cliente: number; factura: string; numero: string; fecha: string; total_cent: number }[]; frase: string }
/**
 * Emite un lote. `cuentas521`: la 521 elegida en pantalla para los suplidos de cada cliente (sin elegir, la decide la base:
 * la única del cliente, la que cuadra con su saldo o una nueva «Suplidos <cliente>»).
 */
export const emitirQbo = (companyId: string, mes: string, serie: string, facturas: readonly FacturaAEmitir[], fuera: readonly FacturaFuera[], prueba: boolean, quien: string | null,
  cuentas521: ReadonlyMap<number, string> = new Map()) =>
  rpc<Emitidas>('conta_qbo_emitir', {
    p_company: companyId, p_mes: mes, p_serie: serie,
    p_facturas: facturas.map((f) => ({ cliente: f.cliente, cobros: f.cobros, lineas: f.lineas,
      suplidos: f.suplidos.map((x) => ({ frase: x.frase, cent: x.cent, cuenta_id: cuentas521.get(f.cliente) ?? null })) })),
    p_fuera: fuera.map((f) => ({ cliente: f.cliente, total_cent: f.total_cent, porque: f.porque })),
    p_prueba: prueba, p_quien_nombre: quien,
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
