// tests/unit/modules/conta/e9c/qbo1112.ts
//
// E9c · Las 86 cuotas que devolvía conta_impagados de QBO en producción el 11/12/2026 (07:50, después de K14f), tal cual
// salen del motor de impagados, SIN NOMBRES (T11): cada cliente es «CLIENTE nn» con un id inventado. Mes del cargo, estado
// en GoCardless, céntimos, motivo y, si se pagó después de devolverse, el día en que llegó por el banco. Es la población
// real con la que se aprobó la maqueta (e9_pdf_v2): el informe tiene que dar sus mismas cifras (regla 31).

import type { CuotaDevuelta, CobroSinCuota } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'
import type { CuotaSinFicha } from '../../../../../src/modules/conta/facturacion/recibos/situacion'

type F = [gc: string, cliente: number, mes: string, estado: string, cent: number, motivo: string, pagadoEl: string | null]
const FILAS: F[] = [
  ["PM-E9C-001", 1, "2026-12", "charged_back", 2420, "El cliente lo reclamó a su banco (en las 8 semanas que tiene para hacerlo)", null],
  ["PM-E9C-002", 2, "2026-12", "failed", 13310, "Sin saldo en la cuenta", null],
  ["PM-E9C-003", 3, "2026-12", "failed", 3630, "Sin saldo en la cuenta", null],
  ["PM-E9C-004", 3, "2026-12", "failed", 24200, "Sin saldo en la cuenta", null],
  ["PM-E9C-005", 4, "2026-11", "failed", 6050, "Sin saldo en la cuenta", null],
  ["PM-E9C-006", 5, "2026-11", "failed", 9680, "Sin saldo en la cuenta", null],
  ["PM-E9C-007", 6, "2026-11", "failed", 24200, "Sin saldo en la cuenta", null],
  ["PM-E9C-008", 6, "2026-11", "failed", 48400, "Sin saldo en la cuenta", null],
  ["PM-E9C-009", 7, "2026-11", "failed", 7260, "Sin saldo en la cuenta", null],
  ["PM-E9C-010", 7, "2026-12", "failed", 7260, "Sin saldo en la cuenta", null],
  ["PM-E9C-011", 8, "2026-11", "failed", 7260, "Sin saldo en la cuenta", null],
  ["PM-E9C-012", 8, "2026-12", "failed", 7260, "Sin saldo en la cuenta", null],
  ["PM-E9C-013", 9, "2026-11", "failed", 7260, "Sin saldo en la cuenta", null],
  ["PM-E9C-014", 9, "2026-12", "failed", 7260, "Sin saldo en la cuenta", null],
  ["PM-E9C-015", 10, "2026-11", "failed", 8470, "El banco lo ha devuelto: el cliente tiene que hablar con su banco", "2026-11-06"],
  ["PM-E9C-016", 11, "2026-11", "failed", 6050, "Sin saldo en la cuenta", null],
  ["PM-E9C-017", 12, "2026-11", "failed", 7260, "Sin saldo en la cuenta", null],
  ["PM-E9C-018", 13, "2026-11", "failed", 2420, "El banco lo ha devuelto: el cliente tiene que hablar con su banco", null],
  ["PM-E9C-019", 13, "2026-11", "failed", 8470, "El banco lo ha devuelto: el cliente tiene que hablar con su banco", null],
  ["PM-E9C-020", 13, "2026-12", "failed", 2420, "El banco lo ha devuelto: el cliente tiene que hablar con su banco", null],
  ["PM-E9C-021", 13, "2026-12", "failed", 8470, "El banco lo ha devuelto: el cliente tiene que hablar con su banco", null],
  ["PM-E9C-022", 14, "2026-12", "failed", 6050, "Sin saldo en la cuenta", null],
  ["PM-E9C-023", 14, "2026-12", "failed", 12100, "Sin saldo en la cuenta", null],
  ["PM-E9C-024", 14, "2026-12", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-025", 14, "2026-12", "failed", 1210, "Sin saldo en la cuenta", null],
  ["PM-E9C-026", 15, "2026-11", "failed", 12100, "Sin saldo en la cuenta", null],
  ["PM-E9C-027", 15, "2026-12", "failed", 12100, "Sin saldo en la cuenta", null],
  ["PM-E9C-028", 16, "2026-12", "failed", 8470, "Sin saldo en la cuenta", null],
  ["PM-E9C-029", 17, "2026-11", "failed", 1210, "Sin saldo en la cuenta", null],
  ["PM-E9C-030", 17, "2026-12", "failed", 1210, "Sin saldo en la cuenta", null],
  ["PM-E9C-031", 18, "2026-11", "failed", 6050, "Sin saldo en la cuenta", null],
  ["PM-E9C-032", 18, "2026-12", "failed", 6050, "Sin saldo en la cuenta", null],
  ["PM-E9C-033", 19, "2026-11", "failed", 8470, "Sin saldo en la cuenta", null],
  ["PM-E9C-034", 20, "2026-11", "charged_back", 6050, "El cliente lo reclamó a su banco (en las 8 semanas que tiene para hacerlo)", null],
  ["PM-E9C-035", 20, "2026-12", "failed", 6050, "El banco lo ha devuelto: el cliente tiene que hablar con su banco", null],
  ["PM-E9C-036", 21, "2026-11", "failed", 18150, "Sin saldo en la cuenta", null],
  ["PM-E9C-037", 21, "2026-12", "failed", 18150, "Sin saldo en la cuenta", null],
  ["PM-E9C-038", 22, "2026-12", "failed", 6050, "Sin saldo en la cuenta", null],
  ["PM-E9C-039", 22, "2026-12", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-040", 23, "2026-11", "failed", 19360, "Sin saldo en la cuenta", null],
  ["PM-E9C-041", 23, "2026-11", "failed", 9680, "Sin saldo en la cuenta", null],
  ["PM-E9C-042", 24, "2026-11", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-043", 24, "2026-11", "failed", 19360, "Sin saldo en la cuenta", null],
  ["PM-E9C-044", 24, "2026-11", "failed", 12100, "Sin saldo en la cuenta", null],
  ["PM-E9C-045", 24, "2026-12", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-046", 24, "2026-12", "failed", 19360, "Sin saldo en la cuenta", null],
  ["PM-E9C-047", 24, "2026-12", "failed", 12100, "Sin saldo en la cuenta", null],
  ["PM-E9C-048", 25, "2026-11", "failed", 8470, "Sin saldo en la cuenta", null],
  ["PM-E9C-049", 25, "2026-12", "failed", 8470, "Sin saldo en la cuenta", null],
  ["PM-E9C-050", 26, "2026-11", "failed", 7260, "Sin saldo en la cuenta", "2026-11-21"],
  ["PM-E9C-051", 26, "2026-12", "failed", 7260, "Sin saldo en la cuenta", null],
  ["PM-E9C-052", 27, "2026-12", "failed", 4880, "Sin saldo en la cuenta", null],
  ["PM-E9C-053", 27, "2026-12", "failed", 12100, "Sin saldo en la cuenta", null],
  ["PM-E9C-054", 27, "2026-12", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-055", 27, "2026-12", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-056", 28, "2026-11", "failed", 12100, "Sin saldo en la cuenta", null],
  ["PM-E9C-057", 28, "2026-12", "failed", 12100, "Sin saldo en la cuenta", null],
  ["PM-E9C-058", 29, "2026-11", "charged_back", 7260, "El cliente lo reclamó a su banco (en las 8 semanas que tiene para hacerlo)", null],
  ["PM-E9C-059", 29, "2026-11", "charged_back", 18150, "El cliente lo reclamó a su banco (en las 8 semanas que tiene para hacerlo)", null],
  ["PM-E9C-060", 29, "2026-11", "charged_back", 12100, "El cliente lo reclamó a su banco (en las 8 semanas que tiene para hacerlo)", null],
  ["PM-E9C-061", 29, "2026-11", "charged_back", 3630, "El cliente lo reclamó a su banco (en las 8 semanas que tiene para hacerlo)", null],
  ["PM-E9C-062", 30, "2026-12", "failed", 7260, "Sin saldo en la cuenta", null],
  ["PM-E9C-063", 31, "2026-12", "failed", 1815, "Sin saldo en la cuenta", null],
  ["PM-E9C-064", 31, "2026-12", "failed", 1815, "Sin saldo en la cuenta", null],
  ["PM-E9C-065", 32, "2026-12", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-066", 33, "2026-11", "failed", 6050, "Sin saldo en la cuenta", null],
  ["PM-E9C-067", 33, "2026-11", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-068", 33, "2026-12", "failed", 7260, "Sin saldo en la cuenta", null],
  ["PM-E9C-069", 33, "2026-12", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-070", 33, "2026-12", "failed", 6050, "Sin saldo en la cuenta", null],
  ["PM-E9C-071", 34, "2026-11", "failed", 8470, "Sin saldo en la cuenta", null],
  ["PM-E9C-072", 35, "2026-11", "failed", 8470, "Sin saldo en la cuenta", null],
  ["PM-E9C-073", 35, "2026-12", "failed", 8470, "Sin saldo en la cuenta", null],
  ["PM-E9C-074", 36, "2026-11", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-075", 36, "2026-11", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-076", 37, "2026-11", "failed", 6050, "Cuenta bloqueada", "2026-11-11"],
  ["PM-E9C-077", 38, "2026-11", "failed", 12100, "Sin saldo en la cuenta", null],
  ["PM-E9C-078", 39, "2026-11", "failed", 14520, "Sin saldo en la cuenta", null],
  ["PM-E9C-079", 39, "2026-11", "failed", 3630, "Sin saldo en la cuenta", null],
  ["PM-E9C-080", 40, "2026-11", "failed", 6050, "Sin saldo en la cuenta", null],
  ["PM-E9C-081", 40, "2026-11", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-082", 40, "2026-11", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-083", 40, "2026-12", "failed", 6050, "Sin saldo en la cuenta", null],
  ["PM-E9C-084", 40, "2026-12", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-085", 41, "2026-12", "failed", 2420, "Sin saldo en la cuenta", null],
  ["PM-E9C-086", 41, "2026-12", "failed", 8470, "Sin saldo en la cuenta", null]
]

export const partyDe = (n: number) => `00000000-0000-4000-8000-0000000e9c${String(n).padStart(2, '0')}`
const dia = (mes: string) => `${mes}-04`

export const CUOTAS_QBO_1112: CuotaDevuelta[] = FILAS.map(([gcId, n, mes, estadoGc, cent, motivo, pagadoEl]) => ({
  gcId, reciboId: `${partyDe(n)}|${mes}`, partyId: partyDe(n), cliente: `CLIENTE ${String(n).padStart(2, '0')}`, mes, estadoGc, fecha: dia(mes),
  devueltoEl: mes === '2026-11' ? '2026-11-06' : '2026-12-08', cent, motivo, pagadoPor: pagadoEl ? 'banco' : null, pagadoEl, correo: null,
}))

/** El cobro por transferencia sin cuota de aquel día (300,00 € del 26/11): es de un cliente que devolvió el 08/12, así que no cubre nada. */
export const SIN_CUOTA_QBO_1112: CobroSinCuota[] = [{ partyId: partyDe(27), via: 'transferencia', fecha: '2026-11-26', cent: 30000 }]

/** Lo cargado por GoCardless en noviembre y diciembre (conta_gc_cobro de QBO, por la fecha del cargo, sin anuladas). */
export const CARGADO_QBO_1112: Record<string, number> = { '2026-11': 2409414, '2026-12': 2653089 }

/**
 * Opción A (Julio, 11/12) · Las cuotas de pagadores sin ficha de aquel día (conta_recibos_cobros de diciembre, sin_ficha):
 * un pagador con dos devueltas (121,00 € del 03/12 y 40,00 € del 04/12; conta_impagados.sin_ficha: 2 cuotas, 161,00 €) y
 * otro con dos cobradas (no son deuda). Nombres e ids inventados (T11).
 */
export const SIN_FICHA_QBO_1112: CuotaSinFicha[] = [
  { id: 'PM-E9C-SF1', pagadorId: 'CU-E9C-SF1', pagador: 'Pagador Sin Ficha Inventado', mes: '2026-12', fecha: '2026-12-03', cent: 12100, estadoGc: 'failed', motivo: 'Sin saldo en la cuenta' },
  { id: 'PM-E9C-SF2', pagadorId: 'CU-E9C-SF1', pagador: 'Pagador Sin Ficha Inventado', mes: '2026-12', fecha: '2026-12-04', cent: 4000, estadoGc: 'failed', motivo: 'Sin saldo en la cuenta' },
  { id: 'PM-E9C-SF3', pagadorId: 'CU-E9C-SF2', pagador: 'Otro Pagador Inventado', mes: '2026-12', fecha: '2026-12-04', cent: 6050, estadoGc: 'paid_out', motivo: null },
  { id: 'PM-E9C-SF4', pagadorId: 'CU-E9C-SF2', pagador: 'Otro Pagador Inventado', mes: '2026-12', fecha: '2026-12-04', cent: 2420, estadoGc: 'paid_out', motivo: null },
]
