// FD8 · Lectura del contexto de las otras fichas de «Personas y empresas». SOLO `select` y siempre con account_id (regla 9).
// Tabla y columnas, comprobadas contra supabase/migrations/20261214T1600_crm21_identidad.sql (regla 40):
//   conta_crm_cliente_estado (party_id, account_id, estado, revisar, cobro_al_mes, solo_renta)
import { useQuery } from '@tanstack/react-query'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import type { EstadoOtraFicha } from '@/modules/conta/crm/clientes/ficha/modeloPersonas'

export async function leerEstadosOtras(cuenta: string, ids: readonly string[]): Promise<Map<string, EstadoOtraFicha>> {
  const fuera = new Map<string, EstadoOtraFicha>()
  if (ids.length === 0) return fuera
  const r = await tabla('conta_crm_cliente_estado').select('party_id, estado, revisar, cobro_al_mes, solo_renta').eq('account_id', cuenta).in('party_id', [...ids])
  if (r.error) throw new Error(mensaje('No se ha podido leer el estado de las fichas relacionadas', r.error))
  for (const x of (r.data ?? []) as EstadoOtraFicha[]) fuera.set(x.party_id, x)
  return fuera
}

export const useEstadosOtras = (cuenta: string, ids: readonly string[]) => {
  const clave = [...ids].sort().join(',')
  return useQuery({ queryKey: ['crm', cuenta, 'relaciones', 'estados', clave], staleTime: 60_000, queryFn: () => leerEstadosOtras(cuenta, ids) })
}
