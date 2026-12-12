// src/modules/conta/crm/informes/api.ts
//
// CRM04 · Lo que la pantalla de informes pide a la base (20261211T1440). Todo con la RLS de quien llama: cada uno ve
// los números de las fichas que puede ver.
import { rpc } from '@/modules/conta/services/bd'
import type {
  Detalle, Filtro, InformeCarga, InformeEmbudo, InformeIngresos, InformeOrigen, InformeRespuesta,
} from '@/modules/conta/crm/informes/modelo'

export interface Rango { desde: string | null; hasta: string | null }

export const leerEmbudo = (cuenta: string, embudo: string, r: Rango) =>
  rpc<InformeEmbudo>('conta_crm_inf_embudo', { p_cuenta: cuenta, p_embudo: embudo, p_desde: r.desde, p_hasta: r.hasta })

export const leerOrigen = (cuenta: string, objeto: string, r: Rango) =>
  rpc<InformeOrigen>('conta_crm_inf_origen', { p_cuenta: cuenta, p_objeto: objeto, p_desde: r.desde, p_hasta: r.hasta })

export const leerRespuesta = (cuenta: string, r: Rango) =>
  rpc<InformeRespuesta>('conta_crm_inf_respuesta', { p_cuenta: cuenta, p_desde: r.desde, p_hasta: r.hasta })

export const leerIngresos = (cuenta: string, objeto: string, r: Rango) =>
  rpc<InformeIngresos>('conta_crm_inf_ingresos', { p_cuenta: cuenta, p_objeto: objeto, p_desde: r.desde, p_hasta: r.hasta })

export const leerCarga = (cuenta: string) => rpc<InformeCarga>('conta_crm_inf_carga', { p_cuenta: cuenta })

export const leerDetalle = (cuenta: string, filtro: Filtro) =>
  rpc<Detalle>('conta_crm_inf_fichas', { p_cuenta: cuenta, p_filtro: filtro, p_limite: 200 })

/** Recalcular ahora (un administrador): devuelve cuántas fichas se han recalculado. */
export async function recalcular(cuenta: string): Promise<number> {
  const r = await rpc<{ ocupado: boolean; cuentas: { fichas: number }[] }>('conta_crm_inf_refrescar', { p_todo: true, p_cuenta: cuenta })
  if (r.ocupado) throw new Error('Ahora mismo se están recalculando: prueba en un minuto.')
  return r.cuentas.reduce((s, c) => s + c.fichas, 0)
}
