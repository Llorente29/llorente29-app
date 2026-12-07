// src/modules/conta/nucleo/listado/servicio.ts
//
// Q06 · Lo que el listado del núcleo lee que no leen ya los listados de hoy: el
// documento de un movimiento (para el panel de la derecha) y la empresa para la
// cabecera de la hoja. Las cifras NO se leen aquí: las leen las mismas
// funciones de hoy (librosService: saldosCuentas, movimientos,
// leerLibroRegistro, movimientoIva), para que salgan las mismas (regla 31).
//
// Nombres de la base entre comillas (regla 40), comprobados en
// information_schema el 19/11: journal_entry (id, account_id, source_type,
// source_id), supplier_invoice (id, account_id, raw_document_url),
// journal_entry_document (entry_id, account_id, storage_path, file_name).
// E4 · journal_ledger (vista: line_id, entry_id, debit, credit, source_type, template_code, entry_date), comprobada el 06/12.
// E4c · journal_ledger (account_code, account_name, vat_book, withholding_rate_id, series, number, document_ref),
// withholding_rate (id, name, model_190_key, model_190_subkey), customer_invoice (entry_id, pdf_path, number_text, status),
// journal_entry_document (entry_id, storage_path, file_name): en las migraciones c04_lectura y c00_tablas_generales.

import { tabla, mensaje } from '@/modules/conta/services/bd'
import { urlDocumento } from '@/modules/conta/services/conDiezService'
import { getReceiptFileUrl } from '@/modules/supply/services/goodsReceiptService'
import { urlDelPdf } from '@/modules/conta/services/ventasService'
import type { ApunteIva } from './arbol'

export interface DocumentoDelMovimiento { url: string; foto: boolean; titulo: string }

const esFoto = (nombre: string) => /\.(jpe?g|png|webp|heic)$/i.test(nombre)

/**
 * El documento del asiento de un movimiento: si el asiento sale de una factura
 * recibida, su papel (supplier_invoice.raw_document_url, como la ficha); si
 * no, el que tenga adjunto (journal_entry_document: la emitida, el resumen de
 * ventas). Null si no tiene. Regla 9: todo por su cuenta.
 */
export async function documentoDelAsiento(accountId: string, entryId: string): Promise<DocumentoDelMovimiento | null> {
  const { data: e, error } = await tabla('journal_entry').select('source_type, source_id, document_ref').eq('account_id', accountId).eq('id', entryId).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer el asiento', error))
  const asiento = e as { source_type: string | null; source_id: string | null; document_ref: string | null } | null
  if (!asiento) return null
  const titulo = asiento.document_ref ? `El documento ${asiento.document_ref}` : 'El documento del asiento'
  if (asiento.source_type === 'supplier_invoice' && asiento.source_id) {
    const { data: f, error: e2 } = await tabla('supplier_invoice').select('raw_document_url').eq('account_id', accountId).eq('id', asiento.source_id).maybeSingle()
    if (e2) throw new Error(mensaje('No se ha podido leer la factura del asiento', e2))
    const ruta = (f as { raw_document_url: string | null } | null)?.raw_document_url ?? null
    if (ruta) {
      const url = await getReceiptFileUrl(ruta)
      if (url) return { url, foto: esFoto(ruta), titulo }
    }
  }
  const { data: d, error: e3 } = await tabla('journal_entry_document').select('storage_path, file_name').eq('account_id', accountId).eq('entry_id', entryId).limit(1)
  if (e3) throw new Error(mensaje('No se ha podido leer el documento del asiento', e3))
  const doc = ((d ?? []) as { storage_path: string; file_name: string }[])[0]
  if (!doc) return null
  return { url: await urlDocumento(doc.storage_path), foto: esFoto(doc.file_name), titulo }
}

/**
 * E4 · Los apuntes de la 477 (emitidas) o la 472 (recibidas) de unas fechas, uno a uno, para decir por qué el libro no
 * cuadra con el diario (porQueNoCuadra). Los mismos que suma movimientoIva (sin la liquidación del IVA), con el signo
 * del libro: en la 477, lo del haber en positivo. Por páginas: la base corta en 1.000 filas sin avisar.
 */
export async function apuntesIva(accountId: string, companyId: string, libro: 'issued' | 'received', desde: string, hasta: string): Promise<ApunteIva[]> {
  const fuera: ApunteIva[] = []
  const POR_PAGINA = 1000
  for (let a = 0; ; a += POR_PAGINA) {
    const { data, error } = await tabla('journal_ledger').select('line_id, entry_id, debit, credit, source_type')
      .eq('account_id', accountId).eq('company_id', companyId).gte('entry_date', desde).lte('entry_date', hasta)
      .like('template_code', libro === 'issued' ? '477%' : '472%').neq('source_type', 'vat_settlement')
      .order('line_id').range(a, a + POR_PAGINA - 1)
    if (error) throw new Error(mensaje('No se han podido leer los apuntes del IVA', error))
    const pagina = (data ?? []) as { entry_id: string; debit: number | string | null; credit: number | string | null; source_type: string | null }[]
    for (const f of pagina) {
      const d = Math.round(Number(f.debit ?? 0) * 100), h = Math.round(Number(f.credit ?? 0) * 100)
      fuera.push({ entryId: String(f.entry_id), importe: (libro === 'issued' ? h - d : d - h) / 100, origen: String(f.source_type ?? '') })
    }
    if (pagina.length < POR_PAGINA) break
  }
  return fuera
}

// ── E4c (06/12) · Lo que leen Retenciones, Suplidos y E-/R-Facturas como las ventanas de ERP10 ─────────────────────

/** Los ids de a 200 (una lista .in() más larga no cabe en la dirección). */
const trozos = <T,>(xs: readonly T[], n = 200): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))

