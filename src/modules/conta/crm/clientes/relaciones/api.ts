// src/modules/conta/crm/clientes/relaciones/api.ts
//
// CRM25 · Lecturas y escrituras de las relaciones y la bandeja de duplicados. Se lee con RLS y SIEMPRE con el account_id
// (regla 9). Se escribe solo con las funciones de la 2135; nada va a Bitrix24.
import { rpc, tabla } from '@/modules/conta/services/bd'
import type { Bandeja, FilaRelacion, Papel, ResultadoUnir } from '@/modules/conta/crm/clientes/relaciones/modelo'

export async function leerRelaciones(cuenta: string, partyId: string): Promise<{ filas: FilaRelacion[]; nombres: Map<string, string> }> {
  const { data, error } = await tabla('conta_crm_relacion')
    .select('id, party_id, con_party, con_nombre, papel, porcentaje, detalle, estado, origen, duplicado_id')
    .eq('account_id', cuenta).is('borrado_at', null).or(`party_id.eq.${partyId},con_party.eq.${partyId}`)
  if (error) throw new Error(`No se han podido leer sus relaciones: ${error.message}`)
  const filas = (data ?? []) as FilaRelacion[]
  const otras = [...new Set(filas.flatMap((r) => [r.party_id, r.con_party]).filter((x): x is string => !!x && x !== partyId))]
  const nombres = new Map<string, string>()
  if (otras.length) {
    const r = await tabla('party').select('id, name').eq('account_id', cuenta).in('id', otras)
    if (r.error) throw new Error(`No se han podido leer los nombres de sus relaciones: ${r.error.message}`)
    for (const x of (r.data ?? []) as { id: string; name: string | null }[]) nombres.set(x.id, x.name?.trim() || 'Sin nombre')
  }
  return { filas, nombres }
}

export const leerBandeja = (cuenta: string) => rpc<Bandeja>('conta_crm_bandeja', { p_cuenta: cuenta })

export const verUnir = (cuenta: string, a: string, b: string, duplicado: string | null) =>
  rpc<ResultadoUnir>('conta_crm_unir_ver', { p_cuenta: cuenta, p_a: a, p_b: b, p_duplicado: duplicado })
export const unir = (cuenta: string, a: string, b: string, duplicado: string | null) =>
  rpc<ResultadoUnir>('conta_crm_unir', { p_cuenta: cuenta, p_a: a, p_b: b, p_duplicado: duplicado })
export const deshacerUnion = (cuenta: string, union: string) =>
  rpc<{ frase: string }>('conta_crm_unir_deshacer', { p_cuenta: cuenta, p_union: union })

export const descartarDuplicado = (cuenta: string, id: string) => rpc<void>('conta_crm_duplicado_descartar', { p_cuenta: cuenta, p_id: id })
export const reabrirDuplicado = (cuenta: string, id: string) => rpc<void>('conta_crm_duplicado_reabrir', { p_cuenta: cuenta, p_id: id })
export const relacionarDuplicado = (cuenta: string, id: string, papel: Papel, porcentaje: number | null) =>
  rpc<string>('conta_crm_duplicado_relacionar', { p_cuenta: cuenta, p_id: id, p_papel: papel, p_porcentaje: porcentaje, p_detalle: null })

export interface NuevaRelacion { id: string | null; party: string; conParty: string | null; conNombre: string | null; papel: Papel; porcentaje: number | null; detalle: string | null }
export const guardarRelacion = (cuenta: string, r: NuevaRelacion) =>
  rpc<string>('conta_crm_relacion_guardar', {
    p_cuenta: cuenta, p_id: r.id, p_party: r.party, p_con_party: r.conParty, p_con_nombre: r.conNombre,
    p_papel: r.papel, p_porcentaje: r.porcentaje, p_detalle: r.detalle,
  })
export const decidirRelacion = (cuenta: string, id: string, confirmar: boolean) =>
  rpc<void>('conta_crm_relacion_decidir', { p_cuenta: cuenta, p_id: id, p_confirmar: confirmar })
export const quitarRelacion = (cuenta: string, id: string) => rpc<void>('conta_crm_relacion_borrar', { p_cuenta: cuenta, p_id: id })
