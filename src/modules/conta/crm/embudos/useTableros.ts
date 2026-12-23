// src/modules/conta/crm/embudos/useTableros.ts
//
// EMB1 · Lo que lee la pantalla «Embudos»: los dos tableros a la vez, para que cada pestaña enseñe su cifra. Las claves de
// caché son las de siempre (['crm', cuenta, 'constituciones' | 'cobros', …]).
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as cons from '@/modules/conta/crm/constituciones/api'
import { cifras as cifrasCons, columnas as columnasCons } from '@/modules/conta/crm/constituciones/modelo'
import * as cob from '@/modules/conta/crm/cobros/api'
import { cifras as cifrasCob, columnas as columnasCob, mesesDe } from '@/modules/conta/crm/cobros/modelo'
import { deCobros, deConstituciones } from './modelo'

export const claveFichas = (cuenta: string, embudo: string | undefined) => ['crm', cuenta, 'constituciones', embudo] as const

export function useConstituciones(cuenta: string) {
  const embQ = useQuery({ queryKey: ['crm', cuenta, 'constituciones', 'embudos'], queryFn: () => cons.leerEmbudos(cuenta) })
  const circe = embQ.data?.circe ?? null
  const anterior = embQ.data?.anterior ?? null
  const fichasQ = useQuery({ queryKey: claveFichas(cuenta, circe?.id), queryFn: () => cons.leerConstituciones(cuenta, circe!.id), enabled: !!circe, refetchInterval: 60_000 })
  const antQ = useQuery({ queryKey: claveFichas(cuenta, anterior?.id), queryFn: () => cons.leerConstituciones(cuenta, anterior!.id), enabled: !!circe && !!anterior })
  const leido = fichasQ.dataUpdatedAt
  const propias = useMemo(() => columnasCons(circe?.pasos ?? [], fichasQ.data ?? [], new Date(leido)), [circe, fichasQ.data, leido])
  const vivas = useMemo(() => propias.filter((c) => !c.paso.cierre).flatMap((c) => c.tarjetas.map((t) => t.id)).sort(), [propias])
  const tareasQ = useQuery({ queryKey: ['crm', cuenta, 'constituciones', 'tareas', vivas.join()], queryFn: () => cob.leerTareas(cuenta, vivas), enabled: vivas.length > 0, refetchInterval: 60_000 })
  return {
    circe, anterior, fichas: fichasQ.data ?? [], deAntes: antQ.data ?? [], cols: useMemo(() => deConstituciones(propias, tareasQ.data, new Date(leido)), [propias, tareasQ.data, leido]), cifras: useMemo(() => cifrasCons(propias), [propias]),
    sinTablero: !!embQ.data && !circe, cargando: embQ.isPending || (!!circe && fichasQ.isPending), error: (embQ.error ?? fichasQ.error ?? antQ.error ?? tareasQ.error) as Error | null,
  }
}

export function useCobros(cuenta: string, empresa: string | null, mesPedido: string | null) {
  const k = ['crm', cuenta, 'cobros', empresa]
  const ajusteQ = useQuery({ queryKey: [...k, 'ajuste'], queryFn: () => cob.leerAjuste(empresa!), enabled: !!empresa })
  const embQ = useQuery({ queryKey: ['crm', cuenta, 'cobros', 'embudo'], queryFn: () => cob.leerEmbudoCobros(cuenta) })
  const emb = embQ.data ?? null
  const tarjetasQ = useQuery({ queryKey: [...k, 'tarjetas', emb?.embudoId], queryFn: () => cob.leerTarjetas(cuenta, emb!.embudoId, empresa!), enabled: !!emb && !!empresa, refetchInterval: 60_000 })
  const notas = useMemo(() => tarjetasQ.data ?? [], [tarjetasQ.data])
  const meses = useMemo(() => mesesDe(notas), [notas])
  // Un mes que no tiene notas (una dirección vieja) no deja la pantalla vacía: se ven todos.
  const mes = mesPedido && meses.includes(mesPedido) ? mesPedido : null
  const delMes = useMemo(() => (mes ? notas.filter((t) => t.datos.mes === mes) : notas), [notas, mes])
  const pasos = useMemo(() => emb?.pasos ?? [], [emb])
  // Solo se pregunta por las tareas de las notas que siguen vivas, no por las cobradas.
  const vivas = useMemo(() => { const c = new Set(pasos.filter((p) => p.cierre).map((p) => p.id)); return notas.filter((t) => t.paso_id && !c.has(t.paso_id)).map((t) => t.id) }, [notas, pasos])
  const tareasQ = useQuery({ queryKey: [...k, 'tareas', vivas.join()], queryFn: () => cob.leerTareas(cuenta, vivas), enabled: vivas.length > 0 })
  const ahora = tarjetasQ.dataUpdatedAt
  const cols = useMemo(() => deCobros(columnasCob(pasos, delMes, tareasQ.data ?? [], new Date(ahora)), new Date(ahora)), [pasos, delMes, tareasQ.data, ahora])
  return {
    ajuste: ajusteQ.data ?? null, ajusteAt: ajusteQ.dataUpdatedAt, notas, meses, mes, cols, cifras: useMemo(() => cifrasCob(pasos, delMes), [pasos, delMes]),
    cargando: embQ.isPending || (!!emb && !!empresa && tarjetasQ.isPending), error: (ajusteQ.error ?? embQ.error ?? tarjetasQ.error ?? tareasQ.error) as Error | null,
  }
}
