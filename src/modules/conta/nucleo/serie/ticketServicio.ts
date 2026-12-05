// src/modules/conta/nucleo/serie/ticketServicio.ts
//
// E2 · «Es un ticket sin nuestro nombre»: busca su pago en el banco, lo contabiliza contra la cuenta de gasto por el
// total (tesorería, serie 3) y aparta la recibida (conta_factura_descartar, que desde la 0400 se lleva su propuesta).
// Si no hay un único pago que encaje, no hace nada y dice por qué.

import { rpc, tabla, mensaje } from '@/modules/conta/services/bd'
import { fmtMoney } from '@/lib/format'
import { contabilizar } from '../tesoreria/servicio'
import type { Destino } from '@/modules/conta/lib/conciliacion'
import { elMovimientoDelTicket, motivoTicket, type MovimientoCandidato } from './ticket'

const masDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

/** Los pagos del banco de la empresa por ese importe, en las fechas del ticket. */
export async function pagosCandidatos(companyId: string, fecha: string, totalCent: number): Promise<MovimientoCandidato[]> {
  const { data, error } = await tabla('bank_movement').select('id, op_date, amount, clean_concept, bank_concept, validated_at')
    .eq('company_id', companyId).eq('amount', -Math.abs(totalCent) / 100)
    .gte('op_date', masDias(fecha, -2)).lte('op_date', masDias(fecha, 7)).limit(20)
  if (error) throw new Error(mensaje('No se ha podido leer el banco', error))
  return ((data ?? []) as Record<string, unknown>[]).map((m) => ({
    id: String(m.id), fecha: String(m.op_date ?? ''), importeCent: Math.round(Number(m.amount) * 100),
    concepto: String(m.clean_concept ?? m.bank_concept ?? ''), contabilizado: !!m.validated_at,
  }))
}

/** Hace todo: el asiento desde el banco y la recibida apartada. Devuelve la frase para la ficha; si no puede, lanza con el porqué. */
export async function ticketAGasto(t: { invoiceId: string; companyId: string; fecha: string; totalCent: number; cuenta: string; concepto: string; quien: string | null }): Promise<string> {
  if (!/^6\d{2}/.test(t.cuenta)) throw new Error('Pon antes su cuenta de gasto (la 629… que corresponda).')
  const { mov, porque } = elMovimientoDelTicket(await pagosCandidatos(t.companyId, t.fecha, t.totalCent), { fecha: t.fecha, totalCent: t.totalCent })
  if (!mov) throw new Error(porque ?? 'No encuentro su pago en el banco.')
  const destino: Destino = { tipo: 'cuenta', concepto: t.concepto, lineas: [{ cuenta: t.cuenta, importe: Math.abs(t.totalCent) / 100 }] }
  await contabilizar(mov.id, destino, 'Ticket sin el nombre de la empresa: gasto sin IVA deducible')
  await rpc('conta_factura_descartar', { p_invoice: t.invoiceId, p_motivo: motivoTicket(t.cuenta, mov), p_quien_nombre: t.quien })
  return `Hecho: el pago del ${mov.fecha.split('-').reverse().join('/')} va como gasto (${t.cuenta} contra el banco, ${fmtMoney(Math.abs(t.totalCent) / 100)}, sin IVA deducible) y esta recibida queda apartada.`
}
