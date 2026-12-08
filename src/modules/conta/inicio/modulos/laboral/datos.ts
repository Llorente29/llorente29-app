// src/modules/conta/inicio/modulos/laboral/datos.ts
//
// D5 · Lo que lee el Inicio de Laboral: SOLO LEE. Los contratos de Laboral (lab_contrato, con el nombre de su persona), las
// nóminas guardadas (payroll_cost, las de Laboral › Nóminas) y las que llegaron sin casar (payroll_inbox). Lo que no se
// puede leer se dice (no se pinta un 0).

import { tabla } from '@/modules/conta/services/bd'
import type { Contrato, Nomina } from './vista'

type Fila = Record<string, unknown>
const str = (x: unknown) => (x === null || x === undefined || x === '' ? null : String(x))

export async function leerContratos(accountId: string, desde: string): Promise<Contrato[]> {
  const { data, error } = await tabla('lab_contrato').select('employee_id, fecha_alta, fecha_baja, motivo_baja, employees(name)')
    .eq('account_id', accountId).or(`fecha_alta.gte.${desde},fecha_baja.gte.${desde}`)
  if (error) throw new Error(`No se han podido leer los contratos: ${error.message}`)
  return ((data ?? []) as Fila[]).map((r) => ({ employeeId: String(r.employee_id), nombre: str((r.employees as Fila | null)?.name) ?? 'Sin nombre',
    alta: str(r.fecha_alta), baja: str(r.fecha_baja), motivo: str(r.motivo_baja) }))
}

export async function leerNominas(accountId: string, year: number, month: number): Promise<{ nominas: Nomina[]; sinCasar: number }> {
  const [n, b] = await Promise.all([
    tabla('payroll_cost').select('period_year, period_month, status, total_cost, needs_review').eq('account_id', accountId).eq('period_year', year).eq('period_month', month),
    tabla('payroll_inbox').select('id', { count: 'exact', head: true }).eq('account_id', accountId).in('status', ['unmatched', 'error']),
  ])
  if (n.error) throw new Error(`No se han podido leer las nóminas: ${n.error.message}`)
  if (b.error) throw new Error(`No se han podido leer las nóminas que llegaron: ${b.error.message}`)
  return {
    nominas: ((n.data ?? []) as Fila[]).map((r) => ({ year: Number(r.period_year), month: Number(r.period_month), status: r.status === 'definitiva' ? 'definitiva' : 'borrador',
      totalCost: r.total_cost === null || r.total_cost === undefined ? null : Number(r.total_cost), needsReview: r.needs_review === true })),
    sinCasar: b.count ?? 0,
  }
}
