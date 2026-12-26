// src/modules/conta/crm/hoy/useParaHoy.ts
//
// Sumied (26/12) · El número de «Hoy» en el menú nuevo: «Lo mío» de la pantalla Hoy, con sus mismas lecturas y claves (lo
// leído se comparte) y su misma cuenta (totales). El menú no pregunta cada minuto: vuelve a leer si tiene más de cinco.

import { useMemo } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import * as canal from '@/modules/conta/crm/canal'
import * as tareasApi from '@/modules/conta/crm/tareas/api'
import { useCrmEnElMenu } from '@/modules/conta/crm/useCrmEnElMenu'
import { leerFichasHoy } from './api'
import { totales, type FichasHoy } from './modelo'

const RATO = 300_000

/** Lo mío para hoy, o null: sin el CRM en el menú, o mientras no se sabe. */
export function useParaHoy(cuentaDada: string | null | undefined, yo: string | null | undefined): number | null {
  const enabled = useCrmEnElMenu() && !!cuentaDada && !!yo
  const cuenta = cuentaDada ?? ''
  const tareasQ = useQuery({ queryKey: ['crm', cuenta, 'hoy', 'tareas'], queryFn: () => tareasApi.leerTareas(cuenta, 'todas', {}, 2000), enabled, staleTime: RATO, retry: 1 })
  const bandejaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'bandeja2'], queryFn: () => canal.bandeja(cuenta), enabled, staleTime: RATO, retry: 1 })
  const externasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'wa-externas'], queryFn: () => canal.externasWa(cuenta), enabled, staleTime: RATO, retry: false })
  const fichasQ = useInfiniteQuery({
    queryKey: ['crm', cuenta, 'hoy', 'fichas', 'yo'],
    queryFn: ({ pageParam }: { pageParam: number }) => leerFichasHoy(cuenta, 'yo', pageParam),
    initialPageParam: 0,
    getNextPageParam: (ultima: FichasHoy, todas: FichasHoy[]) => {
      const llevo = todas.reduce((n, p) => n + p.filas.length, 0)
      return llevo < ultima.parados ? llevo : undefined
    },
    enabled, staleTime: RATO, retry: 1,
  })
  const tareas = tareasQ.data
  const conversaciones = bandejaQ.data
  const externas = externasQ.data
  const fichas = fichasQ.data?.pages[0]
  const listoExternas = externasQ.isSuccess || externasQ.isError
  return useMemo(() => {
    // Con una parte sin leer, el número sería otro: mejor ninguno.
    if (!enabled || !tareas || !conversaciones || !fichas || !listoExternas) return null
    const mensajes = canal.conExternas(conversaciones, externas ?? [])
    return totales({
      tareas: tareas.filter((t) => t.responsable_id === yo),
      mensajes: mensajes.filter((c) => (c.responsable ?? c.ficha_responsable) === yo),
      fichas,
    }).paraHoy
  }, [enabled, tareas, conversaciones, externas, listoExternas, fichas, yo])
}
