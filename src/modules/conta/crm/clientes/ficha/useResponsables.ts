// src/modules/conta/crm/clientes/ficha/useResponsables.ts
//
// FD10 · Quién lleva al cliente en cada área (conta_crm_cliente_responsables), una sola lectura para la cabecera y el lateral.
import { useQuery } from '@tanstack/react-query'
import { leerResponsables } from '@/modules/conta/crm/clientes/ficha/api'

export function claveResponsables(cuenta: string, partyId: string) { return ['crm', cuenta, 'ficha-responsables', partyId] as const }

export function useResponsables(cuenta: string, partyId: string) {
  return useQuery({ queryKey: claveResponsables(cuenta, partyId), staleTime: 60_000, retry: false, queryFn: () => leerResponsables(cuenta, partyId) })
}
