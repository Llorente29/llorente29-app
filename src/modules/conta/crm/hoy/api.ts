// src/modules/conta/crm/hoy/api.ts
//
// CRM12 · Lo que «Hoy» pide a la base que no pedía ninguna otra pantalla: las fichas abiertas, lo que hay en juego y
// las paradas sin tarea abierta (20261213T0645, con la RLS de quien llama). Las tareas y los mensajes se leen con lo de
// siempre (tareas/api y canal).
import { rpc, tabla } from '@/modules/conta/services/bd'
import { porCartera } from '@/modules/conta/crm/canal'
import { leerTareas } from '@/modules/conta/crm/tareas/api'
import type { BaseFiscal } from '@/modules/conta/crm/agentes/parteFiscal'
import type { Area } from '@/modules/conta/crm/equipo/organigrama'
import type { FichasHoy, Quien } from '@/modules/conta/crm/hoy/modelo'
import { tramoCobros, type Cargo } from '@/modules/conta/crm/hoy/paneles'
import { areasDeTareas } from '@/modules/conta/crm/hoy/secciones'

export const POR_PAGINA = 50

export const leerFichasHoy = (cuenta: string, quien: Quien, desde = 0, limite = POR_PAGINA) =>
  rpc<FichasHoy>('conta_crm_hoy_fichas', { p_cuenta: cuenta, p_quien: quien, p_desde: desde, p_limite: limite })

/** HOY3 · Las tareas de Hoy: las de siempre y, en las que no tienen responsable, quien lleva a su cliente en la cartera. */
export async function leerTareasHoy(cuenta: string) {
  const [tareas, cartera] = await Promise.all([leerTareas(cuenta, 'todas', {}, 2000), porCartera(cuenta)])
  return tareas.map((t) => ({ ...t, cartera_responsable: cartera.tarea.get(t.id) ?? null }))
}

// ── HOY2 (26/12) ─────────────────────────────────────────────────────────────────────────────────────────────────────
const porTandas = async <T>(ids: readonly string[], f: (tanda: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> => {
  const tandas: string[][] = []
  for (let i = 0; i < ids.length; i += 100) tandas.push(ids.slice(i, i + 100))
  const rs = await Promise.all(tandas.map(f))
  return rs.flatMap((r) => { if (r.error) throw new Error(r.error.message); return (r.data ?? []) as T[] })
}

/** El área de esas tareas (areasDeTareas), para quien lleva varias. El cliente, el de la tarea o el de su ficha. */
export async function leerAreas(cuenta: string, yo: string, tareas: readonly { id: string; registro_id: string | null }[]): Promise<Map<string, Area>> {
  const registros = [...new Set(tareas.flatMap((t) => (t.registro_id ? [t.registro_id] : [])))]
  const [ts, rs, llevo] = await Promise.all([
    porTandas<{ id: string; area: Area | null; party_id: string | null; registro_id: string | null }>(tareas.map((t) => t.id), (x) => tabla('conta_crm_tarea').select('id, area, party_id, registro_id').eq('account_id', cuenta).in('id', x)),
    porTandas<{ id: string; party_id: string | null }>(registros, (x) => tabla('conta_crm_registro').select('id, party_id').eq('account_id', cuenta).in('id', x)),
    todo<{ party_id: string; area: Area }>((a, b) => tabla('conta_crm_cliente_responsable').select('party_id, area').eq('account_id', cuenta).eq('user_id', yo).eq('estado', 'vigente').order('id').range(a, b)),
  ])
  const deRegistro = new Map(rs.map((r) => [r.id, r.party_id]))
  return areasDeTareas({ tareas: ts.map((t) => ({ ...t, party_id: t.party_id ?? (t.registro_id ? deRegistro.get(t.registro_id) ?? null : null) })), llevo })
}

/** Una consulta que puede pasar de mil filas, de mil en mil. */
async function todo<T>(f: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const filas: T[] = []
  for (let i = 0; ; i += 1000) {
    const r = await f(i, i + 999)
    if (r.error) throw new Error(r.error.message)
    const x = (r.data ?? []) as T[]
    filas.push(...x)
    if (x.length < 1000) return filas
  }
}

// ── HOY4 · Los paneles ───────────────────────────────────────────────────────────────────────────────────────────────
/** Los cargos de este mes y del anterior, de las empresas que puede ver quien mira. */
export const leerCargos = (cuenta: string, hoy: string): Promise<Cargo[]> => {
  const { desde, hasta } = tramoCobros(hoy)
  return todo<Cargo>((a, b) => tabla('conta_gc_cobro').select('fecha, importe, estado').eq('account_id', cuenta).gte('fecha', desde).lt('fecha', hasta).order('id').range(a, b))
}
/** Cuántos clientes tienen devuelto el recibo de ese mes, AAAA-MM (como en «Recibos y cobros»). */
export async function contarDevueltos(cuenta: string, mes: string): Promise<number> {
  const filas = await todo<{ party_id: string | null; id: string }>((a, b) => tabla('conta_recibo_control').select('id, party_id').eq('account_id', cuenta).eq('mes', mes).eq('estado', 'devuelto').order('id').range(a, b))
  return new Set(filas.map((f) => f.party_id ?? f.id)).size
}
/** Cuántas propuestas de «quién lo lleva» esperan un sí, sin las de clientes archivados (como en el parte de Alma). `para`: solo las de esa persona. */
export async function contarPropuestas(cuenta: string, para: string | null): Promise<number> {
  const propuestas = (a: number, b: number) => {
    const q = tabla('conta_crm_cliente_responsable').select('party_id').eq('account_id', cuenta).eq('estado', 'propuesta').not('user_id', 'is', null)
    return (para ? q.eq('user_id', para) : q).order('id').range(a, b)
  }
  const [filas, fuera] = await Promise.all([todo<{ party_id: string }>(propuestas),
    todo<{ id: string }>((a, b) => tabla('party').select('id').eq('account_id', cuenta).not('archived_at', 'is', null).order('id').range(a, b))])
  const archivados = new Set(fuera.map((p) => p.id))
  return filas.filter((f) => !archivados.has(f.party_id)).length
}

export const leerBaseFiscal = (cuenta: string) => rpc<BaseFiscal>('conta_crm_agente_fiscal_base', { p_cuenta: cuenta })
