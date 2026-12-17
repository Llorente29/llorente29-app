// src/modules/conta/crm/leidoModelo.ts
//
// CRM P1 · Leído y no leído de la bandeja, por persona, como en Gmail (tests/unit/modules/conta/crm/leidoModelo.test.ts).
// Sin pintar nada: qué conversación está sin leer para quien mira, cuántas hay sin leer en cada vista y cómo queda lo
// leído al marcar (para cambiar la pantalla al momento, antes de que vuelva la base).
//
// Una conversación está sin leer si la persona la marcó así a mano, o si su última ENTRADA es posterior a lo último
// que leyó. Lo que entró antes de que la persona abriera la bandeja por primera vez («desde») cuenta como leído.
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import { enVista, VISTAS, type FiltroCanal, type Vista } from '@/modules/conta/crm/bandejaModelo'

export interface LeidoFila { id: string; hasta: string | null; sin_leer: boolean }
/** Lo que devuelve conta_crm_canal_leidos: desde cuándo cuenta y lo marcado, conversación a conversación. */
export interface Leidos { desde: string | null; filas: LeidoFila[] }

export interface IndiceLeido { desde: number; por: Map<string, LeidoFila> }

export function indiceLeido(l: Leidos | null | undefined): IndiceLeido | null {
  if (!l) return null
  const desde = l.desde ? Date.parse(l.desde) : Number.NEGATIVE_INFINITY
  return { desde, por: new Map((l.filas ?? []).map((f) => [f.id, f])) }
}

/** ¿Sin leer para quien mira? Sin lo leído cargado, nada sale en negrita (mejor que un destello de todo en negrita). */
export function noLeida(c: Pick<FilaBandeja, 'id' | 'ultima_entrada_at'>, ix: IndiceLeido | null): boolean {
  if (!ix) return false
  const f = ix.por.get(c.id)
  if (f?.sin_leer) return true
  if (!c.ultima_entrada_at) return false
  const hasta = f?.hasta ? Math.max(Date.parse(f.hasta), ix.desde) : ix.desde
  return Date.parse(c.ultima_entrada_at) > hasta
}

/** Cuántas sin leer hay en cada vista (con el filtro de canal), como la cifra de «Recibidos» de Gmail. */
export function sinLeerPorVista(lista: FilaBandeja[], yo: string | null, canal: FiltroCanal, ix: IndiceLeido | null): Record<Vista, number> {
  const r = Object.fromEntries(VISTAS.map((v) => [v.clave, 0])) as Record<Vista, number>
  if (!ix) return r
  for (const c of lista) {
    if ((canal !== 'todo' && c.canal !== canal) || !noLeida(c, ix)) continue
    for (const v of VISTAS) if (enVista(c, v.clave, yo)) r[v.clave]++
  }
  return r
}

/**
 * Lo leído tal como queda al marcar, para la pantalla (la base hace lo mismo en conta_crm_canal_marcar_leido): leída
 * guarda hasta su última entrada y quita la marca; no leída pone la marca y no olvida hasta dónde se leyó.
 */
export function aplicarMarca(l: Leidos, conversaciones: Pick<FilaBandeja, 'id' | 'ultima_entrada_at'>[], leida: boolean): Leidos {
  const por = new Map(l.filas.map((f) => [f.id, f]))
  for (const c of conversaciones) {
    const antes = por.get(c.id)
    if (leida) {
      const nueva = c.ultima_entrada_at
      const hasta = antes?.hasta && (!nueva || Date.parse(antes.hasta) > Date.parse(nueva)) ? antes.hasta : nueva ?? antes?.hasta ?? null
      por.set(c.id, { id: c.id, hasta, sin_leer: false })
    } else {
      por.set(c.id, { id: c.id, hasta: antes?.hasta ?? null, sin_leer: true })
    }
  }
  return { desde: l.desde, filas: [...por.values()] }
}

/** El aviso al marcar (regla 8: dice qué ha hecho, no «Hecho»). */
export function avisoMarca(n: number, leida: boolean, nombre?: string | null): string {
  const que = leida ? 'leída' : 'no leída'
  if (n === 1 && nombre) return `Marcada como ${que}: ${nombre}.`
  return n === 1 ? `Marcada como ${que} 1 conversación.` : `Marcadas como ${leida ? 'leídas' : 'no leídas'} ${n} conversaciones.`
}
