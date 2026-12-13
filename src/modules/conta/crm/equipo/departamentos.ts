// src/modules/conta/crm/equipo/departamentos.ts
//
// CRM16 · Los departamentos propios del despacho (20261213T0905): lo que no necesita base ni navegador
// (tests/unit/modules/conta/crm/departamentos.test.ts). El árbol propio manda; los de Bitrix24 se ven al lado, de solo
// lectura, y cada uno puede corresponder a uno propio (así su gente sale en el propio sin tocar Bitrix24).
import type { FilaEquipo } from '@/modules/conta/crm/equipo/modelo'

/** Una fila de conta_crm_departamentos. */
export interface Departamento {
  id: string; nombre: string; padre_id: string | null; orden: number; responsable_clave: string | null; bitrix_ids: string[]
}

/** Una fila de conta_crm_persona_departamentos: el departamento que le toca a cada persona. */
export interface AsignacionDepartamento { clave: string; departamento_id: string; por_bitrix: boolean }

/** Un departamento de la copia de Bitrix24 (conta_crm_bitrix_departamento), de solo lectura. */
export interface DepartamentoBitrix { bitrix_id: string; nombre: string; padre: string | null; orden: number }

/** Un nodo del árbol ya aplanado para pintar: con su nivel y el camino de nombres hasta él. */
export interface NodoDepartamento extends Departamento { padre: string | null; nivel: number; camino: string[]; hijos: number }

/** La plantilla de una asesoría (la misma lista que conta_crm_departamentos_empezar 'sector'). */
export const PLANTILLA_ASESORIA = ['Dirección', 'Comercial', 'Altas y trámites', 'Fiscal', 'Contabilidad', 'Laboral', 'Facturación y cobros', 'Renta'] as const

const porOrden = <T extends { orden: number; nombre: string }>(a: T, b: T) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es')

/**
 * El árbol aplanado en el orden de pintar (cada uno seguido de los suyos). Un departamento cuyo padre no está (o un
 * ciclo que la base no deja hacer, por si acaso) sale arriba del todo: nunca se esconde (regla 7).
 */
export function aplanar<T extends { id: string; padre: string | null; orden: number; nombre: string }>(lista: readonly T[]): (T & { nivel: number; camino: string[]; hijos: number })[] {
  const ids = new Set(lista.map((d) => d.id))
  const hijosDe = new Map<string | null, T[]>()
  for (const d of lista) {
    const padre = d.padre && ids.has(d.padre) && d.padre !== d.id ? d.padre : null
    hijosDe.set(padre, [...(hijosDe.get(padre) ?? []), d])
  }
  const fuera: (T & { nivel: number; camino: string[]; hijos: number })[] = []
  const visto = new Set<string>()
  const bajar = (padre: string | null, nivel: number, camino: string[]) => {
    for (const d of [...(hijosDe.get(padre) ?? [])].sort(porOrden)) {
      if (visto.has(d.id)) continue
      visto.add(d.id)
      fuera.push({ ...d, nivel, camino: [...camino, d.nombre], hijos: (hijosDe.get(d.id) ?? []).length })
      bajar(d.id, nivel + 1, [...camino, d.nombre])
    }
  }
  bajar(null, 0, [])
  // Lo que quede (un ciclo): arriba del todo.
  for (const d of lista) if (!visto.has(d.id)) { visto.add(d.id); fuera.push({ ...d, nivel: 0, camino: [d.nombre], hijos: 0 }) }
  return fuera
}

export function arbol(deps: readonly Departamento[]): NodoDepartamento[] {
  return aplanar(deps.map((d) => ({ ...d, padre: d.padre_id })))
}

export function arbolBitrix(deps: readonly DepartamentoBitrix[]): (DepartamentoBitrix & { id: string; nivel: number; camino: string[]; hijos: number })[] {
  return aplanar(deps.map((d) => ({ ...d, id: d.bitrix_id })))
}

/** Él y todos los que cuelgan de él (a ninguno de ellos se puede mover). */
export function conLosSuyos(deps: readonly Departamento[], id: string): Set<string> {
  const fuera = new Set([id])
  let crece = true
  while (crece) {
    crece = false
    for (const d of deps) if (d.padre_id && fuera.has(d.padre_id) && !fuera.has(d.id)) { fuera.add(d.id); crece = true }
  }
  return fuera
}

/** «Contabilidad › Equipo de mañana»: el nombre con su camino, para los desplegables. */
export function nombreConCamino(n: Pick<NodoDepartamento, 'camino'>): string {
  return n.camino.join(' › ')
}

/**
 * El equipo con los departamentos propios: si el despacho tiene alguno, cada persona sale en el suyo (el propio o el
 * que corresponde a su departamento de Bitrix24), y «dirige» quien es responsable. Sin departamentos propios, todo
 * sigue como viene de Bitrix24.
 */
export function conDepartamentosPropios<F extends FilaEquipo>(filas: readonly F[], deps: readonly Departamento[], asignados: readonly AsignacionDepartamento[]): F[] {
  if (!deps.length) return filas.map((f) => ({ ...f, departamento_bitrix: f.departamento, departamento_bitrix_id: f.departamento_id, departamentos_propios: false }))
  const porId = new Map(arbol(deps).map((n) => [n.id, n]))
  const de = new Map(asignados.map((a) => [a.clave, a]))
  const responsables = new Set(deps.map((d) => d.responsable_clave).filter((c): c is string => !!c))
  return filas.map((f) => {
    const a = de.get(f.clave)
    const n = a ? porId.get(a.departamento_id) : undefined
    return {
      ...f,
      departamento_id: n?.id ?? null,
      departamento: n ? nombreConCamino(n) : null,
      departamento_bitrix: f.departamento,
      departamento_bitrix_id: f.departamento_id,
      departamento_por_bitrix: a?.por_bitrix ?? false,
      departamentos_propios: true,
      es_jefe: responsables.has(f.clave),
    }
  })
}

/** Cuánta gente le toca a cada departamento (contando a todas: también las desactivadas; no se esconden). */
export function gentePorDepartamento(asignados: readonly AsignacionDepartamento[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const a of asignados) m.set(a.departamento_id, (m.get(a.departamento_id) ?? 0) + 1)
  return m
}

/** El orden de los bloques de la pantalla «Personas», el del árbol. */
export function ordenDeBloques(deps: readonly Departamento[]): string[] {
  return arbol(deps).map((n) => n.id)
}

/** A qué departamento propio corresponde cada uno de Bitrix24. */
export function correspondencias(deps: readonly Departamento[]): Map<string, string> {
  const m = new Map<string, string>()
  for (const d of deps) for (const b of d.bitrix_ids) m.set(b, d.id)
  return m
}
