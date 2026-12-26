// src/modules/conta/bandeja/useSinContestarCrm.ts
//
// Las conversaciones del CRM sin contestar, para la fila de Revisar y para el contador del menú nuevo: una sola cuenta.

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as canalCrm from '@/modules/conta/crm/canal'
import { useCrmEnElMenu } from '@/modules/conta/crm/useCrmEnElMenu'
import { resumenCrm, type ResumenCrm } from './bandeja'

export type CargaCrm = { estado: 'cargando' } | { estado: 'listo'; r: ResumenCrm } | { estado: 'error'; texto: string }

/**
 * 21/12 · Las conversaciones sin contestar del CRM (correo y WhatsApp), con las mismas lecturas y claves que la bandeja
 * del CRM (se comparte lo leído). Solo si la persona tiene el CRM en el menú: sin él, null y no se pide nada.
 * `cada`: cada cuánto se vuelve a leer; false (el menú), solo si lo leído tiene más de cinco minutos.
 */
export function useSinContestarCrm(cuenta: string | null | undefined, cada: number | false = 60_000): CargaCrm | null {
  const conCrm = useCrmEnElMenu()
  const activo = conCrm && !!cuenta
  const listaQ = useQuery({
    queryKey: ['crm', cuenta, 'canal', 'bandeja2'], queryFn: () => canalCrm.bandeja(cuenta as string), enabled: activo, refetchInterval: cada, staleTime: cada === false ? 300_000 : undefined, retry: 1,
  })
  // Como en el CRM: si no se puede saber qué viene de Bitrix24, se cuentan todas.
  const externasQ = useQuery({
    queryKey: ['crm', cuenta, 'canal', 'wa-externas'], queryFn: () => canalCrm.externasWa(cuenta as string), enabled: activo, refetchInterval: cada, staleTime: cada === false ? 300_000 : undefined, retry: false,
  })
  const lista = listaQ.data
  const externas = externasQ.data
  const listoExternas = externasQ.isSuccess || externasQ.isError
  return useMemo((): CargaCrm | null => {
    if (!activo) return null
    if (listaQ.isError && !lista) return { estado: 'error', texto: listaQ.error instanceof Error ? listaQ.error.message : String(listaQ.error) }
    if (!lista || !listoExternas) return { estado: 'cargando' }
    return { estado: 'listo', r: resumenCrm(lista, externas ?? []) }
  }, [activo, lista, externas, listoExternas, listaQ.isError, listaQ.error])
}
