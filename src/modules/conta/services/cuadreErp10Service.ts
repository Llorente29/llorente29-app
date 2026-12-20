// src/modules/conta/services/cuadreErp10Service.ts
//
// CN4 · Lo que lee y lanza la pantalla del cuadre con ERP10. Tablas y funciones (CN1/CN2, ya en producción):
//   · conta_erp10_salida_empresa (encendida) y company (nombre): qué empresas se cuadran.
//   · conta_erp10_cuadre_ver(p_company): la última pasada, las diferencias abiertas y las resueltas de 30 días.
//   · edge function conta-erp10-cuadre: «Cuadrar ahora» (con la sesión de quien llama).

import { supabase } from '@/lib/supabase'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { CuadreEmpresa } from '@/modules/conta/erp10/cuadreVista'

export interface EmpresaDelCuadre { companyId: string; nombre: string }

/** Las empresas de la cuenta con la salida a ERP10 encendida, que son las que cuadra la noche. */
export async function leerEmpresasDelCuadre(accountId: string): Promise<EmpresaDelCuadre[]> {
  const { data, error } = await tabla('conta_erp10_salida_empresa').select('company_id').eq('account_id', accountId).eq('encendida', true)
  if (error) throw new Error(mensaje('No se han podido leer las empresas del cuadre', error))
  const ids = ((data ?? []) as { company_id: string }[]).map((x) => x.company_id)
  if (ids.length === 0) return []
  const { data: cs, error: ec } = await tabla('company').select('id, legal_name, trade_name').in('id', ids)
  if (ec) throw new Error(mensaje('No se han podido leer las empresas del cuadre', ec))
  const nombre = (c: { id: string; legal_name: string | null; trade_name: string | null }) => c.trade_name?.trim() || c.legal_name?.trim() || 'Empresa sin nombre'
  return ((cs ?? []) as { id: string; legal_name: string | null; trade_name: string | null }[])
    .map((c) => ({ companyId: c.id, nombre: nombre(c) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
}

export async function leerCuadre(companyId: string): Promise<CuadreEmpresa> {
  const r = await rpc<CuadreEmpresa | null>('conta_erp10_cuadre_ver', { p_company: companyId })
  return { ultima: r?.ultima ?? null, abiertas: r?.abiertas ?? [], resueltas: r?.resueltas ?? [] }
}

/** «Cuadrar ahora»: devuelve la frase que dice la función (regla 8) o el porqué de que no se pudiera. */
export async function cuadrarAhora(companyId: string): Promise<string> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-erp10-cuadre', { body: { company_id: companyId } })
  if (!error) return String((data as { texto?: string } | null)?.texto ?? 'Cuadrado.')
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as { error?: string } | null : null
  throw new Error(cuerpo?.error ?? `No se ha podido cuadrar: ${error.message}`)
}
