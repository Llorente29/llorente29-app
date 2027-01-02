// src/modules/conta/services/localesDeEmpresaService.ts
//
// MUD3 · En un despacho, cada empresa con sus locales. Los locales, las marcas y las plataformas son de la cuenta, y la de un despacho lleva cientos de
// empresas: las listas para elegir pasan por aquí, y una empresa sin locales no ve los de otra. Un local sin empresa puesta sale en todas, como en Laboral
// (centroVisible). Las marcas y las plataformas no llevan empresa: salen en las que tienen local propio.
// En una cuenta que no es de un despacho no cambia nada: sus empresas comparten sus locales.
// Nombres dentro de cadenas (regla 40): accounts.tax_advisor_since; locations.company_id.

import { mensaje, tabla } from '@/modules/conta/services/bd'

const despachos = new Map<string, Promise<boolean>>()

/** ¿La cuenta es de un despacho? Se pregunta una vez por cuenta; si falla, se vuelve a preguntar la siguiente. */
export function esDeDespacho(accountId: string): Promise<boolean> {
  const ya = despachos.get(accountId)
  if (ya) return ya
  const p = (async () => {
    const { data, error } = await tabla('accounts').select('tax_advisor_since').eq('id', accountId).maybeSingle()
    if (error) throw new Error(mensaje('No se ha podido leer la cuenta', error))
    return !!(data as { tax_advisor_since?: string | null } | null)?.tax_advisor_since
  })()
  p.catch(() => despachos.delete(accountId))
  despachos.set(accountId, p)
  return p
}

/** De una lectura de `locations` con su company_id, los que puede elegir esta empresa. */
export function localesVisibles<T extends { company_id?: unknown }>(filas: readonly T[], companyId: string | null, despacho: boolean): T[] {
  return despacho ? filas.filter((f) => !f.company_id || f.company_id === companyId) : [...filas]
}

/** ¿Salen aquí las marcas y las plataformas de la cuenta? En un despacho, solo en una empresa con algún local suyo. */
export async function conMarcasYPlataformas(accountId: string, companyId: string | null): Promise<boolean> {
  if (!(await esDeDespacho(accountId))) return true
  if (!companyId) return false
  const { data, error } = await tabla('locations').select('id').eq('account_id', accountId).eq('company_id', companyId).limit(1)
  if (error) throw new Error(mensaje('No se han podido leer los locales', error))
  return (data ?? []).length > 0
}
