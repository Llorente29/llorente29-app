// src/modules/conta/services/apuntaSoloService.ts
//
// S01o · Las facturas que Sumied apunta solas (20261101T1731): leerlas, con su
// porqué y el motivo de las que no, y «Deshacer» una (la anula con su
// contraasiento y la devuelve a «Por revisar»). Y el interruptor «Apuntar solo
// lo seguro» de la empresa (D01, company_purchase_setting).

import { rpc, tabla, mensaje } from '@/modules/conta/services/bd'
import { ponerEnPerfil } from '@/modules/conta/services/altaService'
import type { Filtros } from '@/modules/conta/documentos/recibidas'
import type { ExtraFactura } from '@/modules/conta/services/documentosService'
import { deLaBase, type ApuntadasSolas } from '@/modules/conta/lib/apuntaSolo'

export async function leerApuntadasSolas(companyId: string): Promise<ApuntadasSolas> {
  return deLaBase(await rpc<unknown>('conta_apuntadas_solas', { p_company: companyId }))
}

/** IVA1 · Los extras de la cola de la ficha con el motivo de cada una, solo si la lista está filtrada por él (?ver=por-revisar&que=). */
export async function conSuMotivo(companyId: string, extras: Map<string, ExtraFactura>, f: Pick<Filtros, 'pestana' | 'que'>): Promise<Map<string, ExtraFactura>> {
  if (f.pestana !== 'por-revisar' || !f.que) return extras
  const { motivos } = await leerApuntadasSolas(companyId)
  return new Map([...extras].map(([id, e]) => [id, { ...e, motivo: motivos[id] ?? null }]))
}

/** Devuelve la frase de lo que ha hecho (regla 8): «Devuelta a «Por revisar»: … Su asiento queda anulado con su contraasiento.» */
export async function deshacerApuntadaSola(invoiceId: string, quien: string | null): Promise<string> {
  const r = await rpc<{ texto?: string }>('conta_apuntada_sola_deshacer', { p_invoice: invoiceId, p_quien_nombre: quien })
  return r?.texto ?? 'Devuelta a «Por revisar».'
}

export interface AjusteApuntarSolo { apuntarSolo: boolean; recibeMercancia: boolean; quien: string | null; cuando: string | null }

export async function leerAjusteApuntarSolo(accountId: string, companyId: string): Promise<AjusteApuntarSolo> {
  const { data, error } = await tabla('company_purchase_setting').select('post_safe_invoices, receives_goods, updated_by_name, updated_at')
    .eq('account_id', accountId).eq('company_id', companyId)
  if (error) throw new Error(mensaje('No se ha podido leer el ajuste de «Apuntar solo lo seguro»', error))
  const f = ((data ?? []) as Record<string, unknown>[])[0]
  return {
    apuntarSolo: f?.post_safe_invoices === true, recibeMercancia: f?.receives_goods === true,
    quien: typeof f?.updated_by_name === 'string' ? f.updated_by_name : null, cuando: typeof f?.updated_at === 'string' ? f.updated_at : null,
  }
}

/** Guarda el interruptor (conta_ajustes_compras_guardar, D01) sin tocar «recibe la mercancía». */
export async function guardarApuntarSolo(companyId: string, actual: AjusteApuntarSolo, encendido: boolean, quien: string | null): Promise<void> {
  await rpc('conta_ajustes_compras_guardar', { p_company: companyId, p_recibe: actual.recibeMercancia, p_apuntar_seguro: encendido, p_quien_nombre: quien })
}

/** S01o·2 · ¿Está la empresa en el ROI? null: sin contestar. */
export async function leerRoi(accountId: string, companyId: string): Promise<boolean | null> {
  const { data, error } = await tabla('company_tax_profile').select('en_roi').eq('account_id', accountId).eq('company_id', companyId)
  if (error) throw new Error(mensaje('No se ha podido leer si estás en el ROI', error))
  const v = ((data ?? []) as Record<string, unknown>[])[0]?.en_roi
  return typeof v === 'boolean' ? v : null
}

export async function guardarRoi(accountId: string, companyId: string, enRoi: boolean): Promise<void> {
  await ponerEnPerfil(accountId, companyId, 'en_roi', enRoi)
}

/** AUT1 · Las empresas de la cuenta con «Apuntar solo lo seguro» encendido. Sin fila, apagado (el valor de serie). */
export async function leerEmpresasQueApuntanSolas(accountId: string): Promise<string[]> {
  const ids: string[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await tabla('company_purchase_setting').select('company_id').eq('account_id', accountId)
      .eq('post_safe_invoices', true).order('company_id').range(desde, desde + 999)
    if (error) throw new Error(mensaje('No se ha podido leer qué empresas contabilizan solas', error))
    const filas = (data ?? []) as { company_id: string }[]
    ids.push(...filas.map((f) => f.company_id))
    if (filas.length < 1000) return ids
  }
}
