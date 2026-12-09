// src/modules/conta/inicio/piel/servicioInicioPiel.ts
//
// D4b · Lo que el Inicio con el aspecto nuevo lee y no leía nadie ya: los asientos por revisar de cada mes del ejercicio
// (para «Estado del año») y los últimos asientos contabilizados. Solo lectura de journal_entry/journal_line, lo mismo que
// el libro diario; nada nuevo en la base. Lo demás (lo pendiente, bancos, IVA, saldos) lo leen las funciones de siempre.

import { mensaje, tabla } from '@/modules/conta/services/bd'

type Fila = Record<string, unknown>

/** Los asientos propuestos o en borrador de la empresa entre dos fechas, contados por mes (AAAA-MM). */
export async function porRevisarPorMes(accountId: string, companyId: string, desde: string, hasta: string): Promise<Map<string, number>> {
  const { data, error } = await tabla('journal_entry').select('entry_date')
    .eq('account_id', accountId).eq('company_id', companyId).in('status', ['propuesto', 'borrador'])
    .gte('entry_date', desde).lte('entry_date', hasta).limit(10000)
  if (error) throw new Error(mensaje('No se han podido contar los asientos por revisar', error))
  const m = new Map<string, number>()
  for (const f of (data ?? []) as Fila[]) { const k = String(f.entry_date).slice(0, 7); m.set(k, (m.get(k) ?? 0) + 1) }
  return m
}

export interface AsientoReciente { id: string; serie: number; numero: number | null; fecha: string; concepto: string; origen: string; importe: number }

/** Una palabra para de dónde sale cada asiento (la etiqueta gris de la lista). */
const ORIGEN: Readonly<Record<string, string>> = {
  supplier_invoice: 'Recibida', customer_invoice: 'Expedida', sales_day: 'Ventas', sales_adjustment: 'Plataforma', supplier_payment: 'Pago',
  customer_payment: 'Cobro', channel_settlement: 'Plataforma', licensed_settlement: 'Socio de marca', payroll: 'Nóminas', bank: 'Banco',
  vat_settlement: 'IVA', manual: 'A mano', template: 'Predefinido', reversal: 'Contraasiento', opening: 'Apertura', closing: 'Cierre',
  migrated: 'Traído', purchase_accrual: 'Sin factura', purchase_accrual_reversal: 'Sin factura',
}
export const origenCorto = (o: string): string => ORIGEN[o] ?? ''

/** Los últimos asientos validados (los más nuevos por fecha y número), con lo que suman al debe (que es lo del haber). */
export async function ultimosAsientos(accountId: string, companyId: string, cuantos = 6): Promise<AsientoReciente[]> {
  const { data, error } = await tabla('journal_entry').select('id, series, number, entry_date, concept, source_type, journal_line(debit)')
    .eq('account_id', accountId).eq('company_id', companyId).eq('status', 'validado')
    .order('entry_date', { ascending: false }).order('number', { ascending: false }).limit(cuantos)
  if (error) throw new Error(mensaje('No se han podido leer los últimos asientos', error))
  return ((data ?? []) as Fila[]).map((f) => ({
    id: String(f.id), serie: Number(f.series), numero: f.number == null ? null : Number(f.number), fecha: String(f.entry_date),
    concepto: String(f.concept ?? ''), origen: String(f.source_type ?? ''),
    importe: Math.round(((f.journal_line ?? []) as Fila[]).reduce((s, l) => s + Number(l.debit ?? 0) * 100, 0)) / 100,
  }))
}
