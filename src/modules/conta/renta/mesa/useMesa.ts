// src/modules/conta/renta/mesa/useMesa.ts
//
// REN3 · Lo que lee la mesa de rentas de un ejercicio. Todas las claves de caché empiezan por ['renta', cuenta].
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as canal from '@/modules/conta/crm/canal'
import { leerTareas } from '@/modules/conta/crm/cobros/api'
import { leerCandidatos, leerPrerentas } from '@/modules/conta/renta/prerenta/api'
import { PRIMER_EJERCICIO, textoAproximado } from '@/modules/conta/renta/prerenta/modelo'
import { leerVistos } from '@/modules/conta/renta/visto/api'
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
  // REN4 · Las pre-rentas, aparte: si no se pueden leer, la mesa sigue y lo dice.
  const preQ = useQuery({ queryKey: [...k, 'prerentas', ejercicio], queryFn: () => leerPrerentas(cuenta, ejercicio), enabled: puedo && ejercicio >= PRIMER_EJERCICIO })
  const prerentas = useMemo(() => new Map((preQ.data ?? []).map((p) => [p.declaracion_id, p])), [preQ.data])
  // REN6 · Lo que Sumied ya sabe de cada una. Aparte: si no se puede leer, la mesa sigue y lo dice.
  const sabeQ = useQuery({ queryKey: [...k, 'sabe', ejercicio], queryFn: () => api.leerSabe(cuenta, ejercicio), enabled: puedo })
  const sabe = useMemo(() => new Map((sabeQ.data ?? []).map((s) => [s.declaracion_id, s])), [sabeQ.data])
  // REN14 · Quién ha contestado en su enlace. Aparte: si no se puede leer, la mesa sigue y lo dice.
  const enlacesQ = useQuery({ queryKey: [...k, 'enlaces', ejercicio], queryFn: () => api.leerEnlaces(cuenta, ejercicio), enabled: puedo, refetchInterval: 60_000 })
  const enlaces = useMemo(() => new Map((enlacesQ.data ?? []).map((e) => [e.declaracion_id, e])), [enlacesQ.data])
  // REN16 · A quién se le ha enseñado el resultado y qué ha contestado. Aparte: si no se puede leer, la mesa sigue y lo dice.
  const vistosQ = useQuery({ queryKey: [...k, 'vistos', ejercicio], queryFn: () => leerVistos(cuenta, ejercicio), enabled: puedo, refetchInterval: 60_000 })
  const vistos = useMemo(() => new Map((vistosQ.data ?? []).map((v) => [v.declaracion_id, v])), [vistosQ.data])
  const autonomosQ = useQuery({ queryKey: [...k, 'autonomos', ejercicio], queryFn: () => leerCandidatos(cuenta, ejercicio), enabled: puedo && ejercicio >= PRIMER_EJERCICIO, staleTime: 300_000 })
  const autonomos = useMemo(() => autonomosQ.data ?? [], [autonomosQ.data])
  const leido = rentasQ.dataUpdatedAt
  const cols = useMemo(() => columnas(pasos, rentas, tareasQ.data, new Date(leido), (id) => {
    const p = prerentas.get(id), cents = p?.resultado_cents ?? null, texto = textoAproximado(cents, p?.detalle.sin130, p?.detalle.modelo, p?.detalle.completa)
    return cents == null || !texto ? null : { texto, cents }
  }), [pasos, rentas, tareasQ.data, leido, prerentas])
  return {
    pasos, rentas, cols, prerentas, sabe, enlaces, vistos, autonomos, leyendoLoDemas: puedo && (sabeQ.isPending || (ejercicio >= PRIMER_EJERCICIO && (preQ.isPending || autonomosQ.isPending))), cifras: useMemo(() => cifras(cols), [cols]), ejercicios: ejerciciosQ.data ?? [], personas: useMemo(() => personasQ.data ?? [], [personasQ.data]),
    cargando: puedo && (pasosQ.isPending || rentasQ.isPending), error: (pasosQ.error ?? rentasQ.error ?? ejerciciosQ.error ?? personasQ.error ?? tareasQ.error ?? preQ.error ?? sabeQ.error ?? enlacesQ.error ?? vistosQ.error ?? autonomosQ.error) as Error | null,
  }
}
