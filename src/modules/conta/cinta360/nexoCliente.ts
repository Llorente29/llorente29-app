// src/modules/conta/cinta360/nexoCliente.ts
//
// Sumied (26/12) · Lo que Nexo sabe de la empresa elegida, para su Inicio (Julio: «en los dashboard hay que apoyarse en
// Nexo»). Puro, para la prueba. Cuenta con la vara de su ficha y de la bandeja de Nexo (regla 31): qué es una tarea abierta
// y un embudo abierto lo dice clientes/ficha/modelo; qué es «sin contestar», crm/bandejaModelo.

import { enVista, espera } from '@/modules/conta/crm/bandejaModelo'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import { cifras, embudosDelCliente, haceCuanto, lineaDeTiempo, type FilaTarea } from '@/modules/conta/crm/clientes/ficha/modelo'
import type { DatosFicha360 } from '@/modules/conta/crm/clientes/ficha/api'

export interface LineaNexo { id: string; texto: string; apoyo: string; urgente: boolean; ruta: string }
export interface NexoCliente { tareas: LineaNexo[]; masTareas: number; mensajes: LineaNexo[]; embudos: LineaNexo[]; ultimoContacto: string | null }

const LAS_QUE_SALEN = 5

const abierta = (t: FilaTarea): boolean => !t.hecha_at && t.estado !== 'hecha' && t.estado !== 'cancelada'
const dia = (iso: string): string => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' }).format(new Date(iso))

export function nexoCliente(d: DatosFicha360, conversaciones: readonly FilaBandeja[], fichaDelCliente: string, ahora: Date): NexoCliente {
  const embudos = embudosDelCliente(d.registros)
  const c = cifras(d.estado, d.tareas, lineaDeTiempo(d.actividad, d.registros, d.notas), embudos, d.fuentes, ahora)
  const suyas = new Set(d.registros.map((r) => r.id))
  const tareas = d.tareas.filter(abierta)
    .sort((a, b) => (a.vence_at ?? '9').localeCompare(b.vence_at ?? '9') || a.titulo.localeCompare(b.titulo, 'es'))
  return {
    tareas: tareas.slice(0, LAS_QUE_SALEN).map((t) => {
      const vencida = !!t.vence_at && new Date(t.vence_at) < ahora
      return { id: t.id, texto: t.titulo, apoyo: t.vence_at ? `${vencida ? 'Venció' : 'Vence'} el ${dia(t.vence_at)}` : 'Sin fecha', urgente: vencida, ruta: `/conta/crm/tareas?tarea=${t.id}` }
    }),
    masTareas: Math.max(0, tareas.length - LAS_QUE_SALEN),
    mensajes: conversaciones.filter((x) => !!x.registro_id && suyas.has(x.registro_id) && enVista(x, 'sin_contestar', null)).map((x) => {
      const e = espera(x, ahora)
      return { id: x.id, texto: x.nombre?.trim() || x.contacto, apoyo: e ? `Espera desde hace ${e.texto}` : 'Sin contestar', urgente: e?.urgente ?? false, ruta: `/conta/crm?conversacion=${x.id}` }
    }),
    embudos: embudos.filter((x) => x.abierto).map((x) => ({ id: x.id, texto: x.embudo, apoyo: x.paso, urgente: false, ruta: fichaDelCliente })),
    ultimoContacto: haceCuanto(c.ultimoContacto, ahora),
  }
}
