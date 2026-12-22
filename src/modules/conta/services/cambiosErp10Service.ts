// src/modules/conta/services/cambiosErp10Service.ts
//
// ESP7 · Lo corregido o borrado en ERP10: lo que la pantalla pide a la base. Nombres de la base entre comillas (regla 40), de la migración
// 20261223T0030_1udvoo_esp7_cambios_erp10 (y 20261223T1300_1udvoo_esp7b_con_permiso): conta_erp10_cambios_ver, conta_erp10_cambio_decidir y conta_erp10_cambios_poner.

import { rpc } from '@/modules/conta/services/bd'
import { aCambios, type CambiosErp10 } from '@/modules/conta/erp10/cambiosErp10'

export async function leerCambios(companyId: string): Promise<CambiosErp10> {
  return aCambios(await rpc<Record<string, unknown>>('conta_erp10_cambios_ver', { p_company: companyId }))
}

/** «igualar»: Sumied, como ERP10, en la vuelta siguiente. «dejar»: se queda así. Un administrador. Devuelve la frase de la base. */
export async function decidirCambio(companyId: string, clave: string, que: 'igualar' | 'dejar', quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_cambio_decidir', { p_company: companyId, p_clave: clave, p_que: que, p_quien_nombre: quien })
  return String(r.texto)
}

/** Que Sumied iguale solo lo que cambia en ERP10, o que solo lo mire. Un administrador. Devuelve la frase de la base. */
export async function ponerIgualar(companyId: string, igualar: boolean, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_cambios_poner', { p_company: companyId, p_igualar: igualar, p_quien_nombre: quien })
  return String(r.texto)
}
