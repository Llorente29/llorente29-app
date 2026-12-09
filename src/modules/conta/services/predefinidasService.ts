// src/modules/conta/services/predefinidasService.ts
//
// E5d · Lo que Parámetros › Facturas predefinidas lee y hace en la base (migración 20261216T1700): conta_predefinidas,
// conta_predefinida_guardar y conta_predefinida_borrar; y, para «Así queda el asiento», el plan de la empresa (nombres de
// las subcuentas) y la 472/477 de cada tipo de IVA. Cada una con la empresa y la cuenta (regla 9).

import { rpc, tabla } from '@/modules/conta/services/bd'
import { leerTodas } from '@/modules/conta/lib/leerTodas'
import { predefinidaDe, predefinidasDe, type Predefinida, type TipoIvaTabla, type TipoPredefinida } from '@/modules/conta/lib/predefinidas'

/** Sin la migración 20261216T1700 en la base (antes de aplicar su tanda): dicho en palabras. */
export const SIN_TANDA_E5D = 'Las facturas predefinidas llegan con la tanda de la E5d. Mientras, Sumied hace lo de siempre: las recibidas a la serie 2 y las expedidas a la 1.'
const sinTanda = (e: unknown) => e instanceof Error && /could not find the function|does not exist|schema cache|conta_factura_predefinida/i.test(e.message)
const enPalabras = (e: unknown) => (e instanceof Error ? e.message.replace(/^[a-z_]+: /, '') : String(e))
const conTanda = async <T>(f: () => Promise<T>): Promise<T> => {
  try { return await f() } catch (e) {
    if (sinTanda(e)) throw new Error(SIN_TANDA_E5D, { cause: e })
    throw new Error(enPalabras(e), { cause: e })
  }
}

type Fila = Record<string, unknown>

/** Las predefinidas de la empresa, con los valores que valen (las dos de siempre si no tiene filas). */
export function leerPredefinidas(companyId: string): Promise<Predefinida[]> {
  return conTanda(async () => predefinidasDe(await rpc<unknown>('conta_predefinidas', { p_company: companyId })))
}

/** Crea (sin id) o cambia una predefinida. Devuelve la frase de la base y la predefinida guardada. */
export function guardarPredefinida(companyId: string, id: string | null, datos: Record<string, unknown>, quien: string | null): Promise<{ texto: string; predefinida: Predefinida | null }> {
  return conTanda(async () => {
    const r = await rpc<{ texto?: string; predefinida?: Fila }>('conta_predefinida_guardar', { p_company: companyId, p_id: id, p_datos: datos, p_quien_nombre: quien })
    return { texto: String(r?.texto ?? 'Guardada.'), predefinida: r?.predefinida ? predefinidaDe(r.predefinida) : null }
  })
}

/** Borra una predefinida (nunca la por defecto de su tipo: lo decide la base). */
export function borrarPredefinida(companyId: string, id: string): Promise<string> {
  return conTanda(async () => String((await rpc<{ texto?: string }>('conta_predefinida_borrar', { p_company: companyId, p_id: id }))?.texto ?? 'Borrada.'))
}

export interface PlanParaPredefinidas {
  /** Código → nombre, de las subcuentas del plan (para el nombre al lado y la lista de la lupa). */
  nombres: Map<string, string>
  tipos: TipoIvaTabla[]
  /** La 472 (soportado) y la 477 (repercutido) de la empresa por % de IVA. */
  iva: Map<string, string>
}

/** El plan de la empresa y los tipos de IVA de la tabla, con la 472/477 de cada uno: lo que necesita la ventana. */
export async function planParaPredefinidas(accountId: string, companyId: string): Promise<PlanParaPredefinidas> {
  const [cuentas, enlaces, tipos] = await Promise.all([
    leerTodas<Fila>((a, b) => tabla('company_account').select('id, code, name, status').eq('account_id', accountId).eq('company_id', companyId).order('id').range(a, b), 'el plan de la empresa'),
    leerTodas<Fila>((a, b) => tabla('company_account_link').select('company_account_id, entity_id, role').eq('account_id', accountId).eq('company_id', companyId)
      .eq('entity', 'tax_rate').in('role', ['soportado', 'repercutido']).order('id').range(a, b), 'las cuentas del IVA'),
    tabla('tax_rate').select('id, code, name, rate, tax_system, valid_to, sort_order').or(`is_system.eq.true,account_id.eq.${accountId}`).eq('tax_system', 'iva').is('valid_to', null).order('sort_order'),
  ])
  if (tipos.error) throw new Error(`No se han podido leer los tipos de IVA: ${tipos.error.message}`)
  const porId = new Map(cuentas.map((c) => [String(c.id), c]))
  const nombres = new Map(cuentas.filter((c) => c.status !== 'cerrada').map((c) => [String(c.code), String(c.name)]))
  const filasTipos = (tipos.data ?? []) as Fila[]
  const rateDe = new Map(filasTipos.map((t) => [String(t.id), Number(t.rate)]))
  const iva = new Map<string, string>()
  for (const l of enlaces) {
    const c = porId.get(String(l.company_account_id))
    const pct = rateDe.get(String(l.entity_id))
    const k = `${pct}:${l.role}`
    if (c && pct !== undefined && !iva.has(k)) iva.set(k, String(c.code))
  }
  return {
    nombres,
    tipos: filasTipos.map((t) => ({ codigo: String(t.code), nombre: String(t.name), pct: Number(t.rate) })),
    iva,
  }
}

/** La predefinida por defecto de un tipo, leída para hacer un asiento. Sin la tabla, o si no se puede leer: null (lo de siempre). */
export async function predefinidaPorDefecto(accountId: string, companyId: string, tipo: TipoPredefinida): Promise<Predefinida | null> {
  const { data, error } = await tabla('conta_factura_predefinida').select('*').eq('account_id', accountId).eq('company_id', companyId).eq('tipo', tipo).eq('por_defecto', true).maybeSingle()
  if (error || !data) return null
  return predefinidaDe(data as Fila)
}
