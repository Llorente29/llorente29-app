// src/modules/conta/services/informeClienteService.ts
//
// E6d · Lo que leen el «Informe para el cliente» y la pantalla «Análisis»: una sola llamada a conta_informe_cliente
// (migración 20261214T0300_e6d_informe_cliente; solo lee, con la RLS de quien lee). Sin pantalla todavía.

import { rpc } from '@/modules/conta/services/bd'
import { aInformeCliente, type InformeCliente, type Modelo } from '@/modules/conta/lib/informeCliente'

/** «2026-10» o cualquier fecha del mes («2026-10-15») → el primer día del mes, que es lo que pide la base. */
export function primerDiaDelMes(mes: string): string {
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(mes)
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new Error(`El mes del informe tiene que ser «AAAA-MM» (llega «${mes}»).`)
  return `${m[1]}-${m[2]}-01`
}

/** Los datos del informe de una empresa y un mes, en el modelo oficial (abreviado si no se dice otro). */
export async function leerInformeCliente(companyId: string, mes: string, modelo: Modelo = 'abreviado'): Promise<InformeCliente> {
  const datos = await rpc<unknown>('conta_informe_cliente', { p_company: companyId, p_mes: primerDiaDelMes(mes), p_modelo: modelo })
  return aInformeCliente(datos)
}
