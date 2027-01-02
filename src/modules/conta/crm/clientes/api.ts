// src/modules/conta/crm/clientes/api.ts
//
// CRM22 · Las lecturas de la lista de clientes. Todo con RLS (la gente de la cuenta) y SIEMPRE con el account_id
// (regla 9: las tablas son multi-cuenta). Solo se lee; nada se escribe, tampoco en Bitrix24.
import { rpc, tabla } from '@/modules/conta/services/bd'
import { cuotasDelMotor, type ImpagadosBd } from '@/modules/conta/facturacion/recibos/modelo'
import { debePorCliente } from '@/modules/conta/facturacion/recibos/teDeben'
import { clasificar, type CuotaClasificada } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import { leerAntes as antesDeLaBase, antesPorCliente } from '../../../../../supabase/functions/_shared/cobros/antesDeNoviembre.ts'
import {
  armarClientes, contactosPorCliente, duplicadosPorCliente,
  type Cliente, type ExtrasClientes, type FilaEstado,
} from '@/modules/conta/crm/clientes/modelo'

const PAGINA = 1000

/** Todas las filas de una consulta, de 1.000 en 1.000 (el tope de la API), con un orden fijo para no repetir ni saltar. */
async function todas<T>(pedir: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const fuera: T[] = []
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await pedir(desde, desde + PAGINA - 1)
    if (error) throw new Error(`No se han podido leer los clientes: ${error.message}`)
    const filas = (data ?? []) as T[]
    fuera.push(...filas)
    if (filas.length < PAGINA) return fuera
  }
}

export async function leerClientes(cuenta: string): Promise<Cliente[]> {
  const [estados, fuentes, duplicados] = await Promise.all([
    todas<FilaEstado>((d, h) => tabla('conta_crm_cliente_estado')
      .select('party_id, estado, estimado, revisar, porque, cobro_al_mes, solo_renta, fuentes, party:party_id(name, tax_id, archived_at)')
      .eq('account_id', cuenta).order('party_id').range(d, h)),
    todas<{ party_id: string | null; correo: string | null; telefono: string | null; url: string | null }>((d, h) => tabla('conta_crm_fuente')
      .select('externo_id, party_id, correo, telefono, url')
      .eq('account_id', cuenta).eq('tipo', 'company').is('borrado_externo_at', null).not('party_id', 'is', null)
      .order('externo_id').range(d, h)),
    todas<{ clase: string; a_party: string | null; b_party: string | null }>((d, h) => tabla('conta_crm_duplicado')
      .select('id, clase, a_party, b_party')
      .eq('account_id', cuenta).eq('estado', 'abierta').is('ya_no_at', null).order('id').range(d, h)),
  ])
  return armarClientes(estados, contactosPorCliente(fuentes), duplicadosPorCliente(duplicados))
}

/** Lo que Sumied ha localizado en el CRM externo y aún no tiene cliente (conta_crm_identidad_resumen, CRM21). */
export interface NuevaDelCrm { tipo: 'company' | 'contact'; externo_id: string; nombre: string | null; nif: string | null; creado: string | null; visto_at: string; url: string | null }
export interface SinCliente { empresas: number; contactos_sueltos: number; contactos_de_empresa: number }
export interface ResumenIdentidad { calculado_at: string | null; sin_cliente: SinCliente; nuevas: NuevaDelCrm[]; duplicados: Record<string, number> }

export function leerResumenIdentidad(cuenta: string): Promise<ResumenIdentidad> {
  return rpc<ResumenIdentidad>('conta_crm_identidad_resumen', { p_cuenta: cuenta })
}

/**
 * Ficha única, paso 1 · Qué empresa de contabilidad tiene cada cliente del despacho (conta_despacho_empresa, unidos en UC2).
 * party_id → company_id. Sin fila o sin company_id: no le llevamos la contabilidad en Sumied.
 */
export async function leerEmpresaDeCadaCliente(cuenta: string): Promise<Map<string, string>> {
  const filas = await todas<{ party_id: string | null; company_id: string | null }>((d, h) => tabla('conta_despacho_empresa')
    .select('party_id, company_id')
    .eq('account_id', cuenta).not('party_id', 'is', null).not('company_id', 'is', null).order('party_id').range(d, h))
  return new Map(filas.map((f) => [f.party_id!, f.company_id!]))
}

/** CLI27 · Quién lo lleva, quién le cobra, sus tareas abiertas y su último pago, por cliente, en una sola lectura. */
export function leerExtras(cuenta: string): Promise<ExtrasClientes> {
  return rpc<ExtrasClientes>('conta_crm_clientes_lista', { p_cuenta: cuenta })
}

/**
 * CLI27 · Lo que debe cada cliente hoy, en céntimos, sumando las empresas que cobran. La misma lectura y la misma cuenta que «Te deben» de
 * Recibos y deudas (teDeben.ts): un solo sitio (regla 9).
 */
export async function leerDebe(cobradoras: readonly string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>()
  for (const { cuotas } of await leerCuotas(cobradoras)) {
    for (const [party, cent] of debePorCliente(cuotas)) m.set(party, (m.get(party) ?? 0) + cent)
  }
  return m
}

/** CLI29 · Las cuotas del motor de cada empresa que cobra: de aquí salen el «Debe» de la lista y el de la ficha. */
export async function leerCuotas(cobradoras: readonly string[]): Promise<{ empresaId: string; cuotas: CuotaClasificada[] }[]> {
  return Promise.all(cobradoras.map(async (empresaId) => {
    const imp = await rpc<ImpagadosBd>('conta_impagados', { p_company: empresaId, p_hoy: null })
    const { cuotas, sinCuota } = cuotasDelMotor(imp)
    return { empresaId, cuotas: clasificar(cuotas, sinCuota, imp.hoy) }
  }))
}

/** CLI30 · Lo de antes de noviembre sin pago comprobado, por cliente, en céntimos. Aparte de «Debe»: no suma en él. */
export async function leerAntes(cuenta: string): Promise<Map<string, number>> {
  return antesPorCliente(antesDeLaBase(await rpc<unknown>('conta_clientes_antes_de_noviembre', { p_cuenta: cuenta })))
}
