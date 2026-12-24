// src/modules/conta/crm/equipo/carteras.ts
//
// CAR2 · La pestaña «Carteras» de Equipo: tipos, cuentas y frases, sin base ni navegador
// (tests/unit/modules/conta/crm/carteras.test.ts). Las frases de antes de confirmar dicen lo mismo que las de la base
// (20261224T0301_f69uny_car1_carteras_enlace.sql), con la misma regla para la «persona puesta a mano».

export type AreaCartera = 'contable' | 'fiscal' | 'laboral' | 'renta' | 'mercantil'
export const AREAS_CARTERA: readonly AreaCartera[] = ['contable', 'fiscal', 'laboral', 'renta', 'mercantil']
export const NOMBRE_AREA_CARTERA: Record<AreaCartera, string> = {
  contable: 'Contable', fiscal: 'Fiscal', laboral: 'Laboral', renta: 'Renta', mercantil: 'Mercantil',
}

export type RestoA = 'menos_cobro' | 'menos_clientes' | 'nadie'

export interface Cartera {
  id: string; nombre: string; area: AreaCartera; orden: number; lleva_general: boolean
  titular: { persona_id: string; nombre: string | null; user_id: string | null; con_usuario: boolean } | null
  suplente: { persona_id: string; nombre: string | null } | null
  clientes: number; no_activos: number; sociedades: number; cobro_mes: number; a_la_espera: number; excepciones: number
}

export interface Carteras {
  activos: number
  carteras: Cartera[]
  sin_cartera: { area: AreaCartera; clientes: number }[]
  ajuste: { area_general: AreaCartera; sociedades_a: string | null; resto_a: RestoA }
  puede_cambiar: boolean
}

/** Un cliente de una cartera, o sin cartera (entonces con «sugerida» y «porque»). */
export interface ClienteCartera {
  party_id: string; nombre: string | null; nif: string | null; estado: string | null; cobro_mes: number | null; sociedad: boolean
  a_la_espera?: boolean; otra_persona?: boolean; sugerida?: string | null; porque?: string | null
}

/** Lo que puso alguien a mano en un cliente (vigente, o propuesta ya aceptada), para contar las excepciones. */
export interface AMano { party_id: string; area: string; persona_id: string | null; user_id: string | null }

export const miles = (n: number): string => Math.round(n).toLocaleString('es-ES', { useGrouping: true })
export const euros = (n: number): string => `${Number(n).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true })} €`
export const cuantos = (n: number, uno: string, varios: string): string => `${miles(n)} ${n === 1 ? uno : varios}`

export function porArea(d: Carteras): { area: AreaCartera; carteras: Cartera[]; sinCartera: number }[] {
  return AREAS_CARTERA.map((area) => ({
    area,
    carteras: d.carteras.filter((c) => c.area === area),
    sinCartera: d.sin_cartera.find((s) => s.area === area)?.clientes ?? 0,
  })).filter((x) => x.carteras.length > 0)
}

/** «263 clientes activos = 39 Roble + 82 Olivo + 2 sin cartera». */
export function cuadre(activos: number, carteras: readonly Cartera[], sinCartera: number): string {
  const partes = carteras.map((c) => `${miles(c.clientes)} ${c.nombre}`)
  if (sinCartera > 0) partes.push(`${miles(sinCartera)} sin cartera`)
  return `${cuantos(activos, 'cliente activo', 'clientes activos')} = ${partes.join(' + ')}`
}

export const totalesDeArea = (cs: readonly Cartera[]) => ({
  clientes: cs.reduce((s, c) => s + c.clientes, 0),
  sociedades: cs.reduce((s, c) => s + c.sociedades, 0),
  cobro: cs.reduce((s, c) => s + Math.round(Number(c.cobro_mes) * 100), 0) / 100,
})

