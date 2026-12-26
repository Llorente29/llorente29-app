// src/modules/conta/services/cuadreErp10Service.ts
//
// CN4 · Lo que lee y lanza la pantalla del cuadre con ERP10. Tablas y funciones (CN1/CN2, ya en producción):
//   · conta_erp10_salida_empresa (encendida, o en pausa si es una sociedad) y company (nombre): qué empresas se cuadran.
//   · conta_erp10_cuadre_sociedades (CN6): las sociedades dadas de alta desde ERP10, que también se cuadran.
//   · conta_erp10_cuadre_ver(p_company): la última pasada, las diferencias abiertas y las resueltas de 30 días.
//   · conta_erp10_cuadre_sociedad_detalle (CN5b): los saldos que no son iguales y lo que espera a pasar a ERP10.
//   · edge functions conta-erp10-cuadre (autónomos) y conta-erp10-cuadre-sociedad (CN5, una sociedad entera): «Cuadrar
//     ahora» (con la sesión de quien llama).

import { supabase } from '@/lib/supabase'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { CuadreEmpresa, FilaDetalleSociedad } from '@/modules/conta/erp10/cuadreVista'

/** `sociedad`: lleva plan general, y su cuadre es el de sus facturas, cobros, asientos y saldos (CN5), que se lee por trozos. */
export interface EmpresaDelCuadre { companyId: string; nombre: string; sociedad?: boolean }

/** Las empresas que cuadra la noche: con la salida a ERP10 encendida, y las sociedades también con ella en pausa. */
export async function leerEmpresasDelCuadre(accountId: string): Promise<EmpresaDelCuadre[]> {
  const { data, error } = await tabla('conta_erp10_salida_empresa').select('company_id, encendida, es_pruebas').eq('account_id', accountId)
  if (error) throw new Error(mensaje('No se han podido leer las empresas del cuadre', error))
  const salidas = (data ?? []) as { company_id: string; encendida: boolean | null; es_pruebas: boolean | null }[]
  const { data: ms, error: em } = await tabla('conta_erp10_libro_ingresos').select('company_id, modo').eq('account_id', accountId).eq('modo', 'plan_general')
  if (em) throw new Error(mensaje('No se han podido leer las empresas del cuadre', em))
  // CN6 · Las dadas de alta desde ERP10, que no emiten desde Sumied, también son sociedades.
  const traidas = await rpc<{ company_id: string }[] | null>('conta_erp10_cuadre_sociedades', { p_account: accountId })
  const sociedades = new Set([...((ms ?? []) as { company_id: string }[]), ...(traidas ?? [])].map((x) => x.company_id))
  const ids = salidas.filter((x) => x.encendida || (sociedades.has(x.company_id) && !x.es_pruebas)).map((x) => x.company_id)
  if (ids.length === 0) return []
  const { data: cs, error: ec } = await tabla('company').select('id, legal_name, trade_name').in('id', ids)
  if (ec) throw new Error(mensaje('No se han podido leer las empresas del cuadre', ec))
  const nombre = (c: { id: string; legal_name: string | null; trade_name: string | null }) => c.trade_name?.trim() || c.legal_name?.trim() || 'Empresa sin nombre'
  return ((cs ?? []) as { id: string; legal_name: string | null; trade_name: string | null }[])
    .map((c) => ({ companyId: c.id, nombre: nombre(c), sociedad: sociedades.has(c.id) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
}

export async function leerCuadre(companyId: string): Promise<CuadreEmpresa> {
  const r = await rpc<CuadreEmpresa | null>('conta_erp10_cuadre_ver', { p_company: companyId })
  return { ultima: r?.ultima ?? null, abiertas: r?.abiertas ?? [], resueltas: r?.resueltas ?? [] }
}

/** CN5b · Los saldos que no son iguales y lo que espera, de la última pasada. Entero: de mil en mil, que es lo más que da la base. */
export async function leerDetalleSociedad(companyId: string): Promise<FilaDetalleSociedad[]> {
  const filas: FilaDetalleSociedad[] = []
  for (;;) {
    const { data, error } = await tabla('conta_erp10_cuadre_sociedad_detalle').select('tipo, ejercicio, orden, cuenta, fecha, que, sumied, erp10, motivo')
      .eq('company_id', companyId).order('tipo').order('ejercicio').order('orden').range(filas.length, filas.length + 999)
    if (error) throw new Error(mensaje('No se han podido leer los saldos del cuadre', error))
    const mas = (data ?? []) as unknown as FilaDetalleSociedad[]
    filas.push(...mas)
    if (mas.length < 1000) return filas
  }
}

async function llamar<T>(funcion: string, companyId: string, mas: Record<string, unknown> = {}): Promise<T | null> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke(funcion, { body: { company_id: companyId, ...mas } })
  if (!error) return data as T | null
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as { error?: string } | null : null
  throw new Error(cuerpo?.error ?? `No se ha podido cuadrar: ${error.message}`)
}

/**
 * «Cuadrar ahora»: devuelve la frase que dice la función (regla 8) o el porqué de que no se pudiera. Una sociedad se lee por trozos, en
 * varias llamadas que siguen donde se quedó la anterior; `va` dice por dónde.
 */
export async function cuadrarAhora(e: EmpresaDelCuadre, va: (hechos: number, total: number) => void = () => {}): Promise<string> {
  if (!e.sociedad) return String((await llamar<{ texto?: string }>('conta-erp10-cuadre', e.companyId))?.texto ?? 'Cuadrado.')
  let antes = -1, sinAvanzar = 0, nueva = true
  for (;;) {
    const r = await llamar<{ terminado?: boolean; hechos?: number; total?: number; estado?: string; texto?: string }>('conta-erp10-cuadre-sociedad', e.companyId, { nueva })
    nueva = false
    if (!r) throw new Error('No se ha podido cuadrar: la función no ha contestado.')
    if (r.terminado) {
      if (r.estado === 'no_se_pudo') throw new Error(r.texto ?? 'No se ha podido cuadrar.')
      return r.texto ?? 'Cuadrado.'
    }
    const hechos = r.hechos ?? 0
    sinAvanzar = hechos > antes ? 0 : sinAvanzar + 1
    if (sinAvanzar >= 3) throw new Error(`ERP10 no contesta: se ha quedado en ${hechos} de ${r.total ?? 0} partes. Vuelve a intentarlo en un rato.`)
    antes = hechos
    va(hechos, r.total ?? 0)
  }
}
