// src/modules/conta/services/prorrataService.ts
//
// La prorrata del IVA (K13r, 05/12; E5c, 08/12: un solo dato, como ERP10):
//   · la de la empresa (E5b2: la efectiva, la suya o la del despacho, de conta_parametros_efectivos): company_tax_profile.vat_prorata («Aplicar prorrata I.V.A.») y su vat_prorata_pct; se cambia en
//     Definiciones › Parámetros › Parametrización (parametrosEmpresaService) y la leen las recibidas y el 303;
//   · la casilla «Prorrata I.V.A.» de cada recibida (supplier_invoice.vat_prorrata).

import { rpc } from '@/modules/conta/services/bd'
import { leerParametrosEfectivos } from '@/modules/conta/services/parametrosEfectivosService'

/** El % de prorrata EFECTIVO de la empresa (E5b2: el suyo o el del despacho); null sin prorrata. */
export async function leerProrrataEmpresa(_accountId: string, companyId: string): Promise<number | null> {
  try {
    return (await leerParametrosEfectivos(companyId)).prorrata
  } catch (e) {
    throw new Error(`No se ha podido leer la prorrata de la empresa: ${e instanceof Error ? e.message : String(e)}`, { cause: e })
  }
}

/** Marca o desmarca «Prorrata I.V.A.» en una recibida sin contabilizar. */
export async function guardarProrrataRecibida(invoiceId: string, si: boolean, quien: string | null): Promise<{ texto: string; asientoQuitado: boolean }> {
  const r = await rpc<Record<string, unknown>>('conta_recibida_prorrata', { p_invoice: invoiceId, p_si: si, p_quien_nombre: quien })
  return { texto: String(r.texto ?? 'Guardado.'), asientoQuitado: r.asiento_quitado === true }
}

export const textoPorcentaje = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 })
