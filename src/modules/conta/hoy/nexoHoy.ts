// src/modules/conta/hoy/nexoHoy.ts
//
// Sumied (26/12) · Lo de Nexo en «Clientes que necesitan algo de ti» (Julio: «dar protagonismo a Nexo si es útil»): por
// empresa, quién le ha escrito y espera respuesta, y sus tareas vencidas. Puro, para la prueba. Con las varas de Nexo (regla
// 31): «sin contestar» es la de su bandeja (enVista) y «vencida», la de sus tareas (plazo).

import { enVista, espera } from '@/modules/conta/crm/bandejaModelo'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import { plazo, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

export interface NexoEmpresa {
  esperan: number
  vencidas: number
  /** «Espera respuesta desde hace 2 días · 1 tarea vencida». */
  texto: string
  urgente: boolean
  /** A la conversación o a la tarea, si solo hay una cosa; si hay más, a su ficha de Nexo. */
  ruta: string
  /** Desde cuándo espera el que más (para ordenar); null si nadie espera. */
  desde: string | null
}

type Conversacion = Pick<FilaBandeja, 'id' | 'registro_id' | 'estado' | 'ultima_entrada_at' | 'externo_crm' | 'externo_hasta'>
type Tarea = Pick<TareaFila, 'id' | 'registro_id' | 'estado' | 'vence_at'>

export const sinContestar = <T extends Conversacion>(xs: readonly T[]): T[] => xs.filter((c) => !!c.registro_id && enVista(c as unknown as FilaBandeja, 'sin_contestar', null))
export const vencidas = <T extends Tarea>(xs: readonly T[], ahora: Date): T[] => xs.filter((t) => !!t.registro_id && plazo(t, ahora) === 'vencidas')

/** `partyDe`: de quién es cada ficha de embudo. `empresaDe`: qué empresa es cada cliente de Nexo. */
export function nexoPorEmpresa(d: {
  conversaciones: readonly Conversacion[]; tareas: readonly Tarea[]
  partyDe: ReadonlyMap<string, string>; empresaDe: ReadonlyMap<string, string>
  ficha: (party: string) => string; ahora: Date
}): Map<string, NexoEmpresa> {
  const por = new Map<string, { party: string; conv: Conversacion[]; tareas: Tarea[] }>()
  const suya = (registro: string | null) => {
    const party = registro ? d.partyDe.get(registro) : undefined
    const empresa = party ? d.empresaDe.get(party) : undefined
    if (!party || !empresa) return null
    const x = por.get(empresa) ?? { party, conv: [], tareas: [] }
    por.set(empresa, x)
    return x
  }
  for (const c of sinContestar(d.conversaciones)) suya(c.registro_id)?.conv.push(c)
  for (const t of vencidas(d.tareas, d.ahora)) suya(t.registro_id)?.tareas.push(t)
  return new Map([...por].map(([empresa, x]): [string, NexoEmpresa] => {
    const primera = [...x.conv].sort((a, b) => (a.ultima_entrada_at ?? '9').localeCompare(b.ultima_entrada_at ?? '9'))[0] as Conversacion | undefined
    const e = primera ? espera(primera, d.ahora) : null
    const partes: string[] = []
    if (primera) partes.push(`${x.conv.length === 1 ? 'Espera respuesta' : `${x.conv.length} esperan respuesta`}${e ? ` desde hace ${e.texto}` : ''}`)
    if (x.tareas.length > 0) partes.push(`${x.tareas.length} ${x.tareas.length === 1 ? 'tarea vencida' : 'tareas vencidas'}`)
    const una = x.conv.length + x.tareas.length === 1
    return [empresa, {
      esperan: x.conv.length, vencidas: x.tareas.length, texto: partes.join(' · '), urgente: x.tareas.length > 0 || (e?.urgente ?? false),
      ruta: una && primera ? `/conta/crm?conversacion=${primera.id}` : una ? `/conta/crm/tareas?tarea=${x.tareas[0].id}` : d.ficha(x.party),
      desde: primera?.ultima_entrada_at ?? null,
    }]
  }))
}
