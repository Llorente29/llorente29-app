// src/modules/conta/crm/clientes/ficha/v4/useVecinos.ts
//
// Ficha v4 · J/K y «↑ ↓ N de M»: el anterior y el siguiente de la lista de la que se viene (listaDeOrigen.ts). Mientras se
// mira un cliente, sus dos vecinos se precargan (requisito de la obra 2: J/K en menos de 100 ms), y la URL cambia sin
// recargar (navigate de React Router). Sin lista guardada, la de Clientes · Activos por nombre.
import { useCallback, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { leerClientes } from '@/modules/conta/crm/clientes/api'
import { cumple, ordenarClientes } from '@/modules/conta/crm/clientes/modelo'
import { leerListaDeOrigen, precargarFicha } from '@/modules/conta/crm/clientes/ficha/v4/listaDeOrigen'
import { vecinosEn, type ListaDeOrigen } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'

export function useVecinos(cuenta: string | null | undefined, partyId: string) {
  const qc = useQueryClient()
  const navegar = useNavigate()
  const guardada = useMemo(() => leerListaDeOrigen(), [])
  const enGuardada = !!guardada && guardada.ids.includes(partyId)
  // Sin lista (o con una en la que no está), la de Activos: la misma lectura y clave que la pantalla de Clientes.
  const todos = useQuery({ queryKey: ['crm', cuenta, 'clientes'], enabled: !!cuenta && !enGuardada, staleTime: 60_000, queryFn: () => leerClientes(cuenta!) })
  const lista: ListaDeOrigen | null = useMemo(() => {
    if (enGuardada) return guardada
    if (!todos.data) return null
    return { ids: ordenarClientes(todos.data.filter((c) => cumple(c, 'activos')), 'nombre').map((c) => c.id), etiqueta: 'Clientes · Activos' }
  }, [enGuardada, guardada, todos.data])
  const vecinos = useMemo(() => vecinosEn(lista, partyId), [lista, partyId])

  // Los dos vecinos, precargados mientras se mira este (no se repiten: React Query no relee lo fresco).
  useEffect(() => {
    if (!vecinos) return
    const t = window.setTimeout(() => { precargarFicha(qc, cuenta, vecinos.siguiente); precargarFicha(qc, cuenta, vecinos.anterior) }, 150)
    return () => window.clearTimeout(t)
  }, [qc, cuenta, vecinos])

  const ir = useCallback((id: string | null) => {
    if (!id) return
    performance.mark?.('ficha-jk')
    navegar(rutaConta(`crm/clientes/${encodeURIComponent(id)}`))
  }, [navegar])
  return {
    vecinos, etiqueta: lista?.etiqueta ?? null,
    anterior: () => ir(vecinos?.anterior ?? null),
    siguiente: () => ir(vecinos?.siguiente ?? null),
  }
}
