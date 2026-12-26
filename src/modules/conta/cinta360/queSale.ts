// src/modules/conta/cinta360/queSale.ts
//
// 22/12 · Lo que el menú de antes enseña en la empresa abierta: la cuenta la hace el mapa único de pantallas (mapa/), con sus
// condiciones; aquí no se repite ninguna. El menú nuevo (menu/modeloMenu.ts) enseña lo mismo. Sin React.

import { cumple, type Contexto } from '@/modules/conta/mapa/condiciones'
import { indiceAjustes } from '@/modules/conta/mapa/vistas'
import { cintaVisible, menuPersonaVisible, modulosVisibles } from '@/modules/conta/nucleo/mapa'

/** Las direcciones que el menú de antes enseña en esta empresa: módulos, menú de la persona y Ajustes. */
export function rutasDelMenuDeAntes(ctx: Contexto): ReadonlySet<string> {
  const rutas = new Set<string>()
  for (const m of modulosVisibles(ctx)) for (const p of cintaVisible(m, ctx, { produccion: true })) for (const g of p.grupos) for (const x of g.botones) if (x.ruta) rutas.add(x.ruta)
  for (const e of menuPersonaVisible(ctx)) rutas.add(e.ruta)
  for (const g of indiceAjustes(ctx.solo, ctx.demo, cumple('tpv', ctx))) for (const e of g.entradas) rutas.add(e.ruta)
  return rutas
}