/** Las áreas que toca una cartera: la suya y, si es la que lleva el general del despacho y ella lo lleva, «general». */
export const areasDeCartera = (c: Pick<Cartera, 'area' | 'lleva_general'>, areaGeneral: AreaCartera): string[] =>
  c.lleva_general && c.area === areaGeneral ? [c.area, 'general'] : [c.area]

export interface Previa { clientes: number; excepciones: number; enParte: number }

/** Cuántos clientes no cambian (o solo en parte) si el titular pasa a ser esa persona. */
export function previaDeTitular(parties: readonly string[], areas: readonly string[], aMano: readonly AMano[],
  nuevo: { personaId: string; userId: string | null }, tambienExcepciones: boolean): Previa {
  let excepciones = 0, enParte = 0
  if (!tambienExcepciones) {
    const otras = new Map<string, Set<string>>()
    for (const f of aMano) {
      if (!areas.includes(f.area)) continue
      if (f.persona_id === nuevo.personaId || (nuevo.userId != null && f.user_id === nuevo.userId)) continue
      if (!otras.has(f.party_id)) otras.set(f.party_id, new Set())
      otras.get(f.party_id)!.add(f.area)
    }
    for (const p of parties) {
      const n = otras.get(p)?.size ?? 0
      if (n === 0) continue
      if (n >= areas.length) excepciones++
      else enParte++
    }
  }
  return { clientes: parties.length, excepciones, enParte }
}

/** Lo que se lee antes de confirmar el cambio de titular. */
export function fraseTitular(cartera: string, antes: string | null, despues: { nombre: string; conUsuario: boolean } | null, p: Previa): string {
  if (!despues) return `${cartera} se queda sin titular. ${cuantos(p.clientes, 'cliente sigue', 'clientes siguen')} con quien estaban.`
  if (p.clientes === 0) return `${cartera} pasa a ${despues.nombre}. Todavía no tiene clientes.`
  const pasan = p.clientes - p.excepciones
  let f = `${cuantos(pasan, 'cliente', 'clientes')} de ${cartera} ${pasan === 1 ? 'pasa' : 'pasan'}${antes ? ` de ${antes}` : ''} a ${despues.nombre}.`
  if (p.excepciones > 0) f += ` ${cuantos(p.excepciones, 'tiene otra persona puesta a mano y no cambia', 'tienen otra persona puesta a mano y no cambian')}.`
  if (p.enParte > 0) f += ` ${cuantos(p.enParte, 'tiene', 'tienen')} además un área puesta a mano que no cambia.`
  if (!despues.conUsuario && pasan > 0) f += ` Quedan a la espera: ${despues.nombre} no tiene usuario en Sumied.`
  return f
}

/** El aviso fijo mientras haya titulares sin usuario; null si todos pueden mandar. */
export function avisoSinUsuario(carteras: readonly Cartera[]): string | null {
  const n = carteras.filter((c) => c.titular && !c.titular.con_usuario).map((c) => c.nombre)
  if (n.length === 0) return null
  if (n.length === 1) return `${n[0]} está preparada: empezará a mandar cuando su titular tenga usuario en Sumied.`
  return `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]} están preparadas: empezarán a mandar cuando sus titulares tengan usuario en Sumied.`
}

const normal = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-ES')
export function buscarClientes(lista: readonly ClienteCartera[], texto: string): ClienteCartera[] {
  const q = normal(texto.trim())
  if (!q) return [...lista]
  return lista.filter((c) => [c.nombre, c.nif].some((v) => v && normal(v).includes(q)))
}

/** «Poner los 5»: los que tienen sugerida, agrupados por cartera (una llamada por cartera). */
export function porSugerida(lista: readonly ClienteCartera[]): { cartera: string; parties: string[] }[] {
  const m = new Map<string, string[]>()
  for (const c of lista) if (c.sugerida) m.set(c.sugerida, [...(m.get(c.sugerida) ?? []), c.party_id])
  return [...m].map(([cartera, parties]) => ({ cartera, parties }))
}
