// src/modules/conta/crm/agentes/trabajos.ts
//
// CFG1 · Los trabajos de «Para hoy», uno por lote, y cómo los quiere el despacho: que pregunte antes (como nacen), que los haga solo o que no
// los haga. Solo van solos los que se quedan dentro del despacho; los demás dicen por qué preguntan siempre. La lista de los que pueden ir
// solos la guarda también la base (1900), que es quien manda. Núcleo puro.
import type { IdAgente } from '../../../../../supabase/functions/_shared/agentes/agentes.ts'

export type Modo = 'pregunta' | 'solo' | 'no'
export interface Trabajo { id: string; agente: IdAgente; nombre: string; /** Por qué pregunta siempre. Sin esto, puede ir solo. */ siempre?: string }

const ESCRIBE = 'Escribe a clientes'
export const TRABAJOS = [
  { id: 'cobros.ingresos', agente: 'cobros', nombre: 'Apuntar los ingresos del banco que pagan una deuda', siempre: 'Apunta dinero' },
  { id: 'cobros.avisos', agente: 'cobros', nombre: 'Enviar los avisos de cobro que tocan', siempre: ESCRIBE },
  { id: 'cobros.personas', agente: 'cobros', nombre: 'Crear una tarea por cada deuda que necesita a una persona' },
  { id: 'clientes.responsables', agente: 'clientes', nombre: 'Aceptar quién lleva a cada cliente, según su ficha' },
  { id: 'clientes.datos', agente: 'clientes', nombre: 'Pedir por correo los datos que faltan', siempre: ESCRIBE },
  { id: 'clientes.llamar', agente: 'clientes', nombre: 'Crear una tarea para pedir por teléfono los datos que faltan' },
  { id: 'clientes.callados', agente: 'clientes', nombre: 'Crear una tarea para hablar con quien lleva 90 días sin contacto' },
  { id: 'tramites.repartir', agente: 'tramites', nombre: 'Repartir las tareas sin responsable o de quien está fuera' },
  { id: 'tramites.documentos', agente: 'tramites', nombre: 'Volver a pedir los documentos que no han llegado', siempre: ESCRIBE },
  { id: 'tramites.parados', agente: 'tramites', nombre: 'Crear una tarea por cada trámite parado' },
  { id: 'fiscal.tarde', agente: 'fiscal', nombre: 'Crear las tareas de los modelos atrasados' },
  { id: 'fiscal.notificaciones', agente: 'fiscal', nombre: 'Crear las tareas de las notificaciones con el plazo encima' },
  { id: 'fiscal.vencen', agente: 'fiscal', nombre: 'Crear las tareas de los modelos que vencen en 30 días' },
  { id: 'fiscal.marcar', agente: 'fiscal', nombre: 'Marcar como presentados los modelos con su tarea hecha', siempre: 'Hay que comprobar que se presentaron' },
] as const satisfies readonly Trabajo[]
export type IdTrabajo = (typeof TRABAJOS)[number]['id']
export type Modos = Partial<Record<string, Modo>>

export const trabajosDe = (agente: IdAgente): readonly Trabajo[] => TRABAJOS.filter((t) => t.agente === agente)
/** El modo de un trabajo. Sin apuntar, pregunta; y lo que no puede ir solo no va solo aunque lo diga la fila. */
export function modoDe(modos: Modos, id: IdTrabajo): Modo {
  const m = modos[id] ?? 'pregunta', t: Trabajo | undefined = TRABAJOS.find((x) => x.id === id)
  return m === 'solo' && t?.siempre ? 'pregunta' : m
}
export const NOMBRE_MODO: Record<Modo, string> = { pregunta: 'Pregunta antes', solo: 'Lo hace solo', no: 'No lo hace' }

/** De quién es la tarea recién creada. Lo que un agente hace solo y no lleva nadie se queda sin responsable, no a nombre de quien abrió la pantalla. */
export const tareaPara = (para: string | null | undefined, nombre: string | null | undefined, yo: string | null): string =>
  para ? `Tarea creada para ${nombre ?? 'quien lleva al cliente'}.` : yo ? 'Tarea creada para ti.' : 'Tarea creada sin responsable: no lo lleva nadie.'
