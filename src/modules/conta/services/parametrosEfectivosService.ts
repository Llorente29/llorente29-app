// src/modules/conta/services/parametrosEfectivosService.ts
//
// E5b2 · Los parámetros que heredan las empresas del despacho (criterio de caja, SII y prorrata) se leen SIEMPRE con su
// valor efectivo y de dónde sale, de un solo sitio de la base: public.conta_parametros_efectivos(empresa) (migración
// 20261216T1610). company_tax_profile guarda solo el valor PROPIO de la empresa (NULL = hereda): leer esas columnas a
// pelo da NULL en una empresa que hereda. Nombres dentro de cadenas (regla 40): la función y sus columnas, de esa migración.
//
// Mientras la base no tiene la 1610 (staging antes de fusionar, producción entre el despliegue y el real: PGRST202 /
// 42883), lo de antes sigue funcionando: sin la 1610 no hay NULL ni despacho, así que el valor propio de company_tax_profile
// ES el efectivo; se lee de ahí, sin capa del despacho. En cuanto la función existe, solo se lee por ella.

import { supabase } from '@/lib/supabase'
import { hayBase, mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { ErrorDeBase } from '@/modules/conta/lib/errorBase'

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

/** La base aún no tiene la función (PGRST202 / 42883). */
export const faltaLaFuncion = (e: { code?: string | null; message?: string } | null | undefined): boolean =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function|function .* does not exist/i.test(e.message ?? ''))

/** Sin la 1610: el valor propio es el efectivo (no hay NULL ni despacho); sin perfil, los de serie. */
export function aEfectivosSinDespacho(p: Record<string, unknown> | null | undefined): ParametrosEfectivos {
  const o: OrigenParametro = p ? 'empresa' : 'serie'
  return {
    despacho: false,
    criterioCaja: p?.vat_cash_basis === true,
    sii: p?.sii === true,
    prorrata: pct(p?.vat_prorata, p?.vat_prorata_pct),
    origen: { criterioCaja: o, sii: o, prorrata: o },
    delDespacho: null,
  }
}

export async function leerParametrosEfectivos(companyId: string): Promise<ParametrosEfectivos> {
  hayBase()
  const cliente = supabase as unknown as { rpc: (n: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: ErrorDeBase | null }> }
  const { data, error } = await cliente.rpc('conta_parametros_efectivos', { p_company: companyId })
  if (!error) return aEfectivos(Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined)
  if (!faltaLaFuncion(error)) throw new Error(mensaje('No se han podido leer los parámetros de la empresa', error))
  const r = await tabla('company_tax_profile').select('vat_cash_basis, sii, vat_prorata, vat_prorata_pct').eq('company_id', companyId).maybeSingle()
  if (r.error) throw new Error(mensaje('No se han podido leer los parámetros de la empresa', r.error))
  return aEfectivosSinDespacho(r.data as Record<string, unknown> | null)
}

/** Guarda los valores comunes del despacho (solo quien administra la cuenta; solo si la cuenta es despacho). */
export async function guardarValoresDespacho(accountId: string, datos: { vat_cash_basis?: boolean; sii?: boolean; vat_prorata?: boolean; vat_prorata_pct?: number | null }): Promise<{ guardado: boolean; texto: string }> {
  const r = await rpc<Record<string, unknown>>('conta_parametros_despacho_poner', { p_account: accountId, p_datos: datos })
  return { guardado: r?.guardado === true, texto: String(r?.texto ?? 'Guardado.') }
}
