// src/modules/conta/services/prorrataService.ts
//
// La prorrata del IVA (K13r, 05/12; E5c, 08/12: un solo dato, como ERP10):
//   · la de la empresa: company_tax_profile.vat_prorata («Aplicar prorrata I.V.A.») y su vat_prorata_pct; se cambia en
//     Definiciones › Parámetros › Parametrización (parametrosEmpresaService) y la leen las recibidas y el 303;
//   · la casilla «Prorrata I.V.A.» de cada recibida (supplier_invoice.vat_prorrata).

import { rpc, tabla, mensaje } from '@/modules/conta/services/bd'

/** El % de prorrata de la empresa; null sin prorrata (o sin perfil fiscal todavía). */
export async function leerProrrataEmpresa(accountId: string, companyId: string): Promise<number | null> {
  const { data, error } = await tabla('company_tax_profile').select('vat_prorata, vat_prorata_pct')
    .eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer la prorrata de la empresa', error))
  const f = data as Record<string, unknown> | null
  return f?.vat_prorata === true && f.vat_prorata_pct !== null && f.vat_prorata_pct !== undefined ? Number(f.vat_prorata_pct) : null
}

/** Marca o desmarca «Prorrata I.V.A.» en una recibida sin contabilizar. */
export async function guardarProrrataRecibida(invoiceId: string, si: boolean, quien: string | null): Promise<{ texto: string; asientoQuitado: boolean }> {
  const r = await rpc<Record<string, unknown>>('conta_recibida_prorrata', { p_invoice: invoiceId, p_si: si, p_quien_nombre: quien })
  return { texto: String(r.texto ?? 'Guardado.'), asientoQuitado: r.asiento_quitado === true }
}

export const textoPorcentaje = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 })
