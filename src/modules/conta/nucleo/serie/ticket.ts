// src/modules/conta/nucleo/serie/ticket.ts
//
// E2 · Norma de Julio (05/12, 19:24): un ticket o factura simplificada que no lleva el nombre ni el NIF de la empresa
// no es una factura recibida. Si es un gasto de la empresa, entra como asiento de gasto desde su movimiento del banco
// (tesorería, serie 3), por el total con el IVA dentro (ese IVA no se deduce): la cuenta de gasto al debe, el banco al
// haber. La recibida se aparta (se descarta con su motivo y, si la tenía, con su propuesta de asiento).
// Aquí, sin pantalla ni base: cuándo se ofrece y qué movimiento del banco es el suyo.

import { fmtMoney } from '@/lib/format'

/** ¿Se ofrece «Es un ticket sin nuestro nombre»? Cuando no va a nombre de la empresa (o no se ha podido leer) y no está contabilizada. */
export function seOfreceTicket(o: { caso: string | null | undefined; contabilizada: boolean; descartada: boolean }): boolean {
  if (o.contabilizada || o.descartada) return false
  return o.caso === 'sin_leer' || o.caso === 'fuera'
}

/** Un movimiento del banco candidato. */
export interface MovimientoCandidato { id: string; fecha: string; importeCent: number; concepto: string; contabilizado: boolean }

const dias = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000)

/**
 * El movimiento del banco del ticket: un pago (negativo) por el total exacto, sin contabilizar, entre 2 días antes y 7
 * después de la fecha del ticket. Si hay uno, ese; si no hay o hay varios, el porqué (nunca se elige a ciegas).
 */
export function elMovimientoDelTicket(movs: readonly MovimientoCandidato[], t: { fecha: string; totalCent: number }):
  { mov: MovimientoCandidato | null; porque: string | null } {
  const encajan = movs.filter((m) => !m.contabilizado && m.importeCent === -Math.abs(t.totalCent)
    && dias(m.fecha, t.fecha) >= -2 && dias(m.fecha, t.fecha) <= 7)
  if (encajan.length === 1) return { mov: encajan[0], porque: null }
  const euros = fmtMoney(Math.abs(t.totalCent) / 100).replace(' €', '')
  if (!encajan.length) return { mov: null, porque: `No encuentro en el banco un pago de ${euros} € sin contabilizar cerca del ${t.fecha.split('-').reverse().join('/')}. Contabilízalo desde Tesorería y aparta esta.` }
  return { mov: null, porque: `Hay ${encajan.length} pagos de ${euros} € sin contabilizar en esas fechas: elige el suyo en Tesorería y aparta esta.` }
}

/** El motivo con el que se aparta la recibida. */
export const motivoTicket = (cuenta: string, mov: { fecha: string }) =>
  `Ticket sin el nombre de la empresa: va como gasto sin IVA deducible, desde el banco (${cuenta}, ${mov.fecha.split('-').reverse().join('/')})`
