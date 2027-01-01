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
import type { ComoEsta, LoNormal } from '@/modules/conta/automatizacion/loNormal'
import type { ErrorDeBase } from '@/modules/conta/lib/errorBase'
import { aRegimen, esEstimacion } from '@/modules/conta/estimacion/regimen'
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

export interface AjusteApuntarSolo {
  apuntarSolo: boolean
  /** AUT2 · La empresa sigue lo normal de su despacho. */
  sigue: boolean
  recibeMercancia: boolean; quien: string | null; cuando: string | null
}

export async function leerAjusteApuntarSolo(accountId: string, companyId: string): Promise<AjusteApuntarSolo> {
  const { data, error } = await tabla('company_purchase_setting').select('*')
    .eq('account_id', accountId).eq('company_id', companyId)
  if (error) throw new Error(mensaje('No se ha podido leer el ajuste de «Apuntar solo lo seguro»', error))
  const f = ((data ?? []) as Record<string, unknown>[])[0]
  return {
    apuntarSolo: f?.post_safe_invoices === true, sigue: f?.segun_despacho === true, recibeMercancia: f?.receives_goods === true,
    quien: typeof f?.updated_by_name === 'string' ? f.updated_by_name : null, cuando: typeof f?.updated_at === 'string' ? f.updated_at : null,
  }
}

/** Guarda el interruptor (conta_ajustes_compras_guardar, D01) sin tocar «recibe la mercancía». Lo que se pone aquí es de la empresa: deja de seguir al despacho (AUT2). */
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

/** AUT2 · La base aún no tiene la 20270101T1400 (staging antes de fusionar): no hay nada común, y todo sigue como antes. */
const noExiste = (e: { code?: string | null; message: string }) => e.code === '42P01' || e.code === 'PGRST205' || /does not exist|could not find/i.test(e.message)

/** AUT2 · Lo normal del despacho. null: no lo ha dicho todavía, o la cuenta no es un despacho. */
export async function leerLoNormal(accountId: string): Promise<LoNormal | null> {
  const { data, error } = await tabla('conta_automatizacion_despacho').select('autonomos_solas, sociedades_solas, updated_by_name, updated_at').eq('account_id', accountId).maybeSingle()
  if (error) {
    if (noExiste(error)) return null
    throw new Error(mensaje('No se ha podido leer lo normal del despacho', error))
  }
  const f = data as Record<string, unknown> | null
  return f && {
    autonomos: f.autonomos_solas === true, sociedades: f.sociedades_solas === true,
    quien: typeof f.updated_by_name === 'string' ? f.updated_by_name : null, cuando: typeof f.updated_at === 'string' ? f.updated_at : null,
  }
}

/** Devuelve cuántas empresas lo siguen y en cuántas ha cambiado lo que se hacía. */
export async function guardarLoNormal(accountId: string, v: { autonomos: boolean; sociedades: boolean }, quien: string | null): Promise<{ siguen: number; cambian: number }> {
  return rpc('conta_automatizacion_despacho_poner', { p_account: accountId, p_autonomos: v.autonomos, p_sociedades: v.sociedades, p_quien_nombre: quien })
}

/** Esas empresas pasan a seguir lo normal del despacho. */
export async function seguirAlDespacho(accountId: string, empresas: readonly string[], quien: string | null): Promise<{ ponen: number; cambian: number }> {
  return rpc('conta_automatizacion_seguir', { p_account: accountId, p_empresas: [...empresas], p_quien_nombre: quien })
}

async function todas(que: string, pagina: (desde: number) => PromiseLike<{ data: unknown; error: ErrorDeBase | null }>): Promise<Record<string, unknown>[]> {
  const filas: Record<string, unknown>[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await pagina(desde)
    if (error) throw new Error(mensaje(que, error))
    const p = (data ?? []) as Record<string, unknown>[]
    filas.push(...p)
    if (p.length < 1000) return filas
  }
}

/** AUT2 · Qué hace cada empresa de la cuenta, si sigue al despacho y si es autónoma. Sin fila, solo prepara (el valor de serie). */
export async function leerComoEstan(accountId: string): Promise<Map<string, ComoEsta>> {
  // «*» a propósito: segun_despacho puede no estar todavía en la base.
  const [ajustes, perfiles] = await Promise.all([
    todas('No se ha podido leer qué empresas contabilizan solas', (d) => tabla('company_purchase_setting').select('*').eq('account_id', accountId).order('company_id').range(d, d + 999)),
    todas('No se ha podido leer el régimen de las empresas', (d) => tabla('company_tax_profile').select('company_id, tax_regime').eq('account_id', accountId).order('company_id').range(d, d + 999)),
  ])
  const m = new Map<string, ComoEsta>()
  for (const p of perfiles) m.set(String(p.company_id), { solas: false, sigue: false, autonoma: esEstimacion(aRegimen(p.tax_regime)) })
  for (const a of ajustes) {
    const id = String(a.company_id)
    m.set(id, { solas: a.post_safe_invoices === true, sigue: a.segun_despacho === true, autonoma: m.get(id)?.autonoma ?? false })
  }
  return m
}
