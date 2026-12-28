// src/modules/conta/laboral/importar/conexionCegid.ts
//
// LAB3f · Lo puro de traer por la conexión: lo leído del laboral de Cegid, en la forma de un listado (listadoCegid.ts),
// para que siga el mismo camino de ensayar, revisar, traer y deshacer. Sin red ni base.

import type { LecturaCegid } from '@/modules/conta/services/erp10LaboralService'
import type { ListadoLeido } from './listadoCegid'

export interface EmpresaAbierta { id: string; codigo: string; nombre: string }

/** Lo leído, como un listado: una fila por persona, con sus columnas ya sabidas. */
export function listadoDeLectura(l: LecturaCegid): { leido: ListadoLeido; mapeo: Record<string, string> } {
  const columnas = l.columnas.map(([c]) => c)
  const filas = l.filas.map((f, i) => ({ fila: i + 1, datos: f.datos }))
  return {
    leido: { columnas, filas, ejemplos: {}, fuera: { totales: 0, soloEmpresa: 0, vacias: 0 }, filaCabecera: 0, avisos: l.avisos },
    mapeo: Object.fromEntries(l.columnas),
  }
}

/** Lo que da nombre al contenido: si Cegid no ha cambiado, es el mismo lote de la otra vez. */
export const contenidoDeLectura = (l: LecturaCegid): string =>
  JSON.stringify([l.empresa.codigo, l.columnas, l.filas.map((f) => Object.entries(f.datos).sort(([a], [b]) => (a < b ? -1 : 1)))])

/** Lo que hay que decir de cada persona, por su fila: lo que no deja saber si está de alta, los avisos y lo vacío. */
export const avisosDeLectura = (l: LecturaCegid): Map<number, string[]> => new Map(l.filas.map((f, i) => [i + 1, [
  ...(f.aparta ? [f.aparta] : []), ...f.avisos, ...(f.vacio.length ? [`Vacío o a cero en Cegid: ${f.vacio.join(', ')}.`] : []),
]]))

/** Las filas que no entran sin que alguien lo diga: no se sabe si siguen de alta. */
export const filasPorAclarar = (l: LecturaCegid): Set<number> => new Set(l.filas.flatMap((f, i) => (f.aparta ? [i + 1] : [])))

/** Qué está vacío o a cero en Cegid y a cuántas personas, de más a menos. */
export function resumenDeVacios(l: LecturaCegid): { que: string; n: number }[] {
  const m = new Map<string, number>()
  for (const f of l.filas) {
    for (const x of new Set(f.vacio.map((v) => (v.startsWith('importe de ') ? 'importe de algún concepto del sueldo' : v)))) m.set(x, (m.get(x) ?? 0) + 1)
  }
  return [...m].map(([que, n]) => ({ que, n })).sort((a, b) => b.n - a.n || a.que.localeCompare(b.que))
}

const EUROS = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' })
const pc = (n: number | string) => `${String(n).replace('.', ',')} %`
const leer = <T,>(t: string | undefined): T | null => { try { return t ? JSON.parse(t) as T : null } catch { return null } }

/**
 * El sueldo del contrato y la última nómina, uno al lado de otra. Los importes, tal como los tiene Cegid: la modalidad de cobro
 * (al mes, al día…) llega con una clave, y se enseña la clave.
 */
export function sueldoEnCegid(datos: Record<string, string>): { contrato: string; nomina: string } {
  const conceptos = leer<{ nombre: string; importe: number; modalidad: number | null }[]>(datos['Sueldo del contrato']) ?? []
  const irpf = datos['IRPF del contrato (%)']
  const n = leer<{ anio: number; mes: number; devengado: number; irpf: number }>(datos['Última nómina'])
  return {
    contrato: [...conceptos.map((c) => `${c.nombre} ${EUROS.format(c.importe)}${c.modalidad === null ? '' : ` (cobro ${c.modalidad})`}`), irpf ? `IRPF ${pc(irpf)}` : ''].filter(Boolean).join(' · '),
    nomina: n ? `${String(n.mes).padStart(2, '0')}/${n.anio}: devengado ${EUROS.format(n.devengado)} · IRPF ${pc(n.irpf)}` : '',
  }
}

/** Los códigos salen en orden de número; lo que no es un número no vale para la conexión. */
export const empresasDeLaConexion = (xs: readonly { id: string; codigo: string | null; nombre: string | null; company_id: string | null }[]): EmpresaAbierta[] =>
  xs.filter((x) => x.company_id && /^\d+$/.test((x.codigo ?? '').trim()) && Number(x.codigo) > 0)
    .map((x) => ({ id: x.id, codigo: String(Number(x.codigo)), nombre: x.nombre || `Empresa ${Number(x.codigo)}` }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || Number(a.codigo) - Number(b.codigo))
