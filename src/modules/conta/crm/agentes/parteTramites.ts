// src/modules/conta/crm/agentes/parteTramites.ts
//
// GIL1 · El parte de trámites y tareas de Gil, sin navegador ni base: de lo que lee conta_crm_agente_tramites_base salen los lotes para aprobar
// y lo que necesita a una persona. No usa IA. Nadie se esconde (regla 7). Núcleo puro.
import type { Falta } from '@/modules/conta/crm/documentosPedidos/modelo'
import { ddmm } from '@/modules/conta/facturacion/recibos/modelo'

interface TareaSuelta { id: string; titulo: string; vence: string | null; party_id: string | null; cliente: string | null; para: string | null; para_nombre: string | null }
export interface Papeles { id: string; party_id: string; cliente: string; pedido_el: string; para: string; requeridos: string[]; /** RECL1 · Lo que falta ahora mismo, también lo que no está en la lista del despacho. */ faltan?: Falta[] }
export interface Parado { id: string; titulo: string; paso: string; dias: number; limite: number; party_id: string | null; cliente: string | null; para: string | null; para_nombre: string | null }
export interface BaseTramites {
  sin_repartir: TareaSuelta[]; ausentes: (TareaSuelta & { de: string; hasta: string })[]; papeles: Papeles[]; parados: Parado[]
  vencidas: { persona: string | null; cuantas: number; desde: string }[]; subiendo: string[]
}
export interface Reparto { id: string; titulo: string; party_id: string | null; cliente: string | null; para: string; paraNombre: string; porque: string }
export interface ParteTramites { repartir: Reparto[]; sinSuplente: BaseTramites['ausentes']; papeles: Papeles[]; apartados: Papeles[]; parados: Parado[]; vencidas: BaseTramites['vencidas'] }

export function parteTramites(b: BaseTramites): ParteTramites {
  const subiendo = new Set(b.subiendo)
  const vence = (t: TareaSuelta) => (t.vence ? ` · vence el ${ddmm(t.vence)}` : '')
  return {
    repartir: [
      ...b.ausentes.flatMap((t): Reparto[] => (t.para ? [{ id: t.id, titulo: t.titulo, party_id: t.party_id, cliente: t.cliente, para: t.para, paraNombre: t.para_nombre ?? 'su suplente', porque: `${t.de} está fuera hasta el ${ddmm(t.hasta)}${vence(t)}` }] : [])),
      ...b.sin_repartir.flatMap((t): Reparto[] => (t.para ? [{ id: t.id, titulo: t.titulo, party_id: t.party_id, cliente: t.cliente, para: t.para, paraNombre: t.para_nombre ?? 'quien lleva al cliente', porque: `No la tiene nadie${vence(t)}` }] : [])),
    ],
    sinSuplente: b.ausentes.filter((t) => !t.para),
    papeles: b.papeles.filter((x) => !subiendo.has(x.party_id)), apartados: b.papeles.filter((x) => subiendo.has(x.party_id)),
    parados: b.parados, vencidas: b.vencidas,
  }
}

/** La tarea para mover un trámite parado: el título empieza por «Trámites · », que es como mañana se sabe que ya la tiene. */
export const tareaDeParado = (x: Parado) => ({ titulo: `Trámites · Mover «${x.titulo}»`.slice(0, 200), detalle: `Lleva ${x.dias} días en «${x.paso}», que admite ${x.limite}.` })
