// src/modules/conta/renta/mesa/useMesa.ts
//
// REN3 · Lo que lee la mesa de rentas de un ejercicio. Todas las claves de caché empiezan por ['renta', cuenta].
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as canal from '@/modules/conta/crm/canal'
import { leerTareas } from '@/modules/conta/crm/cobros/api'
import * as api from './api'
import { cifras, columnas, idTarjeta } from './modelo'

export const claveRenta = (cuenta: string) => ['renta', cuenta] as const

export function usePuedoRenta(cuenta: string) {
  return useQuery({ queryKey: [...claveRenta(cuenta), 'puedo'], queryFn: () => api.puedo(cuenta), staleTime: 300_000 })
}

export function useMesa(cuenta: string, ejercicio: number, puedo: boolean) {
  const k = claveRenta(cuenta)
  const pasosQ = useQuery({ queryKey: [...k, 'pasos'], queryFn: () => api.leerPasos(cuenta), enabled: puedo })
  const rentasQ = useQuery({ queryKey: [...k, 'lista', ejercicio], queryFn: () => api.leerRentas(cuenta, ejercicio), enabled: puedo, refetchInterval: 60_000 })
  const ejerciciosQ = useQuery({ queryKey: [...k, 'ejercicios'], queryFn: () => api.leerEjercicios(cuenta), enabled: puedo })
  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], queryFn: () => canal.personas(cuenta), staleTime: 300_000, enabled: puedo })
  const pasos = useMemo(() => pasosQ.data ?? [], [pasosQ.data])
  const rentas = useMemo(() => rentasQ.data ?? [], [rentasQ.data])
  // Solo se pregunta por las tareas de las que siguen vivas.
  const vivas = useMemo(() => {
    const cerrados = new Set(pasos.filter((p) => p.cierre).map((p) => p.id))
    return rentas.filter((r) => r.registro_id && !(r.paso_id && cerrados.has(r.paso_id))).map(idTarjeta).sort()
  }, [pasos, rentas])
  const tareasQ = useQuery({ queryKey: [...k, 'tareas', vivas.join()], queryFn: () => leerTareas(cuenta, vivas), enabled: vivas.length > 0 })
  const leido = rentasQ.dataUpdatedAt
  const cols = useMemo(() => columnas(pasos, rentas, tareasQ.data, new Date(leido)), [pasos, rentas, tareasQ.data, leido])
  return {
    pasos, rentas, cols, cifras: useMemo(() => cifras(cols), [cols]), ejercicios: ejerciciosQ.data ?? [], personas: useMemo(() => personasQ.data ?? [], [personasQ.data]),
    cargando: puedo && (pasosQ.isPending || rentasQ.isPending), error: (pasosQ.error ?? rentasQ.error ?? ejerciciosQ.error ?? personasQ.error ?? tareasQ.error) as Error | null,
  }
}
