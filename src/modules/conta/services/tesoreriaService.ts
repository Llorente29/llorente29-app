// src/modules/conta/services/tesoreriaService.ts
//
// E6t · Lo que lee la pestaña «Tesorería» de Análisis: una sola llamada a conta_tesoreria_prevision (migración
// 20261215T0310_e6t_tesoreria_prevision; solo lee, con la RLS de quien lee). Es la de hoy: no depende del periodo.

import { rpc } from '@/modules/conta/services/bd'
import { aTesoreria, type Tesoreria } from '@/modules/conta/lib/tesoreria'

export async function leerTesoreria(companyId: string, hoy: string): Promise<Tesoreria> {
  return aTesoreria(await rpc<unknown>('conta_tesoreria_prevision', { p_company: companyId, p_hoy: hoy }))
}
