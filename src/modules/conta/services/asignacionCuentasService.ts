// src/modules/conta/services/asignacionCuentasService.ts
//
// E5e · Lo que Parámetros › Asignación de cuentas lee y hace en la base (migración 20261217T0100): conta_asignacion_cuentas
// (las casillas con la cuenta que vale y el IVA por %) y conta_asignacion_guardar (una casilla de Parámetros).

import { rpc, tabla } from '@/modules/conta/services/bd'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import { asignacionDe, type Asignacion } from '@/modules/conta/lib/asignacionCuentas'

/** Sin la migración 20261217T0100 en la base (antes de aplicar su tanda): dicho en palabras. */
export const SIN_TANDA_E5E = 'La asignación de cuentas llega con la tanda de la E5e. Mientras, Sumied usa las de siempre: la 4750/4700 en el 303, la 4751 de cada modelo y la primera 473.'
const sinTanda = (e: unknown) => e instanceof Error && /could not find the function|does not exist|schema cache|conta_asignacion/i.test(e.message)
const conTanda = async <T>(f: () => Promise<T>): Promise<T> => {
  try { return await f() } catch (e) {
    if (sinTanda(e)) throw new Error(SIN_TANDA_E5E, { cause: e })
    throw new Error(e instanceof Error ? e.message.replace(/^[a-z_]+: /, '') : String(e), { cause: e })
  }
}

export function leerAsignacion(companyId: string): Promise<Asignacion> {
  return conTanda(async () => asignacionDe(await rpc<unknown>('conta_asignacion_cuentas', { p_company: companyId })))
}

/** Guarda una casilla (null = vuelve a la de siempre). Devuelve la frase de la base. */
export function guardarAsignacion(companyId: string, clave: string, subcuenta: string | null, quien: string | null): Promise<string> {
  return conTanda(async () => String((await rpc<{ texto?: string }>('conta_asignacion_guardar', { p_company: companyId, p_clave: clave, p_subcuenta: subcuenta, p_quien_nombre: quien }))?.texto ?? 'Guardada.'))
}

/** E5e2 · La serie de los asientos automáticos (null = la 4 de siempre). Devuelve la frase de la base. */
export function guardarSerieAsignada(companyId: string, serie: number | null, quien: string | null): Promise<string> {
  return conTanda(async () => String((await rpc<{ texto?: string }>('conta_asignacion_serie_guardar', { p_company: companyId, p_serie: serie, p_quien_nombre: quien }))?.texto ?? 'Guardada.'))
}

/** E5e2 · Una línea de «Subcuentas de IVA»: nueva o cambiar (los enlaces de cada tipo de IVA de ese %). */
export function guardarLineaIva(companyId: string, pct: number, soportado: string, repercutido: string, quien: string | null): Promise<string> {
  return conTanda(async () => String((await rpc<{ texto?: string }>('conta_asignacion_iva_guardar', { p_company: companyId, p_pct: pct, p_soportado: soportado, p_repercutido: repercutido, p_quien_nombre: quien }))?.texto ?? 'Guardada.'))
}

/** E5e2 · Borrar una línea de «Subcuentas de IVA» (quita los enlaces de ese %). */
export function borrarLineaIva(companyId: string, pct: number, quien: string | null): Promise<string> {
  return conTanda(async () => String((await rpc<{ texto?: string }>('conta_asignacion_iva_borrar', { p_company: companyId, p_pct: pct, p_quien_nombre: quien }))?.texto ?? 'Borrada.'))
}

/** E5e2 · El plan de la empresa (código y nombre), para la lupa y el nombre de al lado de cada casilla. */
export async function leerPlanAsignacion(accountId: string, companyId: string): Promise<{ codigo: string; nombre: string }[]> {
  const filas = await leerTodas<Record<string, unknown>>((a, b) => tabla('company_account').select('code, name').eq('account_id', accountId).eq('company_id', companyId)
    .order('code').range(a, b), 'el plan')
  return filas.map((f) => ({ codigo: String(f.code), nombre: String(f.name ?? '') }))
}
