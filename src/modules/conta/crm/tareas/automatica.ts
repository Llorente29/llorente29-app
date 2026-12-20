// src/modules/conta/crm/tareas/automatica.ts
//
// TAUTO · Lo puro de las tareas que se crean solas (lo prueban las unitarias): si lo es, qué motivo y de qué mensaje sale.

export type MotivoAuto = 'peticion' | 'documento_falta' | 'plazo'

export const esAutomatica = (t: { origen?: string | null }): boolean => t.origen === 'automatica'

const MOTIVOS: Record<MotivoAuto, string> = {
  peticion: 'Petición del cliente',
  documento_falta: 'Falta un documento',
  plazo: 'Plazo que cumplir',
}
export const motivoTexto = (m: string | null | undefined): string => (m && m in MOTIVOS ? MOTIVOS[m as MotivoAuto] : 'Mensaje del cliente')

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    .replace(',', '')

/** «Correo del 17/12/2026 10:30 · «IVA 4T»». */
export function origenTexto(m: { canal: string | null; momento_at: string; asunto: string | null }): string {
  const canal = m.canal === 'whatsapp' ? 'WhatsApp' : m.canal === 'correo' ? 'Correo' : 'Mensaje'
  return `${canal} del ${fecha(m.momento_at)}${m.asunto ? ` · «${m.asunto}»` : ''}`
}

/** La conversación por la que sale una respuesta de correo a una ficha: la de actividad más reciente, como en
 *  public._conta_crm_mandar_correo (greatest de la última entrada y la última salida). */
export function conversacionDeRespuesta<T extends { ultima_entrada_at: string | null; ultima_salida_at: string | null }>(convs: T[]): T | null {
  const cuando = (c: T) => Math.max(c.ultima_entrada_at ? Date.parse(c.ultima_entrada_at) : -Infinity, c.ultima_salida_at ? Date.parse(c.ultima_salida_at) : -Infinity)
  return convs.reduce<T | null>((mejor, c) => (!mejor || cuando(c) > cuando(mejor) ? c : mejor), null)
}

/** El asunto con que sale la respuesta, como en public._conta_crm_mandar_correo: el último con «Re:» delante, salvo que ya
 *  lo lleve (Re, RV, Fw, Fwd). Sin asunto, «(sin asunto)». */
export function asuntoDeRespuesta(ultimo: string | null): string {
  if (!ultimo?.trim()) return '(sin asunto)'
  return /^(re|rv|fw|fwd):/i.test(ultimo) ? ultimo : `Re: ${ultimo}`
}
