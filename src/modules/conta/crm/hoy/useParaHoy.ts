// src/modules/conta/crm/hoy/useParaHoy.ts
//
// Sumied (26/12) · El número de «Hoy» en el menú nuevo: «Para hoy» de lo mío en la pantalla Hoy, con sus mismas lecturas y claves (lo
// leído se comparte) y su misma cuenta (seccionar). El menú no pregunta cada minuto: vuelve a leer si tiene más de cinco.
// HOY2 · Solo lo de hoy: lo atrasado y las fichas sin siguiente paso van aparte en la pantalla, y aquí tampoco cuentan (ni se leen).

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as canal from '@/modules/conta/crm/canal'
import { useCrmEnElMenu } from '@/modules/conta/crm/useCrmEnElMenu'
import { quienLleva } from '@/modules/conta/crm/bandejaModelo'
import { leerTareasHoy } from './api'
import { quienTarea } from './modelo'
import { seccionar } from './secciones'

const RATO = 300_000

/** Lo mío para hoy, o null: sin el CRM en el menú, o mientras no se sabe. */
export function useParaHoy(cuentaDada: string | null | undefined, yo: string | null | undefined): number | null {
  const enabled = useCrmEnElMenu() && !!cuentaDada && !!yo
  const cuenta = cuentaDada ?? ''
  const tareasQ = useQuery({ queryKey: ['crm', cuenta, 'hoy', 'tareas'], queryFn: () => leerTareasHoy(cuenta), enabled, staleTime: RATO, retry: 1 })
  const bandejaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'bandeja2'], queryFn: () => canal.bandeja(cuenta), enabled, staleTime: RATO, retry: 1 })
  const externasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'wa-externas'], queryFn: () => canal.externasWa(cuenta), enabled, staleTime: RATO, retry: false })
  const tareas = tareasQ.data
  const conversaciones = bandejaQ.data
  const externas = externasQ.data
  const listoExternas = externasQ.isSuccess || externasQ.isError
  return useMemo(() => {
    // Con una parte sin leer, el número sería otro: mejor ninguno.
    if (!enabled || !tareas || !conversaciones || !listoExternas) return null
    const mensajes = canal.conExternas(conversaciones, externas ?? [])
    return seccionar({
      tareas: tareas.filter((t) => quienTarea(t) === yo),
      mensajes: mensajes.filter((c) => quienLleva(c) === yo),
    }).hoy.length
  }, [enabled, tareas, conversaciones, externas, listoExternas, yo])
}
