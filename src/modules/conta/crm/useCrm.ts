// src/modules/conta/crm/useCrm.ts
//
// CRM03 · Los datos del CRM con React Query: la caché evita pedir dos veces lo mismo y cada cambio invalida solo lo
// suyo (el embudo, el historial de esa ficha, las reglas).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from '@/modules/conta/crm/api'

const k = {
  plantillas: ['crm', 'plantillas'] as const,
  objetos: (c: string) => ['crm', c, 'objetos'] as const,
  embudos: (c: string, o: string) => ['crm', c, 'embudos', o] as const,
  pasos: (c: string, e: string) => ['crm', c, 'pasos', e] as const,
  atributos: (c: string, o: string) => ['crm', c, 'atributos', o] as const,
  fichas: (c: string, e: string) => ['crm', c, 'fichas', e] as const,
  historial: (r: string) => ['crm', 'ficha', r, 'historial'] as const,
  ejecuciones: (r: string) => ['crm', 'ficha', r, 'ejecuciones'] as const,
  reglas: (c: string, o: string) => ['crm', c, 'reglas', o] as const,
  ajuste: (c: string) => ['crm', c, 'ajuste'] as const,
}

export const usePlantillas = () => useQuery({ queryKey: k.plantillas, queryFn: api.leerPlantillas, staleTime: 3_600_000 })
export const useObjetos = (c: string | null) =>
  useQuery({ queryKey: k.objetos(c ?? ''), queryFn: () => api.leerObjetos(c!), enabled: !!c })
export const useEmbudos = (c: string | null, o: string | null) =>
  useQuery({ queryKey: k.embudos(c ?? '', o ?? ''), queryFn: () => api.leerEmbudos(c!, o!), enabled: !!c && !!o })
export const usePasos = (c: string | null, e: string | null) =>
  useQuery({ queryKey: k.pasos(c ?? '', e ?? ''), queryFn: () => api.leerPasos(c!, e!), enabled: !!c && !!e })
export const useAtributos = (c: string | null, o: string | null) =>
  useQuery({ queryKey: k.atributos(c ?? '', o ?? ''), queryFn: () => api.leerAtributos(c!, o!), enabled: !!c && !!o })
export const useFichas = (c: string | null, e: string | null) =>
  useQuery({ queryKey: k.fichas(c ?? '', e ?? ''), queryFn: () => api.leerFichasDelEmbudo(c!, e!), enabled: !!c && !!e })
export const useHistorial = (r: string | null) =>
  useQuery({ queryKey: k.historial(r ?? ''), queryFn: () => api.leerHistorial(r!), enabled: !!r })
export const useEjecuciones = (r: string | null) =>
  useQuery({ queryKey: k.ejecuciones(r ?? ''), queryFn: () => api.leerEjecuciones(r!), enabled: !!r, refetchInterval: 15_000 })
export const useReglas = (c: string | null, o: string | null) =>
  useQuery({ queryKey: k.reglas(c ?? '', o ?? ''), queryFn: () => api.leerReglas(c!, o!), enabled: !!c && !!o })
export const useAjuste = (c: string | null) =>
  useQuery({ queryKey: k.ajuste(c ?? ''), queryFn: () => api.leerAjuste(c!), enabled: !!c })

/** Una escritura del CRM: al acabar, vuelve a leer lo del CRM de la cuenta (y la ficha abierta). */
export function useEscribir<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries({ queryKey: ['crm'] }) })
}
