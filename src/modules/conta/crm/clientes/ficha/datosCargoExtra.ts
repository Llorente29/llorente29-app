// C7b3 · Cargos extra de un cliente: leer (RLS, SIEMPRE account_id, regla 9) y escribir SOLO con las funciones de la 20261217T1500
// (conta_cargo_extra_anadir / conta_cargo_extra_anular), nunca a mano en la tabla. conta_cargo_extra(id, account_id, party_id, mes, concepto,
// base_cent, iva_pct, retencion_pct, total_cent, anulado_at).
import { useQuery } from '@tanstack/react-query'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type { CargoExtraFila } from '@/modules/conta/crm/clientes/ficha/modeloCargoExtra'

export async function leerCargosExtra(cuenta: string, partyId: string): Promise<CargoExtraFila[]> {
  const r = await tabla('conta_cargo_extra').select('id, mes, concepto, base_cent, iva_pct, retencion_pct, total_cent, anulado_at, estado_aprobacion, pausado_at')
    .eq('account_id', cuenta).eq('party_id', partyId).neq('forma', 'aparte').eq('medio', 'domiciliacion').limit(500)
  if (r.error) throw new Error(mensaje('No se han podido leer los cargos extra', r.error as never))
  return ((r.data ?? []) as Record<string, unknown>[]).map((x) => ({
    id: String(x.id), mes: String(x.mes), concepto: String(x.concepto), baseCent: Number(x.base_cent), ivaPct: Number(x.iva_pct),
    retencionPct: Number(x.retencion_pct), totalCent: Number(x.total_cent), anuladoAt: (x.anulado_at as string | null) ?? null,
    esperaVisto: x.estado_aprobacion === 'pendiente', pausado: !!x.pausado_at,
  }))
}

export const useCargosExtra = (cuenta: string, partyId: string) =>
  useQuery({ queryKey: ['ficha-cargos-extra', cuenta, partyId], queryFn: () => leerCargosExtra(cuenta, partyId), staleTime: 30_000 })

export interface ResultadoCargo { id: string; mes: string; total_cent: number; frase: string; estado_aprobacion?: string }

/** `mes` (AAAA-MM) va siempre: sin él la base coge el primero sin nota emitida desde hoy, que puede ser uno cuyo cargo ya ha pasado. */
export const anadirCargoExtra = (empresa: string, partyId: string, concepto: string, baseCent: number, ivaPct: number | null, conRetencion: boolean, mes: string) =>
  rpc<ResultadoCargo>('conta_cargo_extra_anadir', { p_company: empresa, p_party: partyId, p_concepto: concepto, p_base_cent: baseCent, p_iva_pct: ivaPct, p_con_retencion: conRetencion, p_mes: mes })

export const quitarCargoExtra = (id: string, motivo: string | null) => rpc<{ frase: string }>('conta_cargo_extra_anular', { p_id: id, p_motivo: motivo })
