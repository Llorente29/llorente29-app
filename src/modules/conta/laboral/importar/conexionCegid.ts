// src/modules/conta/laboral/importar/conexionCegid.ts
//
// LAB3f · Lo puro de traer por la conexión: lo leído del laboral de Cegid, en la forma de un listado (listadoCegid.ts),
// para que siga el mismo camino de ensayar, revisar, traer y deshacer. Sin red ni base.

import type { LecturaCegid } from '@/modules/conta/services/erp10LaboralService'
import type { FilaListado, ListadoLeido } from './listadoCegid'
import type { FilaEnsayada, ResumenEnsayo } from './listadoService'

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
  JSON.stringify([l.empresa.codigo, l.columnas, l.columnasContratos, l.filas.map((f) => [f.datos, ...f.contratos].map((d) => Object.entries(d).sort(([a], [b]) => (a < b ? -1 : 1))))])

/** El nombre del lote, con el código de la empresa al final: por él se sabe de qué empresa es. */
export const nombreDeLectura = (e: Pick<EmpresaAbierta, 'nombre' | 'codigo'>): string => `Conexión con Cegid · ${e.nombre} (${e.codigo})`
export const codigoDelNombre = (nombre: string): string => /\((\d+)\)$/.exec(nombre.trim())?.[1] ?? ''

/** Hasta cuántos contratos caben por persona: la fila de un contrato es la de su persona por mil, más su orden. */
const POR_PERSONA = 1000
/** De qué persona es la fila de un contrato. */
export const personaDeContrato = (fila: number): number => Math.floor(fila / POR_PERSONA)

/**
 * Los contratos de esas personas, como filas de la hoja «contratos». El número de Cegid se pone solo a quien se crea: en una ficha
 * que ya estaba, los contratos llevan la numeración de Sumied, y el 1 de aquí no tiene por qué ser el 1 de allí.
 */
export function filasDeContratos(l: LecturaCegid, personas: ReadonlyMap<number, { nueva: boolean; situacion?: boolean }>): FilaListado[] {
  if (l.filas.length >= 9999 || l.filas.some((f) => f.contratos.length >= POR_PERSONA)) throw new Error('Son demasiados contratos para traerlos de una vez.')
  return l.filas.flatMap((f, i) => {
    const p = personas.get(i + 1)
    if (!p) return []
    return f.contratos.map((c, j) => {
      const datos = { ...c }
      if (!p.nueva) delete datos['Número de contrato']
      // Si Sumied y Cegid no dicen lo mismo de si sigue de alta, su final cerraría aquí el contrato sin que nadie lo haya dicho.
      if (p.situacion && j === 0) delete datos['Final del contrato']
      return { fila: (i + 1) * POR_PERSONA + j, datos }
    })
  })
}

/** Cada persona con lo suyo y lo de sus contratos: si algo de ellos cambia, la persona se completa; si uno no entra, se dice en su fila. */
export function juntarContratos(personas: readonly FilaEnsayada[], contratos: readonly FilaEnsayada[]): { personas: FilaEnsayada[]; nuevos: number } {
  const de = new Map<number, FilaEnsayada[]>()
  for (const c of contratos) { const p = personaDeContrato(c.fila_n); de.set(p, [...(de.get(p) ?? []), c]) }
  let nuevos = 0
  const juntas = personas.map((p) => {
    const suyos = (de.get(p.fila_n) ?? []).filter((c) => c.elegido?.accion !== 'ignorar')
    const seTrae = p.accion === 'crear' || p.accion === 'completar' || p.accion === 'igual'
    if (!seTrae) return p
    const cambian = suyos.filter((c) => c.accion === 'completar')
    nuevos += cambian.filter((c) => c.contrato === 'crear').length
    const aparte = p.otroContrato ? ['En Sumied ya tiene abierto un contrato con otra fecha: sus contratos de Cegid no se traen.'] : []
    if (p.situacion) aparte.push('En Sumied y en Cegid no dice lo mismo de si sigue de alta: en Sumied no se cambia.')
    const mensajes = [...aparte, ...new Set(suyos.flatMap((c) => c.mensajes.map((m) => (c.accion === 'duda' ? `Un contrato suyo no entra: ${m}` : m))))].filter((m) => !p.mensajes.includes(m))
    return {
      ...p, accion: p.accion === 'igual' && cambian.length ? 'completar' as const : p.accion, mensajes: [...p.mensajes, ...mensajes],
      diferencias: p.diferencias + suyos.reduce((n, c) => n + c.diferencias, 0),
    }
  })
  return { personas: juntas, nuevos: nuevos + personas.filter((p) => p.contrato === 'crear' && (p.accion === 'crear' || p.accion === 'completar')).length }
}

/** Cuántas personas hay en cada grupo. */
export function contarAcciones(personas: readonly FilaEnsayada[]): ResumenEnsayo['acciones'] {
  const n = { crear: 0, completar: 0, igual: 0, espera_empresa: 0, duda: 0, ignorar: 0 }
  for (const p of personas) n[p.accion ?? 'duda']++
  return n
}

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
