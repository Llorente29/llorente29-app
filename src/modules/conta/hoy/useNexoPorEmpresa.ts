// src/modules/conta/hoy/useNexoPorEmpresa.ts
//
// Sumied (26/12) · Lo que lee nexoHoy.ts. Las conversaciones y las tareas, con las mismas claves que «Hoy» de Nexo y su
// bandeja (si ya están leídas, no se vuelven a leer); de quién es cada una, solo de las que salen.

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as canal from '@/modules/conta/crm/canal'
import { rutaFichaCliente } from '@/modules/conta/crm/clientes/ficha/cobros'
import * as tareasApi from '@/modules/conta/crm/tareas/api'
import { useCrmEnElMenu } from '@/modules/conta/crm/useCrmEnElMenu'
import { mensaje, tabla } from '@/modules/conta/services/bd'
import { nexoPorEmpresa, sinContestar, vencidas, type NexoEmpresa } from './nexoHoy'

const RATO = 300_000
const POR_LECTURA = 100

async function porTrozos<T>(ids: readonly string[], leer: (xs: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const fuera: T[] = []
  for (let i = 0; i < ids.length; i += POR_LECTURA) {
    const { data, error } = await leer(ids.slice(i, i + POR_LECTURA))
    if (error) throw new Error(mensaje('No se ha podido leer de quién es cada conversación', error))
    fuera.push(...((data ?? []) as T[]))
  }
  return fuera
}

async function leerDuenos(cuenta: string, registros: readonly string[]) {
  const fichas = await porTrozos<{ id: string; party_id: string | null }>(registros, (xs) => tabla('conta_crm_registro').select('id, party_id').eq('account_id', cuenta).in('id', xs))
  const partyDe = new Map(fichas.flatMap((f) => (f.party_id ? [[f.id, f.party_id] as const] : [])))
  const enlaces = await porTrozos<{ party_id: string; company_id: string | null }>([...new Set(partyDe.values())], (xs) => tabla('conta_despacho_empresa').select('party_id, company_id').eq('account_id', cuenta).in('party_id', xs))
  return { partyDe, empresaDe: new Map(enlaces.flatMap((e) => (e.company_id ? [[e.party_id, e.company_id] as const] : []))) }
}

/** Por empresa, lo que espera en Nexo. `por` null: sin Nexo en el menú o mientras se lee. `fallo`: no se ha podido leer. */
export function useNexoPorEmpresa(cuenta: string | null | undefined): { conNexo: boolean; por: ReadonlyMap<string, NexoEmpresa> | null; fallo: boolean } {
  const conNexo = useCrmEnElMenu() && !!cuenta
  const c = cuenta ?? ''
  const tareasQ = useQuery({ queryKey: ['crm', c, 'hoy', 'tareas'], queryFn: () => tareasApi.leerTareas(c, 'todas', {}, 2000), enabled: conNexo, staleTime: RATO, retry: 1 })
  const bandejaQ = useQuery({ queryKey: ['crm', c, 'canal', 'bandeja2'], queryFn: () => canal.bandeja(c), enabled: conNexo, staleTime: RATO, retry: 1 })
  const externasQ = useQuery({ queryKey: ['crm', c, 'canal', 'wa-externas'], queryFn: () => canal.externasWa(c), enabled: conNexo, staleTime: RATO, retry: false })
  const listo = !!tareasQ.data && !!bandejaQ.data && !externasQ.isPending
  const salen = useMemo(() => {
    if (!listo) return null
    const ahora = new Date()
    return { ahora, conversaciones: sinContestar(canal.conExternas(bandejaQ.data ?? [], externasQ.data ?? [])), tareas: vencidas(tareasQ.data ?? [], ahora) }
  }, [listo, bandejaQ.data, externasQ.data, tareasQ.data])
  const registros = useMemo(() => [...new Set([...(salen?.conversaciones ?? []), ...(salen?.tareas ?? [])].flatMap((x) => (x.registro_id ? [x.registro_id] : [])))].sort(), [salen])
  const duenosQ = useQuery({ queryKey: ['crm', c, 'hoy-despacho', 'duenos', registros], queryFn: () => leerDuenos(c, registros), enabled: conNexo && salen !== null, staleTime: RATO, retry: 1 })
  const por = useMemo(() => (salen && duenosQ.data ? nexoPorEmpresa({ ...salen, ...duenosQ.data, ficha: rutaFichaCliente }) : null), [salen, duenosQ.data])
  return { conNexo, por, fallo: conNexo && (tareasQ.isError || bandejaQ.isError || duenosQ.isError) }
}
