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
  const canal = m.canal === 'whatsapp' ? 'WhatsApp' : m.canal === 'correo' ? 'Correo' : m.canal === 'web' ? 'Chat web' : 'Mensaje'
  return `${canal} del ${fecha(m.momento_at)}${m.asunto ? ` · «${m.asunto}»` : ''}`
}
