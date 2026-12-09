// src/modules/conta/services/asignacionCuentasService.ts
//
// E5e · Lo que Parámetros › Asignación de cuentas lee y hace en la base (migración 20261217T0100): conta_asignacion_cuentas
// (las casillas con la cuenta que vale y el IVA por %) y conta_asignacion_guardar (una casilla de Parámetros).

import { rpc } from '@/modules/conta/services/bd'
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
