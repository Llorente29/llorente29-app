// src/modules/conta/services/clientesDeEmpresaService.ts
//
// TER1 · En un despacho, cada empresa con sus clientes (Julio, 31/12: «no debería mezclarse unos con otros»). Las fichas son de la cuenta, y la de un
// despacho lleva cientos de empresas: las listas para elegir a quién se factura, el buscador, Contactos y el tercero de un asiento pasan por aquí.
// Quién es de una empresa lo dice la base (conta_venta_clientes_de_empresa), en un solo sitio. En una cuenta que no es de un despacho devuelve null,
// y ahí todo sigue como estaba: sus empresas comparten sus contactos.
// Nombres dentro de cadenas (regla 40), de la 20261231T1240: conta_venta_clientes_de_empresa(p_company), conta_venta_cliente_buscar(p_company, p_texto,
// p_limite) y conta_venta_cliente_en_empresa(p_company, p_party, p_cliente); party_role (supplier_id, party_id; party_role_supplier_id_fkey, party_role_supplier_id_key);
// party (id, archived_at).

import { mensaje, rpcFilas, tabla } from '@/modules/conta/services/bd'
import type { ErrorDeBase } from '@/modules/conta/lib/errorBase'

/** Una base que aún no tiene la función: todo como estaba. */
const sinFuncion = (e: ErrorDeBase) => e.code === 'PGRST202' || e.code === '42883'

/** Las fichas de esta empresa (clientes y proveedores), o null si valen las de toda la cuenta. */
export async function fichasDeEmpresa(companyId: string): Promise<Set<string> | null> {
  const { data, error } = await (rpcFilas('conta_venta_clientes_de_empresa', { p_company: companyId }) as unknown as PromiseLike<{ data: unknown; error: ErrorDeBase | null }>)
  if (error && !sinFuncion(error)) throw new Error(mensaje('No se han podido leer los clientes de esta empresa', error))
  return error || !Array.isArray(data) ? null : new Set(data.map(String))
}

/** Solo las de la empresa, y las que ya están puestas en lo que se está viendo. */
export const soloLasSuyas = <T extends { id: string }>(filas: readonly T[], suyas: ReadonlySet<string> | null, ademas: readonly (string | null | undefined)[] = []): T[] =>
  suyas ? filas.filter((f) => suyas.has(f.id) || ademas.includes(f.id)) : [...filas]

/** TER2 · En una lectura de `supplier`, la ficha (party) de cada proveedor: `.select(`id, name, ${CON_SU_FICHA}`)`. Una por proveedor (party_role_supplier_id_key). */
export const CON_SU_FICHA = 'party_role!party_role_supplier_id_fkey(party_id)'

/** TER2 · ¿Este proveedor es de otra empresa? Uno sin ficha no se sabe de quién es: sale en todas, no se pierde. */
export function esDeOtra(fila: { party_role?: unknown }, suyas: ReadonlySet<string> | null): boolean {
  if (!suyas) return false
  const r = (Array.isArray(fila.party_role) ? fila.party_role[0] : fila.party_role) as { party_id?: unknown } | null | undefined
  return !!r?.party_id && !suyas.has(String(r.party_id))
}

export interface FichaHallada {
  id: string; nombre: string; nif: string | null; archivado: boolean
  /** No es de esta empresa: ha salido por escribir su NIF entero, o su nombre entero si no tiene NIF. */
  de_otra: boolean
  papeles: string[]; proveedor_id: string | null
}

/** Busca por nombre o NIF entre las de la empresa (y, con el NIF entero, la que esté en otra). null: que se busque como siempre, en la cuenta. */
export async function buscarFichas(companyId: string, texto: string, limite: number): Promise<FichaHallada[] | null> {
  const { data, error } = await (rpcFilas('conta_venta_cliente_buscar', { p_company: companyId, p_texto: texto, p_limite: limite }) as unknown as PromiseLike<{ data: unknown; error: ErrorDeBase | null }>)
  if (error && !sinFuncion(error)) throw new Error(mensaje('No he podido buscar', error))
  return error || !Array.isArray(data) ? null : (data as FichaHallada[])
}

/** La pone en esta empresa: el alta hecha desde ella, o el cliente que solo estaba en otra. En una cuenta que no es de un despacho no apunta nada. */
export async function ponerEnEmpresa(companyId: string, partyId: string, esCliente = true): Promise<void> {
  const { error } = await (rpcFilas('conta_venta_cliente_en_empresa', { p_company: companyId, p_party: partyId, p_cliente: esCliente }) as unknown as PromiseLike<{ error: ErrorDeBase | null }>)
  if (error && !sinFuncion(error)) throw new Error(mensaje('La ficha está hecha, pero no he podido ponerla en esta empresa', error))
}

/** ¿Está archivada? (con ella no se factura: antes se recupera en Contactos). */
export async function fichaArchivada(partyId: string): Promise<boolean> {
  const { data, error } = await tabla('party').select('archived_at').eq('id', partyId).maybeSingle()
  if (error) throw new Error(mensaje('No se ha podido leer su ficha', error))
  return Boolean((data as { archived_at?: unknown } | null)?.archived_at)
}

/** Lo mismo, para un proveedor recién creado (su ficha se busca por su papel). */
export async function ponerProveedorEnEmpresa(companyId: string, supplierId: string): Promise<void> {
  const { data, error } = await tabla('party_role').select('party_id').eq('supplier_id', supplierId).maybeSingle()
  if (error) throw new Error(mensaje('El proveedor está dado de alta, pero no he podido ponerlo en esta empresa', error))
  const id = (data as { party_id?: unknown } | null)?.party_id
  if (id) await ponerEnEmpresa(companyId, String(id), false)
}
