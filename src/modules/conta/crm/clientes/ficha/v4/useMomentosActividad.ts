// Revisión 2 (20/12, regla 30) · La lista de Actividad, una sola vez: la pinta la sección y la cuenta la pestaña («Actividad
// 23»). Antes la pestaña contaba actividadTotal + notas (sin facturas ni notas de cargo, y con los cambios técnicos que la
// sección ya no enseña): dos cifras para la misma lista. Las lecturas son las mismas que antes (react-query las comparte).
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as canal from '@/modules/conta/crm/canal'
import { useConversacionCobro } from '@/modules/conta/crm/clientes/ficha/datosConversacionCobro'
import { lineaDeTiempo, type Momento } from '@/modules/conta/crm/clientes/ficha/modelo'
import type { DatosFicha360 } from '@/modules/conta/crm/clientes/ficha/api'
import { useAvisosFicha } from '@/modules/conta/crm/clientes/ficha/avisos/datosAvisos'
import { momentosDeDescartes } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import { useCobrosFicha } from '@/modules/conta/crm/clientes/ficha/datosCobrosFicha'
import { facturasDe } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { momentosDeFacturas, momentosDeNotas, sinCambiosTecnicos, type NotaMomento } from '@/modules/conta/crm/clientes/ficha/v4/momentosReales'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'

export function useMomentosActividad(a: { cuenta: string; partyId: string; datos: DatosFicha360 | null; notasCargo: readonly NotaMomento[] | null; ahora: Date; formaCobro?: string | null }): Momento[] {
  const { cuenta, partyId, datos: d, notasCargo, ahora, formaCobro = null } = a
  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], enabled: !!cuenta, staleTime: 300_000, queryFn: () => canal.personas(cuenta) })
  const autores = useMemo(() => new Map((personasQ.data ?? []).map((p) => [p.user_id, p.nombre])), [personasQ.data])
  const cobro = useConversacionCobro(cuenta, partyId).data
  const avisosQ = useAvisosFicha(cuenta, partyId)
  const descartes = useMemo(() => momentosDeDescartes(avisosQ.data?.historial ?? []), [avisosQ.data])
  const extra = useCobrosFicha(cuenta, partyId, hoyEnMadrid(ahora))
  const reales = useMemo(() => [
    ...momentosDeNotas(notasCargo ?? []),
    ...(extra.data ? momentosDeFacturas(facturasDe(extra.data.facturasCegid, extra.data.facturasSumied), formaCobro) : []),
  ], [notasCargo, extra.data, formaCobro])
  // «Creada: <su ficha>» (que se creó la ficha de embudo, desde Sumied) no es nada del cliente; «Creada en Bitrix24: …» sí.
  return useMemo(() => {
    if (!d) return []
    const todos = lineaDeTiempo(d.actividad, d.registros, d.notas, autores, [...(cobro ?? []), ...descartes, ...reales])
    return sinCambiosTecnicos(todos.filter((m) => !(m.clase === 'cambio' && m.titulo.startsWith('Creada: '))))
  }, [d, autores, cobro, descartes, reales])
}
