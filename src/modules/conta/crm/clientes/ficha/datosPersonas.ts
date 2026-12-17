// FD8 · Lectura del contexto de las otras fichas de «Personas y empresas». SOLO `select` y siempre con account_id (regla 9).
// Tabla y columnas, comprobadas contra supabase/migrations/20261214T1600_crm21_identidad.sql (regla 40):
//   conta_crm_cliente_estado (party_id, account_id, estado, revisar, solo_renta)
//   conta_recibo (account_id, party_id, company_id, mes, numero, estado, total_cent, cobrar_cent): la nota de cargo, de donde sale «lo que paga»
import { useQuery } from '@tanstack/react-query'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import type { EstadoOtraFicha, NotaDeOtra } from '@/modules/conta/crm/clientes/ficha/modeloPersonas'

export interface ContextoDeOtras { estados: Map<string, EstadoOtraFicha>; notas: Map<string, NotaDeOtra[]> }

export async function leerEstadosOtras(cuenta: string, ids: readonly string[]): Promise<ContextoDeOtras> {
  const fuera: ContextoDeOtras = { estados: new Map(), notas: new Map() }
  if (ids.length === 0) return fuera
  const [e, n] = await Promise.all([
    tabla('conta_crm_cliente_estado').select('party_id, estado, revisar, solo_renta').eq('account_id', cuenta).in('party_id', [...ids]),
    tabla('conta_recibo').select('party_id, mes, numero, estado, total_cent, cobrar_cent').eq('account_id', cuenta).in('party_id', [...ids]).order('mes', { ascending: false }).limit(60 * ids.length),
  ])
  if (e.error) throw new Error(mensaje('No se ha podido leer el estado de las fichas relacionadas', e.error))
  if (n.error) throw new Error(mensaje('No se han podido leer las notas de cargo de las fichas relacionadas', n.error))
  for (const x of (e.data ?? []) as EstadoOtraFicha[]) fuera.estados.set(x.party_id, x)
  for (const x of (n.data ?? []) as (NotaDeOtra & { party_id: string })[]) fuera.notas.set(x.party_id, [...(fuera.notas.get(x.party_id) ?? []), x])
  return fuera
}

export const useEstadosOtras = (cuenta: string, ids: readonly string[]) => {
  const clave = [...ids].sort().join(',')
  return useQuery({ queryKey: ['crm', cuenta, 'relaciones', 'estados', clave], staleTime: 60_000, queryFn: () => leerEstadosOtras(cuenta, ids) })
}
