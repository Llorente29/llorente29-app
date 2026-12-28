// src/modules/conta/laboral/importar/listadoRevision.ts
//
// LAB3c · Lo puro del paso «Revisar» y del final: el desglose que suma, lo que falta por decir, el filtro y el texto de lo traído.

import { norm } from './listadoCegid'
import type { FilaEnsayada, ResumenEnsayo, Traidas } from './listadoService'

export type EstadoFila = 'crear' | 'completar' | 'igual' | 'espera_empresa' | 'duda' | 'ignorar'

export type EstadoGrupo = EstadoFila | 'por_decidir'

const GRUPOS: { estado: EstadoGrupo; texto: string }[] = [
  { estado: 'crear', texto: 'se crean' }, { estado: 'completar', texto: 'se completan' }, { estado: 'igual', texto: 'ya están igual' },
  { estado: 'espera_empresa', texto: 'esperan a que su empresa esté en Sumied' }, { estado: 'duda', texto: 'con dudas' },
  { estado: 'por_decidir', texto: 'por decidir: no se traen hasta que elijas' }, { estado: 'ignorar', texto: 'apartadas' },
]

/** El desglose del ensayo: una cifra principal (filas) y los grupos que la suman. */
export function desgloseDelEnsayo(r: ResumenEnsayo, porDecidir = 0) {
  // «Por decidir» sale de las apartadas: sigue sumando las mismas filas.
  const grupos = GRUPOS.map((g) => ({ ...g, n: g.estado === 'por_decidir' ? porDecidir : g.estado === 'ignorar' ? (r.acciones.ignorar ?? 0) - porDecidir : r.acciones[g.estado] ?? 0 }))
  return { total: r.filas, grupos, crear: r.acciones.crear, completar: r.acciones.completar, cuadra: grupos.reduce((n, g) => n + g.n, 0) === r.filas }
}

/** Lo que aún no se ha dicho de las columnas: la empresa y el trabajador, por su código o su NIF, y el nombre. */
export function faltaPorDecir(mapeo: Record<string, string>): { dato: string; texto: string }[] {
  const dicho = new Set(Object.values(mapeo).filter(Boolean))
  const out: { dato: string; texto: string }[] = []
  if (!dicho.has('empresa_codigo') && !dicho.has('empresa_nif')) out.push({ dato: 'empresa', texto: 'el código o el NIF de la empresa' })
  if (!dicho.has('trabajador_codigo') && !dicho.has('nif')) out.push({ dato: 'trabajador', texto: 'el código o el NIF del trabajador' })
  if (!dicho.has('nombre')) out.push({ dato: 'nombre', texto: 'el nombre' })
  return out
}

/** Una fila apartada por no traer contrato ni afiliación (regla 9: no se cuenta como trabajador sin que alguien lo elija). */
export const estaPorDecidir = (f: FilaEnsayada, sinContratoNiAfiliacion: ReadonlySet<number>): boolean =>
  f.accion === 'ignorar' && f.elegido?.accion === 'ignorar' && sinContratoNiAfiliacion.has(f.fila_n)

/** Qué filas no traen contrato ni afiliación (solo si el listado dice cuál es cada una de las dos columnas). */
export function filasSinContratoNiAfiliacion(filas: readonly { fila: number; datos: Record<string, string> }[], colContrato?: string, colNaf?: string): Set<number> {
  if (!colContrato || !colNaf) return new Set()
  return new Set(filas.filter((f) => !f.datos[colContrato] && !f.datos[colNaf]).map((f) => f.fila))
}

export function filtrarFilas(
  filas: readonly FilaEnsayada[], estado: 'todos' | EstadoGrupo | 'con_aviso', buscar: string, texto: (fila: number) => string,
  porDecidir: ReadonlySet<number> = new Set(),
): FilaEnsayada[] {
  const q = norm(buscar)
  return filas.filter((f) => {
    if (estado === 'por_decidir') { if (!estaPorDecidir(f, porDecidir)) return false }
    else if (estado === 'ignorar') { if (f.accion !== 'ignorar' || estaPorDecidir(f, porDecidir)) return false }
    else if (estado === 'con_aviso' ? f.mensajes.length === 0 : estado !== 'todos' && f.accion !== estado) return false
    return !q || norm(texto(f.fila_n)).includes(q)
  })
}

const MILES = new Intl.NumberFormat('es-ES', { useGrouping: 'always' })
const num = (n: number) => MILES.format(n)

/** «Creadas 98 fichas en 41 empresas. 30 esperan a que su empresa esté en Sumied. 2 con dudas.» */
export function textoDeTraidas(t: Traidas): string {
  const partes = [
    `${t.creadas === 1 ? 'Creada 1 ficha' : `Creadas ${num(t.creadas)} fichas`} en ${num(t.empresas)} ${t.empresas === 1 ? 'empresa' : 'empresas'}.`,
    t.completadas ? `${num(t.completadas)} ${t.completadas === 1 ? 'ficha completada' : 'fichas completadas'}.` : '',
    t.contratos ? `${num(t.contratos)} ${t.contratos === 1 ? 'contrato' : 'contratos'}, contando los que ya acabaron.` : '',
    t.iguales ? `${num(t.iguales)} ya estaban igual.` : '',
    t.esperan ? `${num(t.esperan)} ${t.esperan === 1 ? 'espera' : 'esperan'} a que su empresa esté en Sumied.` : '',
    t.dudas ? `${num(t.dudas)} con dudas.` : '',
    t.apartadas ? `${num(t.apartadas)} ${t.apartadas === 1 ? 'apartada' : 'apartadas'}.` : '',
  ]
  return partes.filter(Boolean).join(' ')
}
