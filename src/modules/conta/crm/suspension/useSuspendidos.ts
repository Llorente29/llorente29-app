// src/modules/conta/crm/suspension/useSuspendidos.ts
//
// SUS1 · Los clientes suspendidos de la cuenta, una sola lectura para la lista, Ctrl K y la bandeja (cambian poco: el día
// de la suspensión y al pagar). Si falla, las pantallas siguen sin la marca y lo dicen donde la enseñan.
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { leerSuspendidos } from '@/modules/conta/crm/suspension/api'
import { indexar } from '@/modules/conta/crm/suspension/modelo'

export const claveSuspendidos = (cuenta: string | null | undefined) => ['crm', cuenta, 'suspendidos'] as const

export function useSuspendidos(cuenta: string | null | undefined) {
  const q = useQuery({ queryKey: claveSuspendidos(cuenta), enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerSuspendidos(cuenta!) })
  const indice = useMemo(() => indexar(q.data ?? []), [q.data])
  return { ...q, indice }
}
