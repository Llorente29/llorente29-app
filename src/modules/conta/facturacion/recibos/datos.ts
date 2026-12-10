// src/modules/conta/facturacion/recibos/datos.ts
//
// E9b · Lo que lee «Recibos y cobros», en dos llamadas a la vez (toda pantalla abre en menos de 1 s con los datos reales):
//   · conta_recibos_cobros (la 20261210T0625): los recibos del mes, los pagadores sin ficha y lo leído;
//   · conta_impagados (la 20261210T0010 y la 0533): las cuotas devueltas con su pago atado, los avisos y las paradas.
// Nombres dentro de cadena (regla 40): conta_recibos_cobros y conta_impagados, comprobados contra el esquema el 10/12.

import { rpc } from '@/modules/conta/services/bd'
import type { ImpagadosBd, RecibosBd } from './modelo'

export interface DatosRecibos { recibos: RecibosBd; impagados: ImpagadosBd; ms: number }

export async function leerRecibos(empresa: string, mes: string): Promise<DatosRecibos> {
  const t0 = performance.now()
  const [recibos, impagados] = await Promise.all([
    rpc<RecibosBd>('conta_recibos_cobros', { p_company: empresa, p_mes: mes }),
    rpc<ImpagadosBd>('conta_impagados', { p_company: empresa, p_hoy: null }),
  ])
  return {
    recibos: { mes, recibos: recibos?.recibos ?? [], sin_ficha: recibos?.sin_ficha ?? [], gocardless_leido_at: recibos?.gocardless_leido_at ?? null, bancos: recibos?.bancos ?? [] },
    impagados: {
      hoy: impagados?.hoy ?? new Date().toISOString().slice(0, 10), empresa: impagados?.empresa ?? 'la empresa', cuotas: impagados?.cuotas ?? [],
      cobros_sin_cuota: impagados?.cobros_sin_cuota ?? [], ajustes: impagados?.ajustes ?? { cada_dias: 3, avisos: 3, reclamar_solo: false },
      tpv: !!impagados?.tpv, iban: impagados?.iban ?? null, avisos: impagados?.avisos ?? [], paradas: impagados?.paradas ?? [],
    },
    ms: Math.round(performance.now() - t0),
  }
}
