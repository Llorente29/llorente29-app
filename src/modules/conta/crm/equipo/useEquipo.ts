// src/modules/conta/crm/equipo/useEquipo.ts
//
// CRM08 · El equipo de la cuenta, una sola vez para todo el CRM (tareas, bandeja, fichas…). 50 minutos de vida: las
// fotos van firmadas para una hora.
import { useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { leerEquipo } from '@/modules/conta/crm/equipo/api'
import { personaDeUsuario, type PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'

const VACIO: PersonaEquipo[] = []

export function useEquipo(cuenta: string | null | undefined) {
  const q = useQuery({
    queryKey: ['crm', cuenta, 'equipo'], enabled: !!cuenta, staleTime: 50 * 60_000, refetchInterval: 50 * 60_000,
    queryFn: () => leerEquipo(cuenta!),
  })
  const equipo = q.data ?? VACIO
  const persona = useCallback((userId: string | null | undefined) => personaDeUsuario(equipo, userId), [equipo])
  return { ...q, equipo, persona }
}
