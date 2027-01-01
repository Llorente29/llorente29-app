// src/modules/conta/crm/hoy/modelo.ts
//
// CRM12 · Las filas de «Hoy»: lo que se lee de una tarea, de un mensaje que espera y de una ficha sin siguiente paso. Qué entra en la tabla y
// cuánto suma lo decide pendiente.ts. Núcleo puro: se prueba sin base ni navegador (tests/unit/modules/conta/crm/hoy.test.ts).
import { espera, quienLleva } from '@/modules/conta/crm/bandejaModelo'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import { NOMBRE_CANAL } from '@/modules/conta/crm/web/canales'
import { diaMadrid, instanteMadrid, quienTarea, type TareaFila } from '@/modules/conta/crm/tareas/modelo'

export type Quien = 'yo' | 'todos'
export type Clase = 'tarea' | 'mensaje' | 'parado'

/** Una ficha parada, tal como la devuelve conta_crm_hoy_fichas (20261213T0645). */
export interface FichaParada {
  id: string; titulo: string; importe: number | null; responsable_id: string | null; responsable_bitrix: string | null
  externo_crm: string | null; externo_url: string | null; paso: string | null; parada_desde: string
  objeto: string | null; embudo: string | null
}
export interface FichasHoy { abiertas: number; importe: number; parados: number; filas: FichaParada[] }

/** Una fila de la cola. `meta` es lo que se lee a la derecha («Vencida», «Espera 2 h», «9 días parada»). */
export interface FilaHoy {
  clave: string
  clase: Clase
  id: string
  titulo: string
  /** La línea de debajo: la ficha, el paso, el canal… */
  detalle: string | null
  importe: number | null
  meta: string
  urgente: boolean
  /** Quién la lleva: usuario de Sumied o, en lo copiado de Bitrix24, su usuario de allí. */
  responsableId: string | null
  responsableBitrix: string | null
  /** Para la cara de la izquierda: el nombre de la ficha o del contacto. */
  nombre: string
  tarea?: TareaFila
  conversacion?: FilaBandeja
  ficha?: FichaParada
}

const DIA = 86_400_000

/** «Mañana» en Madrid (lo que usa la cifra de debajo de «Hechas hoy»). */
export function diaSiguiente(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`)
  return new Date(d.getTime() + DIA).toISOString().slice(0, 10)
}

/** «1 día», «9 días». */
export function dias(n: number): string { return `${n} ${n === 1 ? 'día' : 'días'}` }

/** Días enteros desde un instante. */
export function diasDesde(iso: string, ahora: Date = new Date()): number {
  return Math.max(0, Math.floor((ahora.getTime() - Date.parse(iso)) / DIA))
}

/** HOY3 · De quién es una tarea. Vive con las tareas, para que «Tareas» y «Hoy» la cuenten igual. */
export { quienTarea }

const nombreConversacion = (c: FilaBandeja) => c.ficha_titulo ?? c.nombre ?? c.cliente_nombre ?? c.contacto

/** Quita «Prospecto - » y parecidos que pone Bitrix24 delante del nombre. */
export function nombreLimpio(titulo: string): string {
  return titulo.replace(/^\s*(prospecto|negociaci[oó]n|lead|deal)\s*[-–:·]\s*/i, '').trim() || titulo
}

export function filaDeTarea(t: TareaFila, ahora: Date = new Date()): FilaHoy {
  const d = t.vence_at ? diasDesde(t.vence_at, ahora) : 0, vencida = !!t.vence_at && diaMadrid(new Date(t.vence_at)) < diaMadrid(ahora)
  return {
    clave: `t:${t.id}`, clase: 'tarea', id: t.id, titulo: t.titulo, detalle: t.registro_titulo, importe: null,
    meta: vencida ? (d >= 1 ? `Vencida hace ${dias(d)}` : 'Vencida') : 'Hoy', urgente: vencida,
    responsableId: quienTarea(t), responsableBitrix: null, nombre: t.registro_titulo ?? t.titulo, tarea: t,
  }
}
export function filaDeMensaje(c: FilaBandeja, ahora: Date = new Date()): FilaHoy {
  const e = espera(c, ahora)
  return {
    clave: `c:${c.id}`, clase: 'mensaje', id: c.id, titulo: `Contestar a ${nombreLimpio(nombreConversacion(c))}`,
    detalle: [NOMBRE_CANAL[c.canal], c.ficha_paso].filter(Boolean).join(' · '),
    importe: c.ficha_importe, meta: e ? `Espera ${e.texto}` : 'Espera respuesta', urgente: !!e?.urgente,
    responsableId: quienLleva(c), responsableBitrix: null, nombre: nombreConversacion(c), conversacion: c,
  }
}
export function filaDeFicha(f: FichaParada, ahora: Date = new Date()): FilaHoy {
  const d = diasDesde(f.parada_desde, ahora), nombre = nombreLimpio(f.titulo)
  return {
    clave: `f:${f.id}`, clase: 'parado', id: f.id, titulo: `Poner siguiente paso a ${nombre}`,
    detalle: [f.embudo, f.paso].filter(Boolean).join(' · ') || f.objeto, importe: f.importe,
    meta: `${dias(d)} parada`, urgente: d > 7, responsableId: f.responsable_id, responsableBitrix: f.responsable_bitrix, nombre, ficha: f,
  }
}

/** Euros a la española: «1.465,85 €». */
export function euros(n: number | null | undefined): string {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: n != null && Number.isInteger(n) ? 0 : 2, useGrouping: 'always' }).format(n ?? 0)
}

/** «Mañana a las 9:00» en Madrid, para la tarea del siguiente paso (como en la maqueta: «se crea para mañana»). */
export function mananaALasNueve(ahora: Date = new Date()): string {
  return instanteMadrid(diaSiguiente(diaMadrid(ahora)), '09:00')
}
