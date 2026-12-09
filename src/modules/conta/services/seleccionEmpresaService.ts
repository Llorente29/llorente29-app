// src/modules/conta/services/seleccionEmpresaService.ts
//
// E7a · Lo que «Selección de empresa» y Despacho › Empresas leen y guardan. Todo por las funciones de las migraciones
// 20261216T0100 y 20261216T1610 (nadie escribe en las tablas a pelo): la lista (de un despacho), la estrella, «la he
// abierto», el responsable, el enlace con la empresa de Sumied donde lleva su contabilidad y el ajuste del despacho.

import { rpc } from '@/modules/conta/services/bd'
import { deLaBase, type ListaSeleccion } from '@/modules/conta/seleccion/modelo'

type Hecho = { texto: string }

/**
 * La lista de un despacho de quien entra (E7a2, migración 20261216T1610): sin despacho, la de siempre (el de la cuenta
 * abierta o el primero de los suyos; sin ninguno, las empresas de sus cuentas). Trae también sus despachos y las cuentas
 * que cuelgan de ellos, para las pestañas.
 */
export async function leerSeleccion(despacho: string | null = null): Promise<ListaSeleccion> {
  return deLaBase(await rpc<unknown>('conta_seleccion_empresas_de', { p_despacho: despacho }))
}

export async function fijarEmpresa(empresa: string, fijada: boolean): Promise<string> {
  return (await rpc<Hecho>('conta_empresa_fijar', { p_company: empresa, p_fijada: fijada })).texto
}

/** Apunta que quien entra la ha abierto. Si falla, se abre igual (las últimas no paran a nadie). */
export async function apuntarAbierta(empresa: string): Promise<void> {
  try { await rpc<null>('conta_empresa_abierta', { p_company: empresa }) } catch (e) { console.error('[selección] no se ha apuntado la abierta', e) }
}

export interface Persona { id: string; nombre: string }

export async function leerResponsables(despacho: string): Promise<Persona[]> {
  const r = await rpc<unknown>('conta_despacho_responsables', { p_despacho: despacho })
  return Array.isArray(r) ? (r as Record<string, unknown>[]).map((p) => ({ id: String(p.id), nombre: String(p.nombre ?? 'Sin nombre') })) : []
}

export async function ponerResponsable(despacho: string, empresa: string, persona: string | null): Promise<string> {
  return (await rpc<Hecho>('conta_despacho_empresa_responsable', { p_despacho: despacho, p_company: empresa, p_persona: persona })).texto
}

export async function enlazarEmpresa(despacho: string, antes: string, nueva: string): Promise<string> {
  return (await rpc<Hecho>('conta_despacho_empresa_enlazar', { p_despacho: despacho, p_antes: antes, p_nueva: nueva })).texto
}

export async function ponerEmpresasDe(despacho: string, de: 'erp10' | 'sumied'): Promise<string> {
  return (await rpc<Hecho>('conta_despacho_empresas_de_poner', { p_despacho: despacho, p_de: de })).texto
}
