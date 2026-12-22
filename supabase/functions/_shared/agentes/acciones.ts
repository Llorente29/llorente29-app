// supabase/functions/_shared/agentes/acciones.ts
//
// IAN6 · LO QUE UN AGENTE DEJA PREPARADO: una tarea o una nota. El agente no la ejecuta: aquí se comprueba lo que propone y se guarda junto a
// su respuesta. La confirma la persona en la pantalla (conta_crm_agente_accion_hacer). Puro: lo usan conta-agentes y crm/agentes.
import { esFecha, PedidoMal } from './listas.ts'

export type EstadoAccion = 'pendiente' | 'hecha' | 'descartada'
interface Comun { estado: EstadoAccion; cliente_id: string | null; cliente: string | null; ref?: string | null }
export interface AccionTarea extends Comun { tipo: 'tarea'; titulo: string; detalle: string; responsable_id: string; responsable: string; vence: string | null }
export interface AccionNota extends Comun { tipo: 'nota'; texto: string }
export type Accion = AccionTarea | AccionNota
export interface PersonaDelEquipo { user_id: string; nombre: string }

/** Con más, la persona confirmaría sin leer. */
export const TOPE_ACCIONES = 20

const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const texto = (x: unknown) => (typeof x === 'string' ? x.trim() : '')

/** La persona a la que se le encarga. Sin nombre, quien pregunta. Con dudas no se elige: se le dice al agente para que pregunte. */
export function quienEs(nombre: unknown, equipo: readonly PersonaDelEquipo[], yo: string): PersonaDelEquipo {
  const n = llano(texto(nombre))
  if (!n || n === 'yo') return equipo.find((p) => p.user_id === yo) ?? { user_id: yo, nombre: 'Tú' }
  const exactas = equipo.filter((p) => llano(p.nombre) === n)
  const van = exactas.length ? exactas : equipo.filter((p) => n.split(' ').every((x) => llano(p.nombre).split(' ').some((y) => y.startsWith(x))))
  if (van.length === 1) return van[0]
  throw new PedidoMal(van.length ? `Hay varias personas que encajan con «${texto(nombre)}»: ${van.map((p) => p.nombre).join(', ')}. Pregunta cuál.`
    : `Nadie del equipo con acceso a Sumied se llama «${texto(nombre)}». Hay: ${equipo.map((p) => p.nombre).join(', ')}.`)
}

type Cliente = { id: string; nombre: string } | null

export function tareaDe(args: Record<string, unknown>, cliente: Cliente, equipo: readonly PersonaDelEquipo[], yo: string): AccionTarea {
  const titulo = texto(args.titulo), vence = texto(args.vence)
  if (!titulo || titulo.length > 200) throw new PedidoMal('El título de la tarea lleva entre 1 y 200 letras.')
  if (vence && !esFecha(vence)) throw new PedidoMal(`«${vence}» no es una fecha AAAA-MM-DD.`)
  const p = quienEs(args.responsable, equipo, yo)
  return { tipo: 'tarea', estado: 'pendiente', cliente_id: cliente?.id ?? null, cliente: cliente?.nombre ?? null, titulo, detalle: texto(args.detalle).slice(0, 4000), responsable_id: p.user_id, responsable: p.nombre, vence: vence || null }
}

export function notaDe(args: Record<string, unknown>, cliente: Cliente): AccionNota {
  const t = texto(args.texto)
  if (!cliente) throw new PedidoMal('Una nota va en la ficha de un cliente. Búscalo antes con buscar_cliente.')
  if (!t || t.length > 4000) throw new PedidoMal('La nota lleva entre 1 y 4.000 letras.')
  return { tipo: 'nota', estado: 'pendiente', cliente_id: cliente.id, cliente: cliente.nombre, texto: t }
}
