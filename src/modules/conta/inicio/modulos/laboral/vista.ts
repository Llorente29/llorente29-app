// src/modules/conta/inicio/modulos/laboral/vista.ts
//
// D5 · El Inicio de Laboral, sin React ni base. NO calcula nada nuevo: cuenta lo que ya guarda Laboral.
//   · Altas y bajas del mes: los contratos de Laboral (lab_contrato, los de la ficha de cada persona) con su fecha de alta
//     o de baja en el mes de hoy.
//   · Nóminas del mes: las nóminas del mes anterior (el que se cierra; llegan a primeros), las de Personal › Nóminas
//     (payroll_cost): cuántas, su coste y cuántas están en borrador o por revisar; y las que llegaron y no se han podido
//     casar con nadie (payroll_inbox), con su botón.
// Lo prueba tests/unit/modules/conta/d5inicio.

import type { Catalogo, DefTarjeta } from '../../marco/configInicio'

export type IdTarjetaLaboral = 'altasBajas' | 'nominas'

export const TARJETAS_LABORAL: readonly DefTarjeta<IdTarjetaLaboral>[] = [
  { id: 'altasBajas', titulo: 'Altas y bajas del mes', dice: 'Quién entra y quién sale este mes, con su ficha', fuente: 'Los contratos de Laboral: su fecha de alta y de baja' },
  { id: 'nominas', titulo: 'Nóminas del mes', dice: 'Las nóminas del mes que se cierra: cuántas, su coste y las que faltan por casar', fuente: 'Laboral › Nóminas: las nóminas guardadas y las que llegaron sin casar' },
]

export const CATALOGO_LABORAL: Catalogo<IdTarjetaLaboral> = {
  tarjetas: TARJETAS_LABORAL,
  estandar: { version: 1, tarjetas: [{ id: 'altasBajas', tamano: 'medio' }, { id: 'nominas', tamano: 'medio' }] },
}

export interface Contrato { employeeId: string; nombre: string; alta: string | null; baja: string | null; motivo: string | null }
export interface Movimiento { employeeId: string; nombre: string; fecha: string; motivo: string | null }

/** Las altas y las bajas con fecha en el mes de hoy (AAAA-MM), por fecha. */
export function altasYBajas(cs: readonly Contrato[], hoy: string): { altas: Movimiento[]; bajas: Movimiento[] } {
  const mes = hoy.slice(0, 7)
  const por = (xs: Movimiento[]) => xs.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.nombre.localeCompare(b.nombre, 'es'))
  return {
    altas: por(cs.filter((c) => c.alta?.startsWith(mes)).map((c) => ({ employeeId: c.employeeId, nombre: c.nombre, fecha: c.alta!, motivo: null }))),
    bajas: por(cs.filter((c) => c.baja?.startsWith(mes)).map((c) => ({ employeeId: c.employeeId, nombre: c.nombre, fecha: c.baja!, motivo: c.motivo }))),
  }
}

export interface Nomina { year: number; month: number; status: 'borrador' | 'definitiva'; totalCost: number | null; needsReview: boolean }

/** El mes anterior al de hoy: {year, month}. */
export function mesQueSeCierra(hoy: string): { year: number; month: number } {
  const a = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7))
  return m === 1 ? { year: a - 1, month: 12 } : { year: a, month: m - 1 }
}

/** Las nóminas de un mes: cuántas, el coste que se sabe (y cuántas no lo traen), y las que piden algo. */
export function nominasDelMes(ns: readonly Nomina[], year: number, month: number) {
  const xs = ns.filter((n) => n.year === year && n.month === month)
  const conCoste = xs.filter((n) => n.totalCost !== null)
  return {
    n: xs.length,
    coste: Math.round(conCoste.reduce((s, n) => s + (n.totalCost ?? 0) * 100, 0)) / 100,
    sinCoste: xs.length - conCoste.length,
    porRevisar: xs.filter((n) => n.status === 'borrador' || n.needsReview).length,
  }
}
