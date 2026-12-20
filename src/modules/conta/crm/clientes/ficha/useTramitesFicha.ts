// 20/12 (revisión 2, regla 30) · Una sola lectura de los trámites para toda la ficha: la atención, el resumen de la pestaña
// y la sección Trámites cuentan los mismos días (MOVED_TIME de Bitrix24, si no paso_desde) con los mismos pasos (dias_max).
// Antes la atención leía sin pasos (su «Plazo vencido» nunca contaba) y Trámites sin MOVED_TIME (otros días).
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { leerPasosTramites } from '@/modules/conta/crm/clientes/ficha/apiTramites'
import type { FilaRegistro } from '@/modules/conta/crm/clientes/ficha/modelo'
import { tramitesDe, type Tramite } from '@/modules/conta/crm/clientes/ficha/modeloTramites'
import { useMovidosBitrix } from '@/modules/conta/crm/clientes/ficha/v4/datosReales'

export interface TramitesFicha { lista: Tramite[]; cargando: boolean; errorPasos: boolean }

export function useTramitesFicha(cuenta: string | null, registros: readonly FilaRegistro[] | null, ahora: Date): TramitesFicha {
  const ids = useMemo(() => (registros ?? []).filter((r) => /^t\d+:/.test(r.externo_id ?? '')).map((r) => r.id), [registros])
  const pasosQ = useQuery({ queryKey: ['crm', cuenta, 'tramites', ids], enabled: !!cuenta && ids.length > 0, staleTime: 300_000,
    queryFn: () => leerPasosTramites(cuenta!, ids) })
  const movidosQ = useMovidosBitrix(cuenta, registros)
  const cargando = ids.length > 0 && (pasosQ.isLoading || movidosQ.isLoading)
  const lista = useMemo(() => tramitesDe(registros ?? [], pasosQ.data?.extra ?? [], pasosQ.data?.pasos ?? [], ahora, movidosQ.data ?? new Map()),
    [registros, pasosQ.data, movidosQ.data, ahora])
  const errorPasos = pasosQ.isError
  return useMemo(() => ({ lista, cargando, errorPasos }), [lista, cargando, errorPasos])
}
