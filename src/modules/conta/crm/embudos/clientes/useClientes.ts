// src/modules/conta/crm/embudos/clientes/useClientes.ts
//
// EMB2 · Lo que lee «Clientes nuevos»: los embudos que hay, el elegido con sus pasos y sus fichas, la próxima tarea de cada
// una y quién espera contestación. Las tareas y los mensajes, solo con la pestaña delante.
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { leerTareas } from '@/modules/conta/crm/cobros/api'
import * as api from './api'
import { columnasClientes, type Prospecto } from './modelo'

export const claveClientes = (cuenta: string) => ['crm', cuenta, 'embudo-clientes'] as const
export const claveProspectos = (cuenta: string, embudo: string | undefined, todos: boolean) => [...claveClientes(cuenta), 'fichas', embudo, todos] as const
const NADA: never[] = []

export function useClientes(cuenta: string, { embudo, ficha, todos, delante }: { embudo: string | null; ficha: string | null; todos: boolean; delante: boolean }) {
  const k = claveClientes(cuenta)
  const fuentesQ = useQuery({ queryKey: [...k, 'fuentes'], queryFn: () => api.leerFuentes(cuenta), staleTime: 300_000 })
  const fuentes = fuentesQ.data ?? NADA
  const fuente = fuentes.find((f) => f.id === embudo) ?? fuentes[0] ?? null
  const pasosQ = useQuery({ queryKey: [...k, 'pasos', fuente?.id], queryFn: () => api.leerPasos(cuenta, fuente!.id), enabled: !!fuente, staleTime: 300_000 })
  const camposQ = useQuery({ queryKey: [...k, 'campos', fuente?.objetoId], queryFn: () => api.leerCampos(cuenta, fuente!.objetoId), enabled: !!fuente, staleTime: 300_000 })
  const fichasQ = useQuery({ queryKey: claveProspectos(cuenta, fuente?.id, todos), queryFn: () => api.leerProspectos(cuenta, fuente!.id, pasosQ.data!, todos), enabled: !!fuente && !!pasosQ.data, refetchInterval: 60_000 })
  // Una que cerró hace más de 90 días no viene con las demás: si se pide por su dirección, se lee aparte.
  const falta = !!ficha && fichasQ.isSuccess && !fichasQ.data.some((f) => f.id === ficha)
  const unaQ = useQuery({ queryKey: [...k, 'una', fuente?.id, ficha], queryFn: () => api.leerProspecto(cuenta, fuente!.id, ficha!), enabled: delante && falta })
  const fichas = useMemo<Prospecto[]>(() => { const l = fichasQ.data ?? NADA; return falta && unaQ.data ? [...l, unaQ.data] : l }, [fichasQ.data, falta, unaQ.data])
  const pasos = pasosQ.data ?? NADA
  const campos = camposQ.data ?? NADA
  const vivas = useMemo(() => { const cierran = new Set(pasos.filter((p) => p.cierre).map((p) => p.id)); return fichas.filter((f) => !f.paso_id || !cierran.has(f.paso_id)).map((f) => f.id).sort() }, [fichas, pasos])
  const tareasQ = useQuery({ queryKey: [...k, 'tareas', vivas.join()], queryFn: () => leerTareas(cuenta, vivas), enabled: delante && fichasQ.isSuccess, refetchInterval: 60_000, placeholderData: (antes) => antes })
  const esperanQ = useQuery({ queryKey: [...k, 'sin-contestar'], queryFn: () => api.leerSinContestar(cuenta), enabled: delante && !!fuente, refetchInterval: 60_000 })
  // EMB3 · Los embudos de Sumied, para las pestañas y para pasar de uno a otro.
  const suyos = useMemo(() => fuentes.filter((f) => !f.deBitrix).map((f) => f.id), [fuentes])
  const resumenQ = useQuery({ queryKey: [...k, 'resumen', suyos.join()], queryFn: () => api.leerResumen(cuenta, suyos), enabled: suyos.length > 0, refetchInterval: 60_000, placeholderData: (antes) => antes })
  const ahora = fichasQ.dataUpdatedAt
  const cols = useMemo(() => (pasos.length ? columnasClientes(pasos, fichas, tareasQ.data, new Set(esperanQ.data ?? NADA), campos, new Date(ahora)) : NADA), [pasos, fichas, tareasQ.data, esperanQ.data, campos, ahora])
  return {
    resumen: resumenQ.data ?? null, resumenAt: resumenQ.dataUpdatedAt, fuentes, fuente, pasos, campos, cols, fuentesListas: fuentesQ.isFetched, sinTablero: fuentesQ.isSuccess && !fuentes.some((f) => !f.deBitrix),
    cargando: fuentesQ.isPending || (!!fuente && (pasosQ.isPending || fichasQ.isPending)) || (falta && unaQ.isPending && delante),
    error: (fuentesQ.error ?? pasosQ.error ?? camposQ.error ?? fichasQ.error ?? unaQ.error ?? tareasQ.error ?? esperanQ.error ?? resumenQ.error) as Error | null,
  }
}
