// src/modules/conta/crm/equipo/papeles.ts
//
// HOY2 (Julio, 26/12) · Lo que lleva cada persona, con una cosa principal: decide qué le enseña «Hoy». Las áreas son las del Organigrama
// (conta_crm_persona_area); dirección, atención y cobros no son un área y se guardan aparte. Lo lee y lo cambia 20261226T1430.
import { useQuery } from '@tanstack/react-query'
import { rpc } from '@/modules/conta/services/bd'
import { NOMBRE_AREA, type Area, type Papel } from '@/modules/conta/crm/equipo/organigrama'

export type Responsabilidad = Area | 'direccion' | 'atencion' | 'cobros'

/** En el orden en que se enseñan. */
export const RESPONSABILIDADES: readonly Responsabilidad[] = ['direccion', 'contable', 'fiscal', 'laboral', 'renta', 'mercantil', 'general', 'atencion', 'cobros']
export const NOMBRE_RESPONSABILIDAD: Record<Responsabilidad, string> = { ...NOMBRE_AREA, direccion: 'Dirección', atencion: 'Atención al cliente', cobros: 'Cobros' }

export interface PapelesDe {
  clave: string; persona_id: string | null; user_id: string | null
  papeles: Responsabilidad[]; principal: Responsabilidad | null
  /** false: nadie lo ha puesto; sale de su departamento o de que administra. */
  puesto: boolean
}
export interface DatosPapeles {
  papeles: Responsabilidad[] | null; principal: Responsabilidad | null
  /** Solo al deshacer: el papel y la capacidad que tenía en cada área. */
  areas?: Partial<Record<Area, { papel: Papel; capacidad: number | null }>>
}

export const guardarPapeles = (cuenta: string, clave: string, datos: DatosPapeles) =>
  rpc<{ persona: string; antes: DatosPapeles }>('conta_crm_hoy_papeles_guardar', { p_cuenta: cuenta, p_clave: clave, p_datos: datos })

export const clavePapeles = (cuenta: string | null | undefined) => ['crm', cuenta, 'equipo', 'papeles']

export function usePapeles(cuenta: string | null | undefined) {
  return useQuery({
    queryKey: clavePapeles(cuenta), enabled: !!cuenta, staleTime: 50 * 60_000, retry: 1,
    queryFn: async () => (await rpc<PapelesDe[]>('conta_crm_hoy_papeles', { p_cuenta: cuenta! })) ?? [],
  })
}

/** Las suyas, la principal primero y las demás en el orden de siempre. */
export function enOrden(p: Pick<PapelesDe, 'papeles' | 'principal'> | null | undefined): Responsabilidad[] {
  if (!p) return []
  const resto = RESPONSABILIDADES.filter((r) => p.papeles.includes(r) && r !== p.principal)
  return p.principal && p.papeles.includes(p.principal) ? [p.principal, ...resto] : resto
}

/** Marcar o quitar una: la principal sigue siendo una de las que lleva. */
export function alternar(p: Pick<PapelesDe, 'papeles' | 'principal'>, r: Responsabilidad): { papeles: Responsabilidad[]; principal: Responsabilidad | null } {
  const papeles = p.papeles.includes(r) ? p.papeles.filter((x) => x !== r) : [...p.papeles, r]
  return { papeles, principal: p.principal && papeles.includes(p.principal) ? p.principal : enOrden({ papeles, principal: null })[0] ?? null }
}

/** «Laboral (principal) y Contable». */
export function frasePapeles(p: Pick<PapelesDe, 'papeles' | 'principal'> | null | undefined): string {
  const xs = enOrden(p).map((r, i, todas) => NOMBRE_RESPONSABILIDAD[r] + (i === 0 && todas.length > 1 ? ' (principal)' : ''))
  return xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`
}
