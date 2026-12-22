// FD16 · La disposición de esta ficha: sus secciones ordenadas según el despacho y el tipo del cliente, cuáles están
// ocultas, cuáles van plegadas de serie y el plegado de la persona. Si la base no contesta, la ficha sale como siempre
// (todo a la vista): nunca se oculta nada por un fallo (regla 7); el cajón enseña el error.
import { useCallback, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { SeccionFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { leerDisposicion, leerPlegadoPersona, guardarPlegadoPersona, leerTipoDelCliente } from '@/modules/conta/crm/clientes/ficha/disposicion/apiDisposicion'
import { alternarPlegado, estaPlegada, resolverDisposicion, type FilaDisposicion, type PlegadoPersona } from '@/modules/conta/crm/clientes/ficha/disposicion/modeloDisposicion'

export const claveDisposicion = (cuenta: string | null) => ['crm', cuenta, 'ficha-disposicion']
const SIN_FILAS: FilaDisposicion[] = []

export function useDisposicion({ cuenta, partyId, yo, secciones }: { cuenta: string | null; partyId: string; yo: string | null; secciones: SeccionFicha[] }) {
  const filasQ = useQuery({ queryKey: claveDisposicion(cuenta), enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerDisposicion(cuenta!) })
  const tipoQ = useQuery({ queryKey: ['crm', cuenta, 'ficha-tipo', partyId], enabled: !!cuenta && !!partyId, staleTime: 60_000, queryFn: () => leerTipoDelCliente(cuenta!, partyId) })
  const filas = filasQ.data ?? SIN_FILAS
  const tipo = tipoQ.data ?? ''
  const entradas = useMemo(() => resolverDisposicion(secciones, filas, tipo), [secciones, filas, tipo])
  const ocultas = useMemo(() => new Set(entradas.filter((e) => !e.visible).map((e) => e.id)), [entradas])
  const plegadasDespacho = useMemo(() => new Set(entradas.filter((e) => e.visible && e.plegada).map((e) => e.id)), [entradas])

  const [persona, setPersona] = useState<PlegadoPersona>(() => (cuenta && yo ? leerPlegadoPersona(cuenta, yo) : {}))
  const plegada = useCallback((id: string) => estaPlegada(id, plegadasDespacho, persona), [plegadasDespacho, persona])
  const alternar = useCallback((id: string) => {
    const n = alternarPlegado(id, plegadasDespacho, persona)
    setPersona(n)
    if (cuenta && yo) guardarPlegadoPersona(cuenta, yo, n)
  }, [plegadasDespacho, persona, cuenta, yo])
  const desplegar = useCallback((id: string) => {
    if (!estaPlegada(id, plegadasDespacho, persona)) return
    alternar(id)
  }, [plegadasDespacho, persona, alternar])

  return {
    ordenadas: entradas as (SeccionFicha & { visible: boolean; plegada: boolean })[], ocultas, tipo, filas,
    cargando: filasQ.isLoading || tipoQ.isLoading, error: filasQ.error ? (filasQ.error as Error).message : null,
    plegada, alternar, desplegar,
  }
}
