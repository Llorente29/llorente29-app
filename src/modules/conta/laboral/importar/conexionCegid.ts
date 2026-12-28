// src/modules/conta/laboral/importar/conexionCegid.ts
//
// LAB3f · Lo puro de traer por la conexión: lo leído del laboral de Cegid, en la forma de un listado (listadoCegid.ts),
// para que siga el mismo camino de ensayar, revisar, traer y deshacer. Sin red ni base.

import type { LecturaCegid } from '@/modules/conta/services/erp10LaboralService'
import type { ListadoLeido } from './listadoCegid'

export interface EmpresaAbierta { id: string; codigo: string; nombre: string }

/** Lo leído, como un listado: una fila por persona, con sus columnas ya sabidas. */
export function listadoDeLectura(l: LecturaCegid): { leido: ListadoLeido; mapeo: Record<string, string>; falta: Map<number, string[]> } {
  const columnas = l.columnas.map(([c]) => c)
  const filas = l.filas.map((f, i) => ({ fila: i + 1, datos: f.datos }))
  return {
    leido: { columnas, filas, ejemplos: {}, fuera: { totales: 0, soloEmpresa: 0, vacias: 0 }, filaCabecera: 0, avisos: l.avisos },
    mapeo: Object.fromEntries(l.columnas),
    falta: new Map(l.filas.map((f, i) => [i + 1, f.falta])),
  }
}

/** Lo que da nombre al contenido: si Cegid no ha cambiado, es el mismo lote de la otra vez. */
export const contenidoDeLectura = (l: LecturaCegid): string =>
  JSON.stringify([l.empresa.codigo, l.columnas, l.filas.map((f) => Object.entries(f.datos).sort(([a], [b]) => (a < b ? -1 : 1)))])

/** Qué falta en Cegid y a cuántos, de más a menos. Lo de entre paréntesis (una clave, un número) no separa. */
export function resumenDeFaltas(l: LecturaCegid): { que: string; n: number }[] {
  const m = new Map<string, number>()
  for (const f of l.filas) {
    const suyas = new Set(f.falta.map((x) => (x.startsWith('importe de ') ? 'importe de algún concepto del sueldo' : x.replace(/ \(.*\)$/, ''))))
    for (const x of suyas) m.set(x, (m.get(x) ?? 0) + 1)
  }
  return [...m].map(([que, n]) => ({ que, n })).sort((a, b) => b.n - a.n || a.que.localeCompare(b.que))
}

const EUROS = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' })
/** «Salario base 1.200,00 € · Plus de transporte 80,00 € · IRPF 12 %»: para compararlo con la nómina. Vacío si no hay nada. */
export function sueldoEnCegid(datos: Record<string, string>): string {
  let conceptos: { nombre: string; importe: number }[] = []
  try { conceptos = JSON.parse(datos['Sueldo del contrato'] ?? '[]') } catch { /* sin sueldo */ }
  const irpf = datos['IRPF del contrato (%)']
  return [...conceptos.map((c) => `${c.nombre} ${EUROS.format(c.importe)}`), irpf ? `IRPF ${irpf.replace('.', ',')} %` : ''].filter(Boolean).join(' · ')
}

/** Los códigos salen en orden de número; lo que no es un número no vale para la conexión. */
export const empresasDeLaConexion = (xs: readonly { id: string; codigo: string | null; nombre: string | null; company_id: string | null }[]): EmpresaAbierta[] =>
  xs.filter((x) => x.company_id && /^\d+$/.test((x.codigo ?? '').trim()) && Number(x.codigo) > 0)
    .map((x) => ({ id: x.id, codigo: String(Number(x.codigo)), nombre: x.nombre || `Empresa ${Number(x.codigo)}` }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || Number(a.codigo) - Number(b.codigo))
