// src/modules/conta/services/relacionService.ts
//
// R23f · «Cobros y facturas del mes»: leer la relación (conta_qbo_relacion_del_mes, la 1600: solo lee) y guardarla con su
// fecha (conta_qbo_relacion_guardar: solo si cuadra; lo guardado no se cambia). Y la última guardada del mes.

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { relacionDe, type Relacion } from '@/modules/conta/gestoria/r23/relacion'

/** La relación de cobros y facturas de un mes (AAAA-MM). */
export async function leerRelacion(empresa: string, mes: string): Promise<Relacion> {
  return relacionDe(await rpc<unknown>('conta_qbo_relacion_del_mes', { p_company: empresa, p_mes: `${mes}-01` }))
}

/** «Guardar la relación con su fecha». Devuelve la frase de la base; si no cuadra, lanza con el porqué. */
export async function guardarRelacion(empresa: string, mes: string): Promise<string> {
  const r = await rpc<{ frase?: string } | null>('conta_qbo_relacion_guardar', { p_company: empresa, p_mes: `${mes}-01` })
  return String(r?.frase ?? 'Guardada.')
}

/** La última relación guardada del mes: quién y cuándo (o null). */
export async function leerUltimaGuardada(empresa: string, mes: string): Promise<{ quien: string | null; at: string } | null> {
  const r = await tabla('conta_qbo_relacion_guardada').select('quien, at').eq('company_id', empresa).eq('mes', `${mes}-01`).order('at', { ascending: false }).limit(1).maybeSingle()
  if (r.error) throw new Error(mensaje('No se ha podido leer la relación guardada', r.error))
  const x = r.data as { quien: string | null; at: string } | null
  return x ? { quien: x.quien ?? null, at: String(x.at) } : null
}
