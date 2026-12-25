// src/modules/conta/renta/mesa/useGuia.ts
//
// REN6 · La guía de la campaña para el inicio y los clientes: lo que lee la mesa, a quién se le podría hacer y quién repite, y el plan que sale.
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { diaMes } from '@/modules/conta/lib/formato'
import { empezo, FECHAS } from '@/modules/conta/renta/inicio/modelo'
import * as api from './api'
import { clientesDe, planDe, siguientesDe } from './guia'
import { hoyEnMadrid } from './modelo'
import { claveRenta, useMesa } from './useMesa'

/** Si ya se puede presentar, y desde qué día, dicho. */
export function fechasDe(ejercicio: number, ahora: Date) {
  const f = FECHAS[ejercicio]?.empieza
  return { empezada: empezo(ejercicio, hoyEnMadrid(ahora)), empieza: f ? diaMes(f) : null }
}

export function useGuia(cuenta: string, ejercicio: number, ahora: Date) {
  const M = useMesa(cuenta, ejercicio, true), k = claveRenta(cuenta)
  const candidatosQ = useQuery({ queryKey: [...k, 'guia-candidatos', ejercicio], queryFn: () => api.leerCandidatos(cuenta, ejercicio), staleTime: 60_000 })
  // Si no se puede leer quién repite, la guía sigue con lo demás y lo dice.
  const conocidosQ = useQuery({ queryKey: [...k, 'conocidos', ejercicio], queryFn: () => api.leerConocidos(cuenta, ejercicio), staleTime: 300_000 })
  const candidatos = candidatosQ.data, conocidos = conocidosQ.data
  const { cols, rentas, sabe, prerentas, enlaces, vistos, autonomos } = M
  const clientes = useMemo(() => clientesDe({ cols, rentas, sabe, prerentas, candidatos: candidatos ?? [], conocidos: conocidos ?? [], autonomos, ejercicio }),
    [cols, rentas, sabe, prerentas, candidatos, conocidos, autonomos, ejercicio])
  const { empezada, empieza } = useMemo(() => fechasDe(ejercicio, ahora), [ejercicio, ahora])
  const plan = useMemo(() => planDe({ clientes, rentas, cols, autonomos, empezada, empieza }), [clientes, rentas, cols, autonomos, empezada, empieza])
  const siguientes = useMemo(() => siguientesDe({ enlaces, vistos, clientes, rentas, cols, empezada, empieza }), [enlaces, vistos, clientes, rentas, cols, empezada, empieza])
  return {
    M, clientes, plan, siguientes, sinFicha: useMemo(() => (conocidos ?? []).filter((f) => !f.cliente), [conocidos]),
    leyendo: M.cargando || M.leyendoLoDemas || candidatosQ.isPending || conocidosQ.isPending,
    error: M.error ?? (candidatosQ.error as Error | null) ?? (conocidosQ.error as Error | null),
  }
}
