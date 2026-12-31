// supabase/functions/_shared/cobro/permisoOrden.ts
//
// UB1 (31/12/2026) · EL CERROJO DEL COBRO CON UN BOTÓN. Avisar, pausar y cargar los pide siempre una persona con su sesión; con una orden, los pide el
// servidor en nombre de quien dijo el «Sí», y solo puede hacer lo que ese «Sí» dice. Lo usan conta-cobro-aviso y conta-cobro:
//   1 · ordenQueManda: la orden existe, es de esa empresa y ese mes, está en marcha, y quien la dijo sigue pudiendo (activo, administrador o encargado de
//       la cuenta y administrador de la plataforma).
//   2 · permiso(): justo antes de CADA envío, la base comprueba cliente, paso e importe, y lo deja apuntado antes de que salga.
//   3 · apuntar(): qué pasó, si no salió.
// Y al revés: mientras hay una orden en marcha, a mano no se avisa, ni se pausa ni se carga nada de esa empresa (ordenQueImpide).

import type { Paso } from './ordenUnica.ts'

type Fila = Record<string, unknown>
export interface OrdenEnMarcha { id: string; empresa: string; mes: string; porId: string; porNombre: string }
export type Que = 'hecho' | 'reintentar' | 'esperar' | 'fuera'

// deno-lint-ignore no-explicit-any
export async function ordenQueManda(admin: any, id: unknown, empresa: string, cuenta: string, mes?: string): Promise<OrdenEnMarcha | { porque: string }> {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return { porque: 'Falta el «Sí» del cobro: no sale nada.' }
  const { data, error } = await admin.from('conta_cobro_orden').select('id, mes, estado, dicho_por, dicho_por_name').eq('id', id).eq('company_id', empresa).eq('account_id', cuenta).maybeSingle()
  if (error) throw new Error(`No se ha podido leer el «Sí» del cobro: ${error.message}`)
  const o = data as Fila | null
  if (!o || (mes !== undefined && o.mes !== mes)) return { porque: 'No hay un «Sí» para esa empresa y ese mes: no sale nada.' }
  if (o.estado !== 'en_marcha') return { porque: 'Ese cobro está parado o ya acabó: no sale nada.' }
  const porId = String(o.dicho_por)
  const [{ data: puede, error: e1 }, { data: julio, error: e2 }] = await Promise.all([
    admin.rpc('_conta_usuario_cobra', { p_usuario: porId, p_account: cuenta }),
    admin.from('platform_admins').select('user_id').eq('user_id', porId).eq('active', true).maybeSingle(),
  ])
  if (e1 || e2) throw new Error('No se ha podido comprobar quién dijo el «Sí»')
  if (puede !== true || !julio) return { porque: 'Quien dijo el «Sí» ya no puede mandar el cobro: no sale nada.' }
  return { id, empresa, mes: String(o.mes), porId, porNombre: String(o.dicho_por_name) }
}

/** null si se puede; si no, por qué. `todo`: no es cosa de ese cliente, la orden entera no puede seguir. */
// deno-lint-ignore no-explicit-any
export async function permiso(admin: any, o: OrdenEnMarcha, party: string, paso: Exclude<Paso, 'nota'>, cent: number, suscripcion?: string): Promise<{ porque: string; todo: boolean } | null> {
  const { data, error } = await admin.rpc('conta_cobro_orden_permiso', { p_orden: o.id, p_company: o.empresa, p_mes: o.mes, p_party: party, p_paso: paso, p_cent: cent, p_sub: suscripcion ?? null })
  if (error) throw new Error(`No se ha podido pedir el permiso: ${error.message}`)
  const r = data as Fila | null
  return r?.ok === true ? null : { porque: String(r?.porque ?? 'la base no lo permite'), todo: r?.todo === true }
}

// deno-lint-ignore no-explicit-any
export async function apuntar(admin: any, o: Pick<OrdenEnMarcha, 'id'>, party: string, paso: Paso, que: Que, porque: string | null): Promise<void> {
  const { error } = await admin.rpc('conta_cobro_orden_apuntar', { p_orden: o.id, p_party: party, p_paso: paso, p_que: que, p_porque: porque })
  if (error) throw new Error(`No se ha podido apuntar el cobro: ${error.message}`)
}

/** La frase con la que se niega lo hecho a mano mientras hay un cobro en marcha en la empresa; null si no hay ninguno. */
// deno-lint-ignore no-explicit-any
export async function ordenQueImpide(admin: any, empresa: string): Promise<string | null> {
  const { data, error } = await admin.from('conta_cobro_orden').select('mes, dicho_por_name').eq('company_id', empresa).eq('estado', 'en_marcha').limit(1)
  if (error) {
    // La tabla aún no está (o se ha dado la vuelta atrás a UB1): no hay cobro con un botón que respetar.
    if (error.code === '42P01' || error.code === 'PGRST205') return null
    throw new Error(`No se ha podido mirar si hay un cobro en marcha: ${error.message}`)
  }
  const o = ((data ?? []) as Fila[])[0]
  return o ? `El cobro de ${o.mes} que mandó ${o.dicho_por_name} está en marcha: Sumied lo está haciendo solo. No se ha hecho nada a mano; si hace falta, páralo antes.` : null
}

/** Qué se hace con un aviso que Gmail no ha confirmado. Solo se repite si es seguro que no salió. */
export function queHacerConElAviso(r: { tipo?: string; pasajero?: boolean; dudoso?: boolean }): Que {
  if (r.dudoso) return 'fuera'
  if (r.tipo === 'limite' || r.tipo === 'permiso') return 'esperar'
  return r.pasajero ? 'reintentar' : 'fuera'
}

/** Cómo queda la pausa de un cliente con lo que contestó GoCardless de cada una de sus suscripciones. */
export function comoQuedaLaPausa(suyas: readonly { gc_id: string; cent: number }[], filas: readonly { id: string; estado: string; estado_gc?: string | null; importe_cent?: number; porque?: string | null; todo?: boolean }[]): { que: Que; porque: string | null } | null {
  const de = new Map(filas.map((f) => [f.id, f]))
  let peor: { que: Que; porque: string | null } = { que: 'hecho', porque: null }
  for (const s of suyas) {
    const f = de.get(s.gc_id)
    if (f?.todo) return null
    if (f?.estado === 'hecha') continue
    // Ya no cobra (pausada, cancelada o terminada en GoCardless): es lo que se buscaba.
    if (f && f.estado_gc && f.estado_gc !== 'active') continue
    if (f?.estado_gc === 'active' && f.importe_cent !== undefined && f.importe_cent !== s.cent) return { que: 'fuera', porque: 'su suscripción de GoCardless ha cambiado de importe desde que se confirmó' }
    peor = { que: 'reintentar', porque: `su suscripción no se ha podido pausar: ${f?.porque ?? 'GoCardless no ha contestado'}` }
  }
  return peor
}
