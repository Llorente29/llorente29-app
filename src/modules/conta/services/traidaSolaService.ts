// src/modules/conta/services/traidaSolaService.ts
//
// ESP5 · «Lo que se mete en ERP10 entra solo en Sumied»: lo que la pantalla pide a la base. Nombres de la base entre comillas (regla 40), de la migración
// 20261222T2230_fi09qz_esp5_traida_sola: conta_erp10_traida_sola_ver y conta_erp10_traida_sola_poner.

import { rpc } from '@/modules/conta/services/bd'
import { aTraidaSola, type TraidaSola } from '@/modules/conta/erp10/traidaSola'

export async function leerTraidaSola(companyId: string): Promise<TraidaSola> {
  return aTraidaSola(await rpc<Record<string, unknown>>('conta_erp10_traida_sola_ver', { p_company: companyId }))
}

/** Encenderla o apagarla (un administrador). Devuelve la frase de la base. */
export async function ponerTraidaSola(companyId: string, encendida: boolean, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_traida_sola_poner', { p_company: companyId, p_encendida: encendida, p_quien_nombre: quien })
  return String(r.texto)
}
