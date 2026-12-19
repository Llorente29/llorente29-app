// src/modules/conta/crm/clientes/ficha/v4/useVecinos.ts
//
// Ficha v4 · J/K y «↑ ↓ N de M»: el anterior y el siguiente de la lista de la que se viene (listaDeOrigen.ts), sea cual sea
// (Activos, Suspendidos, una búsqueda…). Mientras se mira un cliente, sus dos vecinos se precargan (requisito de la obra 2:
// J/K en menos de 100 ms) y la URL cambia sin recargar. Sin lista de origen (un enlace de la Bandeja, de Tareas o compartido)
// no se lee nada más: la apertura directa no paga una lista entera, y los botones dicen por qué están apagados.
import { useCallback, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { leerListaDeOrigen, precargarFicha } from '@/modules/conta/crm/clientes/ficha/v4/listaDeOrigen'
import { vecinosEn } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'

/** Por qué J/K están apagados, para el tooltip; null si funcionan. */
export const SIN_LISTA = 'Sin lista: abre la ficha desde Clientes para ir al anterior y al siguiente con K y J'
export const FUERA_DE_LISTA = 'Este cliente no está en la lista de la que vienes'

export function useVecinos(cuenta: string | null | undefined, partyId: string) {
  const qc = useQueryClient()
  const navegar = useNavigate()
  const lista = useMemo(() => leerListaDeOrigen(), [])
  const vecinos = useMemo(() => vecinosEn(lista, partyId), [lista, partyId])
  const porQueNo = !lista ? SIN_LISTA : !vecinos ? FUERA_DE_LISTA : null

  // Los dos vecinos, precargados mientras se mira este, después del pintado (React Query no relee lo fresco).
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
    vecinos, etiqueta: lista?.etiqueta ?? null, porQueNo,
    anterior: () => ir(vecinos?.anterior ?? null),
    siguiente: () => ir(vecinos?.siguiente ?? null),
  }
}
