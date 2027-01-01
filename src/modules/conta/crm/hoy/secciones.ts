// src/modules/conta/crm/hoy/secciones.ts
//
// HOY2 · Lo que se decide para los paneles de Hoy, sin base ni navegador: lo que viene, las áreas de quien lleva varias, los plazos de los
// modelos y qué bloques salen según lo que lleva cada persona.
import type { BaseFiscal } from '@/modules/conta/crm/agentes/parteFiscal'
import type { Area } from '@/modules/conta/crm/equipo/organigrama'
import type { Responsabilidad } from '@/modules/conta/crm/equipo/papeles'
import { diaMadrid, estaAbierta, type TareaFila } from '@/modules/conta/crm/tareas/modelo'
import { diaSiguiente } from '@/modules/conta/crm/hoy/modelo'

/** Mis tareas de los próximos siete días, desde mañana. */
export function loQueViene(tareas: readonly TareaFila[], ahora: Date = new Date()): TareaFila[] {
  const manana = diaSiguiente(diaMadrid(ahora)), fin = diaMadrid(new Date(ahora.getTime() + 7 * 86_400_000))
  return tareas.filter((t) => { const d = estaAbierta(t.estado) && t.vence_at ? diaMadrid(new Date(t.vence_at)) : null; return d !== null && d >= manana && d <= fin })
    .sort((a, b) => Date.parse(a.vence_at!) - Date.parse(b.vence_at!))
}

// ── Las áreas de quien lleva varias ──────────────────────────────────────────────────────────────────────────────────
/** El área de cada tarea: la suya si la tiene y, si no, la del cliente cuando esa persona lo lleva en una sola área. */
export function areasDeTareas(x: {
  tareas: readonly { id: string; area: Area | null; party_id: string | null }[]; llevo: readonly { party_id: string; area: Area }[]
}): Map<string, Area> {
  const porCliente = new Map<string, Set<Area>>()
  for (const l of x.llevo) porCliente.set(l.party_id, (porCliente.get(l.party_id) ?? new Set()).add(l.area))
  return new Map(x.tareas.flatMap((t): [string, Area][] => {
    if (t.area) return [[t.id, t.area]]
    const suyas = t.party_id ? porCliente.get(t.party_id) : null
    return suyas?.size === 1 ? [[t.id, [...suyas][0]]] : []
  }))
}

// ── Los modelos que vencen ───────────────────────────────────────────────────────────────────────────────────────────
export interface Plazo { clave: string; modelo: string; limite: string; pendientes: number; preparados: number }

/** Por modelo y fecha límite, cuántos clientes lo tienen sin presentar y cuántos de esos están preparados. `para`: solo los de esa persona. */
export function plazosPorModelo(b: BaseFiscal, para: string | null): Plazo[] {
  const subiendo = new Set(b.subiendo), r = new Map<string, Plazo>()
  for (const c of b.modelos) {
    if (subiendo.has(c.party_id) || (para !== null && c.para !== para)) continue
    for (const m of c.modelos) {
      const clave = `${m.presentacion}-${m.modelo}`
      const p = r.get(clave) ?? { clave, modelo: m.modelo, limite: m.presentacion, pendientes: 0, preparados: 0 }
      p.pendientes++
      if (m.preparada) p.preparados++
      r.set(clave, p)
    }
  }
  return [...r.values()].sort((a, b2) => a.limite.localeCompare(b2.limite) || a.modelo.localeCompare(b2.modelo))
}

// ── Qué bloques salen a la derecha ───────────────────────────────────────────────────────────────────────────────────
export type Bloque = 'plazos' | 'revisar' | 'citas' | 'parados'
const BLOQUES: Record<Responsabilidad, readonly Bloque[]> = {
  direccion: ['plazos'], contable: ['revisar', 'plazos'], fiscal: ['plazos'], laboral: [], renta: [], mercantil: [], general: [], atencion: ['citas', 'parados'], cobros: [],
}
/** Los de la principal primero, sin repetir. Las fichas sin siguiente paso salen siempre que haya alguna. */
export const bloquesDe = (lleva: readonly Responsabilidad[], hayParados: boolean): Bloque[] =>
  [...new Set<Bloque>([...lleva.flatMap((r) => BLOQUES[r]), ...(hayParados ? ['parados'] as const : [])])]
