// src/modules/conta/services/parametrosEfectivosService.ts
//
// E5b2 · Los parámetros que heredan las empresas del despacho (criterio de caja, SII y prorrata) se leen SIEMPRE con su
// valor efectivo y de dónde sale, de un solo sitio de la base: public.conta_parametros_efectivos(empresa) (migración
// 20261216T1610). company_tax_profile guarda solo el valor PROPIO de la empresa (NULL = hereda): leer esas columnas a
// pelo da NULL en una empresa que hereda. Nombres dentro de cadenas (regla 40): la función y sus columnas, de esa migración.

import { rpc } from '@/modules/conta/services/bd'

export type OrigenParametro = 'empresa' | 'despacho' | 'serie'

export interface ParametrosEfectivos {
  /** La cuenta de la empresa es un despacho: hay capa del despacho. */
  despacho: boolean
  criterioCaja: boolean
  sii: boolean
  /** El % de prorrata; null sin prorrata. */
  prorrata: number | null
  origen: { criterioCaja: OrigenParametro; sii: OrigenParametro; prorrata: OrigenParametro }
  /** Los valores del despacho (null si la cuenta no es despacho). */
  delDespacho: { criterioCaja: boolean; sii: boolean; prorrata: number | null } | null
}

const origen = (v: unknown): OrigenParametro => (v === 'empresa' || v === 'despacho' ? v : 'serie')
const pct = (si: unknown, v: unknown): number | null => (si === true && v !== null && v !== undefined ? Number(v) : null)

/** Lo que devuelve la base, en limpio (sin fila: la empresa no existe o no es de tu cuenta → de serie, sin despacho). */
export function aEfectivos(f: Record<string, unknown> | undefined): ParametrosEfectivos {
  const es = f?.despacho === true
  return {
    despacho: es,
    criterioCaja: f?.vat_cash_basis === true,
    sii: f?.sii === true,
    prorrata: pct(f?.vat_prorata, f?.vat_prorata_pct),
    origen: { criterioCaja: origen(f?.vat_cash_basis_origen), sii: origen(f?.sii_origen), prorrata: origen(f?.vat_prorata_origen) },
    delDespacho: es ? { criterioCaja: f?.despacho_vat_cash_basis === true, sii: f?.despacho_sii === true, prorrata: pct(f?.despacho_vat_prorata, f?.despacho_vat_prorata_pct) } : null,
  }
}

export async function leerParametrosEfectivos(companyId: string): Promise<ParametrosEfectivos> {
  const filas = await rpc<Record<string, unknown>[] | null>('conta_parametros_efectivos', { p_company: companyId })
  return aEfectivos(Array.isArray(filas) ? filas[0] : undefined)
}

/** Guarda los valores comunes del despacho (solo quien administra la cuenta; solo si la cuenta es despacho). */
export async function guardarValoresDespacho(accountId: string, datos: { vat_cash_basis?: boolean; sii?: boolean; vat_prorata?: boolean; vat_prorata_pct?: number | null }): Promise<{ guardado: boolean; texto: string }> {
  const r = await rpc<Record<string, unknown>>('conta_parametros_despacho_poner', { p_account: accountId, p_datos: datos })
  return { guardado: r?.guardado === true, texto: String(r?.texto ?? 'Guardado.') }
}
