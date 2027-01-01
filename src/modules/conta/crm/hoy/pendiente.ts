// src/modules/conta/crm/hoy/pendiente.ts
//
// HOY4 · La tabla de «Hoy»: notificaciones que acaban hoy, mensajes que esperan respuesta y tareas para hoy, una fila por cosa. El número es la
// suma de las tres (regla 9) y cada una usa la vara de su pantalla: tramoDe y sinPartes (Tareas), repartir().espera (Mensajes) y dia (Notificaciones).
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import { espera, quienLleva } from '@/modules/conta/crm/bandejaModelo'
import { repartir, type Grupos } from '@/modules/conta/crm/mensajesGrupo'
import { diaMadrid, estaAbierta, fechaDeFila, quienTarea, sinPartes, tramoDe, type TareaFila } from '@/modules/conta/crm/tareas/modelo'
import { dia as diaNotificacion, type Notificacion } from '@/modules/conta/notificaciones/modelo'
import { filaDeMensaje, filaDeTarea, nombreLimpio, type FilaHoy } from '@/modules/conta/crm/hoy/modelo'

export type ClasePendiente = 'notificacion' | 'mensaje' | 'tarea'
export interface Pendiente {
  clave: string; clase: ClasePendiente; id: string; grupo: string; titulo: string; cliente: string | null
  via: string; plazo: string; tarde: boolean; estado: string; tono: string; usuario: string | null
  tarea?: TareaFila; conversacion?: FilaBandeja; fila?: FilaHoy
}
/** `grupos`: qué mensajes no esperan respuesta. Sin leer, esperan todos. */
export interface LoPendiente { tareas: readonly TareaFila[]; mensajes: readonly FilaBandeja[]; grupos: Grupos | null | undefined; notificaciones: readonly Notificacion[] }

export const CLASES: { clave: ClasePendiente; nombre: string; corto: string }[] = [
  { clave: 'notificacion', nombre: 'Notificaciones', corto: 'Notif.' }, { clave: 'mensaje', nombre: 'Mensajes', corto: 'Mensajes' }, { clave: 'tarea', nombre: 'Tareas', corto: 'Tareas' },
]
export const GRUPOS: Record<string, string> = {
  acaban: 'Notificaciones que acaban hoy', mensajes: 'Mensajes que esperan respuesta', hoy: 'Tareas que vencen hoy', tarde: 'Tareas con retraso',
}
const ESTADO_TAREA: Record<string, string> = { pendiente: 'Pendiente', en_curso: 'En curso', esperando: 'Esperando', revision: 'En revisión' }
const CANAL: Record<string, string> = { correo: 'Correo', whatsapp: 'WhatsApp', web: 'Web' }

export function pendientes(x: LoPendiente, ahora: Date = new Date()): Pendiente[] {
  const hoy = diaMadrid(ahora)
  const notificaciones = x.notificaciones.filter((n) => n.estado !== 'caducada' && diaNotificacion(n) === hoy).map((n): Pendiente => ({
    clave: `n:${n.id}`, clase: 'notificacion', id: n.id, grupo: 'acaban', titulo: n.asunto, cliente: n.cliente ?? n.notificado, via: n.organismo,
    plazo: 'Hoy', tarde: true, estado: n.estado === 'abierta' ? 'Por contestar' : 'Sin abrir', tono: 'falta', usuario: n.responsable_id,
  }))
  const mensajes = repartir(x.mensajes, x.grupos, ahora).espera.map((c): Pendiente => {
    const f = filaDeMensaje(c, ahora), e = espera(c, ahora)
    return {
      clave: f.clave, clase: 'mensaje', id: c.id, grupo: 'mensajes', titulo: (c.ultimo_asunto || c.ultimo_texto || 'Sin texto').replace(/\s+/g, ' ').trim(),
      cliente: nombreLimpio(c.ficha_titulo ?? c.cliente_nombre ?? c.nombre ?? c.contacto), via: CANAL[c.canal] ?? c.canal, plazo: e ? `Hace ${e.texto}` : '', tarde: f.urgente,
      estado: 'Sin contestar', tono: 'accion', usuario: quienLleva(c), conversacion: c, fila: f,
    }
  })
  const tareas = sinPartes(x.tareas.filter((t) => estaAbierta(t.estado))).filter((t) => tramoDe(t, ahora) === 'hoy')
    .sort((a, b) => (b.vence_at ?? '').localeCompare(a.vence_at ?? '') || b.prioridad - a.prioridad).map((t): Pendiente => {
      const esHoy = diaMadrid(new Date(t.vence_at!)) === hoy
      return {
        clave: `t:${t.id}`, clase: 'tarea', id: t.id, grupo: esHoy ? 'hoy' : 'tarde', titulo: t.titulo, cliente: t.registro_titulo, via: 'Tarea',
        plazo: fechaDeFila(t.vence_at, ahora), tarde: !esHoy, estado: ESTADO_TAREA[t.estado] ?? t.estado, tono: t.estado, usuario: quienTarea(t), tarea: t, fila: filaDeTarea(t, ahora),
      }
    })
  return [...notificaciones, ...mensajes, ...tareas]
}

export interface CargaPersona { usuario: string | null; notificacion: number; mensaje: number; tarea: number; total: number }
/** Una fila por persona con algo para hoy: «Sin responsable» primero y, después, quien más tiene. */
export function carga(filas: readonly Pendiente[]): CargaPersona[] {
  const m = new Map<string | null, CargaPersona>()
  for (const f of filas) {
    const c = m.get(f.usuario) ?? { usuario: f.usuario, notificacion: 0, mensaje: 0, tarea: 0, total: 0 }
    c[f.clase]++; c.total++; m.set(f.usuario, c)
  }
  return [...m.values()].sort((a, b) => Number(!!a.usuario) - Number(!!b.usuario) || b.total - a.total)
}
