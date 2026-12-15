// src/modules/conta/crm/suspension/motivo.ts
//
// SUS2 · Cliente suspendido, PR 2 de 3. Con un cliente suspendido por impago NADA se bloquea: crear una tarea de su ficha,
// moverla de etapa o presentar sus impuestos sigue permitido, pero, si su empresa lo pide (Ajustes › Pagos y TPV, apagado
// de serie), la pantalla avisa y pide el motivo, y el motivo queda en la línea de tiempo del cliente. Contestarle no
// pregunta nunca. Regla 40: los nombres de aquí son los de la migración 20261214T2141_sus2_pedir_motivo.
import { rpc } from '@/modules/conta/services/bd'
import { errorMotivo, eurosCent } from '@/modules/conta/crm/suspension/modelo'

export type QuePide = 'tarea' | 'etapa' | 'presentar' | 'renta'

/** Una suspensión por la que hay que preguntar (conta_cliente_suspension_pedir / _pedir_presentar). */
export interface SuspensionAPreguntar {
  suspension_id: string
  cliente: string
  empresa: string | null
  deuda_cent: number
  desde_at: string
  /** Solo al presentar: la empresa cliente que se presenta. */
  empresa_cliente?: string
}

export function pedirMotivoDeFicha(cuenta: string, que: 'tarea' | 'etapa', registro: string): Promise<SuspensionAPreguntar[]> {
  return rpc<SuspensionAPreguntar[]>('conta_cliente_suspension_pedir', { p_cuenta: cuenta, p_que: que, p_registro: registro }).then((x) => x ?? [])
}

export function pedirMotivoAlPresentar(empresas: string[]): Promise<SuspensionAPreguntar[]> {
  if (!empresas.length) return Promise.resolve([])
  return rpc<SuspensionAPreguntar[]>('conta_cliente_suspension_pedir_presentar', { p_empresas: empresas }).then((x) => x ?? [])
}

export function apuntarMotivo(suspensiones: string[], que: QuePide, motivo: string, detalle?: string | null): Promise<number> {
  return rpc<number>('conta_cliente_suspension_motivo', { p_suspensiones: suspensiones, p_que: que, p_motivo: motivo, p_detalle: detalle ?? null })
}

export interface BloqueosSuspension {
  motivo_tareas: boolean
  motivo_etapas: boolean
  motivo_presentar: boolean
  pausar_tareas: boolean
  suspendidos: number
  en_pausa: number
  puedo_cambiar: boolean
  tareas_movidas?: number
}

export function leerBloqueos(empresa: string): Promise<BloqueosSuspension> {
  return rpc<BloqueosSuspension>('conta_cliente_suspension_bloqueos_leer', { p_company: empresa })
}

export function guardarBloqueos(empresa: string, datos: Pick<BloqueosSuspension, 'motivo_tareas' | 'motivo_etapas' | 'motivo_presentar' | 'pausar_tareas'>): Promise<BloqueosSuspension> {
  return rpc<BloqueosSuspension>('conta_cliente_suspension_bloqueos_guardar', { p_company: empresa, p_datos: datos })
}

/** El texto del aviso: quién está suspendido, cuánto debe y qué pasa si se sigue. */
export function textoAviso(que: QuePide, lista: readonly SuspensionAPreguntar[]): string {
  const quienes = [...new Set(lista.map((s) => s.cliente))]
  const total = lista.reduce((t, s) => t + Math.max(0, s.deuda_cent ?? 0), 0)
  const nombre = quienes.length === 1 ? quienes[0] : `${quienes.length} clientes`
  const verbo = quienes.length === 1 ? 'está suspendido' : 'están suspendidos'
  const debe = total > 0 ? ` (${quienes.length === 1 ? 'debe' : 'deben'} ${eurosCent(total)})` : ''
  const accion = que === 'tarea' ? 'crear la tarea' : que === 'etapa' ? 'cambiarla de etapa' : que === 'renta' ? 'presentar su Renta' : 'presentar'
  return `${nombre} ${verbo} por impago${debe}. Puedes ${accion} igual, pero escribe el motivo: queda en su línea de tiempo.`
}

export { errorMotivo }

/** Lo que se dice al terminar, con contenido (regla 8). */
export function textoMotivoApuntado(n: number): string {
  return n === 1 ? 'El motivo queda en la línea de tiempo del cliente suspendido.' : `El motivo queda en la línea de tiempo de los ${n} clientes suspendidos.`
}

/** Si la tarea está «En pausa por impago» (la pausa de SUS2). */
export const EN_PAUSA_POR_IMPAGO = 'En pausa por impago'
export function enPausaPorImpago(t: { estado?: string | null; esperando_motivo?: string | null }): boolean {
  return t.estado === 'esperando' && t.esperando_motivo === EN_PAUSA_POR_IMPAGO
}
