// src/modules/conta/cinta360/queSale.ts
//
// 22/12 · Qué sale en la cinta para la empresa abierta. Los botones «según» (mapaCinta.ts) salen donde salían en el menú de
// antes: la cuenta la hace el mapa único de pantallas (mapa/), con sus condiciones; aquí no se repite ninguna. Sin React.

import { cumple, type Contexto } from '@/modules/conta/mapa/condiciones'
import { indiceAjustes } from '@/modules/conta/mapa/vistas'
import { cintaVisible, menuPersonaVisible, modulosVisibles } from '@/modules/conta/nucleo/mapa'
import type { BotonCinta, GrupoCinta, ModuloCinta } from './mapaCinta'

/** Las direcciones que el menú de antes enseña en esta empresa: módulos, menú de la persona y Ajustes. */
export function rutasDelMenuDeAntes(ctx: Contexto): ReadonlySet<string> {
  const rutas = new Set<string>()
  for (const m of modulosVisibles(ctx)) for (const p of cintaVisible(m, ctx, { produccion: true })) for (const g of p.grupos) for (const x of g.botones) if (x.ruta) rutas.add(x.ruta)
  for (const e of menuPersonaVisible(ctx)) rutas.add(e.ruta)
  for (const g of indiceAjustes(ctx.solo, ctx.demo, cumple('tpv', ctx))) for (const e of g.entradas) rutas.add(e.ruta)
  return rutas
}

/** Los grupos de un módulo que salen en esta empresa, con sus botones y su «Más»; un grupo sin nada, fuera. */
export function gruposQueSalen(modulo: ModuloCinta, ctx: Contexto): GrupoCinta[] {
  const rutas = rutasDelMenuDeAntes(ctx)
  const sale = (x: BotonCinta) => !x.segun || (x.ruta !== null && rutas.has(x.ruta))
  return modulo.grupos
    .filter((g) => cumple(g.solo, ctx))
    .map((g) => ({ ...g, botones: g.botones.filter(sale), mas: (g.mas ?? []).filter(sale) }))
    .filter((g) => g.botones.length + g.mas.length > 0)
}