export interface LineaDelAsiento { cuenta: string; nombre: string; libro: string | null }

/**
 * Las líneas de unos asientos (journal_ledger: entry_id, account_code, account_name, vat_book): la subcuenta del tercero
 * de una retención (Agrupar por subcuenta) y si un suplido va en una factura expedida o recibida (Tipo de movimientos).
 */
export async function lineasDeLosAsientos(accountId: string, entryIds: readonly string[]): Promise<Map<string, LineaDelAsiento[]>> {
  const m = new Map<string, LineaDelAsiento[]>()
  for (const ids of trozos([...new Set(entryIds)])) {
    for (let a = 0; ; a += 1000) {
      const { data, error } = await tabla('journal_ledger').select('line_id, entry_id, account_code, account_name, vat_book').eq('account_id', accountId).in('entry_id', ids).order('line_id').range(a, a + 999)
      if (error) throw new Error(mensaje('No se han podido leer los asientos', error))
      const filas = (data ?? []) as { entry_id: string; account_code: string; account_name: string | null; vat_book: string | null }[]
      for (const f of filas) m.set(String(f.entry_id), [...(m.get(String(f.entry_id)) ?? []), { cuenta: String(f.account_code), nombre: String(f.account_name ?? ''), libro: f.vat_book ?? null }])
      if (filas.length < 1000) break
    }
  }
  return m
}

export interface TipoRetencion { id: string; nombre: string; clave: string | null; subclave: string | null }

/** Los tipos de retención (withholding_rate: nombre, clave y subclave del 190) de unos ids. */
export async function tiposDeRetencion(ids: readonly string[]): Promise<Map<string, TipoRetencion>> {
  const m = new Map<string, TipoRetencion>()
  for (const t of trozos([...new Set(ids)])) {
    const { data, error } = await tabla('withholding_rate').select('id, name, model_190_key, model_190_subkey').in('id', t)
    if (error) throw new Error(mensaje('No se han podido leer los tipos de retención', error))
    for (const f of (data ?? []) as { id: string; name: string; model_190_key: string | null; model_190_subkey: string | null }[]) {
      m.set(String(f.id), { id: String(f.id), nombre: String(f.name), clave: f.model_190_key ?? null, subclave: f.model_190_subkey ?? null })
    }
  }
  return m
}

/** Dónde está guardado el documento de una factura: el papel del proveedor (su cubo) o el PDF de Sumied (conta-documentos). */
export interface DocumentoGuardado { ruta: string; cubo: 'proveedor' | 'conta'; nombre: string | null }

/**
 * E4c · Los documentos que Sumied tiene guardados de unas facturas del libro (las de la «Descarga de documentos» de
 * ERP10). Lo mismo que abre el panel del documento (documentoDelAsiento, documentoDeLaEmitida), de muchas a la vez: la
 * recibida, su papel (supplier_invoice.raw_document_url); la emitida, su PDF adjunto (journal_entry_document) o el de
 * Facturación (customer_invoice.pdf_path). Por asiento.
 */
export async function documentosGuardados(accountId: string, facturas: readonly { entryId: string; sourceType: string; sourceId?: string | null }[]): Promise<Map<string, DocumentoGuardado>> {
  const m = new Map<string, DocumentoGuardado>()
  const deProveedor = facturas.filter((f) => f.sourceType === 'supplier_invoice' && f.sourceId)
  const porFactura = new Map(deProveedor.map((f) => [f.sourceId!, f.entryId]))
  for (const ids of trozos([...porFactura.keys()])) {
    const { data, error } = await tabla('supplier_invoice').select('id, invoice_number, raw_document_url').eq('account_id', accountId).in('id', ids).not('raw_document_url', 'is', null)
    if (error) throw new Error(mensaje('No se han podido leer los documentos de las facturas', error))
    for (const f of (data ?? []) as { id: string; invoice_number: string | null; raw_document_url: string }[]) {
      const e = porFactura.get(String(f.id))
      if (e) m.set(e, { ruta: String(f.raw_document_url), cubo: 'proveedor', nombre: f.invoice_number ?? null })
    }
  }
  const resto = [...new Set(facturas.map((f) => f.entryId).filter((e) => !m.has(e)))]
  for (const ids of trozos(resto)) {
    const { data, error } = await tabla('journal_entry_document').select('entry_id, storage_path, file_name').eq('account_id', accountId).in('entry_id', ids)
    if (error) throw new Error(mensaje('No se han podido leer los documentos de los asientos', error))
    for (const f of (data ?? []) as { entry_id: string; storage_path: string; file_name: string | null }[]) {
      if (!m.has(String(f.entry_id))) m.set(String(f.entry_id), { ruta: String(f.storage_path), cubo: 'conta', nombre: f.file_name ?? null })
    }
  }
  const sinNada = resto.filter((e) => !m.has(e))
  for (const ids of trozos(sinNada)) {
    const { data, error } = await tabla('customer_invoice').select('entry_id, pdf_path, number_text').eq('account_id', accountId).in('entry_id', ids).neq('status', 'borrador').not('pdf_path', 'is', null)
    if (error) throw new Error(mensaje('No se han podido leer los PDF de las facturas', error))
    for (const f of (data ?? []) as { entry_id: string; pdf_path: string; number_text: string | null }[]) {
      if (!m.has(String(f.entry_id))) m.set(String(f.entry_id), { ruta: String(f.pdf_path), cubo: 'conta', nombre: f.number_text ?? null })
    }
  }
  return m
}

/** La dirección firmada de un documento guardado (null si el almacén no la da). */
export async function urlDeDocumento(d: DocumentoGuardado): Promise<string | null> {
  return d.cubo === 'proveedor' ? getReceiptFileUrl(d.ruta) : urlDelPdf(d.ruta)
}
