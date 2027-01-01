// src/modules/conta/crm/hoy/useParaHoy.ts
//
// Sumied (26/12) · El número de «Hoy» en el menú nuevo: «Para hoy» de lo mío en la pantalla Hoy, con sus mismas lecturas y claves (lo
// leído se comparte) y su misma cuenta (pendientes). El menú no pregunta cada minuto: vuelve a leer si tiene más de cinco.
// HOY4 · Notificaciones que acaban hoy, mensajes que esperan y tareas para hoy, como la tabla (pendiente.ts).

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as canal from '@/modules/conta/crm/canal'
import { useCrmEnElMenu } from '@/modules/conta/crm/useCrmEnElMenu'
import { leerGrupos } from '@/modules/conta/crm/mensajesGrupo'
import { leerBuzon } from '@/modules/conta/notificaciones/api'
import { leerTareasHoy } from './api'
import { pendientes } from './pendiente'

const RATO = 300_000

/** Lo mío para hoy, o null: sin el CRM en el menú, o mientras no se sabe. */
export function useParaHoy(cuentaDada: string | null | undefined, yo: string | null | undefined): number | null {
  const enabled = useCrmEnElMenu() && !!cuentaDada && !!yo
  const cuenta = cuentaDada ?? ''
  const tareasQ = useQuery({ queryKey: ['crm', cuenta, 'hoy', 'tareas'], queryFn: () => leerTareasHoy(cuenta), enabled, staleTime: RATO, retry: 1 })
  const bandejaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'bandeja2'], queryFn: () => canal.bandeja(cuenta), enabled, staleTime: RATO, retry: 1 })
  const externasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'wa-externas'], queryFn: () => canal.externasWa(cuenta), enabled, staleTime: RATO, retry: false })
  const notisQ = useQuery({ queryKey: ['crm', cuenta, 'hoy', 'notificaciones'], queryFn: () => leerBuzon(cuenta, false), enabled, staleTime: RATO, retry: 1 })
  const gruposQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'grupos'], queryFn: () => leerGrupos(cuenta), enabled, staleTime: RATO, retry: 1 })
  const grupos = gruposQ.data, tareas = tareasQ.data, notificaciones = notisQ.data
  const conversaciones = bandejaQ.data
  const externas = externasQ.data
  const listoExternas = externasQ.isSuccess || externasQ.isError
  return useMemo(() => {
    // Con una parte sin leer, el número sería otro: mejor ninguno.
    if (!enabled || !tareas || !conversaciones || !notificaciones || !grupos || !listoExternas) return null
    const mensajes = canal.conExternas(conversaciones, externas ?? [])
    return pendientes({ tareas, mensajes, grupos, notificaciones: notificaciones.filas }).filter((f) => f.usuario === yo).length
  }, [enabled, tareas, grupos, notificaciones, conversaciones, externas, listoExternas, yo])
}
