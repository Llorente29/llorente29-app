// src/modules/conta/services/prorrataService.ts
//
// K13r · La prorrata del IVA (Julio, 05/12, como ERP10; migración 20261205T0950):
//   · el % de prorrata de la empresa (company.vat_prorrata_pct; vacío = sin prorrata), en «Tus impuestos»;
//   · la casilla «Prorrata I.V.A.» de cada recibida (supplier_invoice.vat_prorrata).

import { rpc, tabla, mensaje } from '@/modules/conta/services/bd'

/** El % de prorrata de la empresa; null sin prorrata. undefined si la base aún no tiene la 0950. */
export async function leerProrrataEmpresa(accountId: string, companyId: string): Promise<number | null | undefined> {
  const { data, error } = await tabla('company').select('vat_prorrata_pct').eq('account_id', accountId).eq('id', companyId).maybeSingle()
  if (error) {
    if (/vat_prorrata_pct|does not exist|could not find/i.test(error.message)) return undefined
    throw new Error(mensaje('No se ha podido leer la prorrata de la empresa', error))
  }
  const v = (data as Record<string, unknown> | null)?.vat_prorrata_pct
  return v === null || v === undefined ? null : Number(v)
}

/** Pone (o quita, con null) el % de prorrata de la empresa. Devuelve lo que dice la base (regla 8). */
export async function guardarProrrataEmpresa(companyId: string, pct: number | null): Promise<{ pct: number | null; texto: string }> {
  const r = await rpc<Record<string, unknown>>('conta_empresa_prorrata', { p_company: companyId, p_pct: pct })
  return { pct: r.pct === null || r.pct === undefined ? null : Number(r.pct), texto: String(r.texto ?? 'Guardado.') }
}

/** Marca o desmarca «Prorrata I.V.A.» en una recibida sin contabilizar. */
export async function guardarProrrataRecibida(invoiceId: string, si: boolean, quien: string | null): Promise<{ texto: string; asientoQuitado: boolean }> {
  const r = await rpc<Record<string, unknown>>('conta_recibida_prorrata', { p_invoice: invoiceId, p_si: si, p_quien_nombre: quien })
  return { texto: String(r.texto ?? 'Guardado.'), asientoQuitado: r.asiento_quitado === true }
}

/** «80», «33,5»: el % escrito como en España; vacío, null. Lo que no es un % de 0 a 100, un error con su porqué. */
export function leerPorcentaje(texto: string): number | null {
  const t = texto.trim().replace(/\s*%$/, '').replace(',', '.')
  if (!t) return null
  const n = Number(t)
  if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error(`La prorrata va de 0 a 100 (has escrito «${texto.trim()}»).`)
  return Math.round(n * 100) / 100
}

export const textoPorcentaje = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 })
