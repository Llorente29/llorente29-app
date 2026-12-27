// src/modules/conta/laboral/importar/listadoRevision.ts
//
// LAB3c · Lo puro del paso «Revisar» y del final: el desglose que suma, lo que falta por decir, el filtro y el texto de lo traído.

import { norm } from './listadoCegid'
import type { FilaEnsayada, ResumenEnsayo, Traidas } from './listadoService'

export type EstadoFila = 'crear' | 'completar' | 'igual' | 'espera_empresa' | 'duda' | 'ignorar'

const GRUPOS: { estado: EstadoFila; texto: string }[] = [
  { estado: 'crear', texto: 'se crean' }, { estado: 'completar', texto: 'se completan' }, { estado: 'igual', texto: 'ya están igual' },
  { estado: 'espera_empresa', texto: 'esperan a que su empresa esté en Sumied' }, { estado: 'duda', texto: 'con dudas' }, { estado: 'ignorar', texto: 'apartadas' },
]

/** El desglose del ensayo: una cifra principal (filas) y los grupos que la suman. */
export function desgloseDelEnsayo(r: ResumenEnsayo) {
  const grupos = GRUPOS.map((g) => ({ ...g, n: r.acciones[g.estado] ?? 0 }))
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

export function filtrarFilas(
  filas: readonly FilaEnsayada[], estado: 'todos' | EstadoFila | 'con_aviso', buscar: string, texto: (fila: number) => string,
): FilaEnsayada[] {
  const q = norm(buscar)
  return filas.filter((f) => {
    if (estado === 'con_aviso' ? f.mensajes.length === 0 : estado !== 'todos' && f.accion !== estado) return false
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
    t.iguales ? `${num(t.iguales)} ya estaban igual.` : '',
    t.esperan ? `${num(t.esperan)} ${t.esperan === 1 ? 'espera' : 'esperan'} a que su empresa esté en Sumied.` : '',
    t.dudas ? `${num(t.dudas)} con dudas.` : '',
    t.apartadas ? `${num(t.apartadas)} ${t.apartadas === 1 ? 'apartada' : 'apartadas'}.` : '',
  ]
  return partes.filter(Boolean).join(' ')
}
