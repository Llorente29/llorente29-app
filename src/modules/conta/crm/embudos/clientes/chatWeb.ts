// src/modules/conta/crm/embudos/clientes/chatWeb.ts
//
// CHW1 · El chat que el despacho pone en su web. Núcleo puro: tests/unit/modules/conta/crm/embudos/chatWeb.test.ts.
import { DIAS, type Tramo } from './citas'

export interface ChatWeb {
  id: string; empresa_id: string; embudo_id: string; paso_id: string; titulo: string; saludo: string; fuera: string; horario: Tramo[]; privacidad: string | null; responsable_id: string | null
  token: string; activo: boolean; abierto: boolean; visitas: number; ultima_at: string | null
}
export type BorradorChat = Omit<ChatWeb, 'id' | 'embudo_id' | 'privacidad' | 'token' | 'abierto' | 'visitas' | 'ultima_at'> & { id: string | null; privacidad: string }

export const chatNuevo = (empresa: string, paso: string): BorradorChat => ({
  id: null, empresa_id: empresa, paso_id: paso, titulo: 'Habla con nosotros', saludo: 'Hola. Cuéntanos qué necesitas y te contestamos aquí mismo.',
  fuera: 'Ahora mismo no estamos. Escríbenos y te contestamos en cuanto abramos.', privacidad: '', responsable_id: null, activo: false,
  horario: [1, 2, 3, 4, 5].map((dia) => ({ dia, desde: '09:30', hasta: '14:00' })),
})
export const chatDe = ({ id, empresa_id, paso_id, titulo, saludo, fuera, horario, privacidad, responsable_id, activo }: ChatWeb): BorradorChat =>
  ({ id, empresa_id, paso_id, titulo, saludo, fuera, horario, privacidad: privacidad ?? '', responsable_id, activo })

export function faltaEnChat(b: BorradorChat): string | null {
  if (!b.titulo.trim()) return 'Escribe el título del chat.'
  if (!b.saludo.trim()) return 'Escribe el saludo.'
  if (!b.fuera.trim()) return 'Escribe qué le dice fuera de horas.'
  if (!b.empresa_id) return 'Elige de qué empresa es la web.'
  if (!b.paso_id) return 'Elige a qué paso va la ficha.'
  if (b.privacidad.trim() && !/^https?:\/\/\S+$/.test(b.privacidad.trim())) return 'La dirección de la política de privacidad empieza por https://.'
  for (const t of b.horario) {
    const nombre = DIAS[t.dia - 1]
    if (!t.desde || !t.hasta) return `Al ${nombre} le falta una hora.`
    if (t.desde >= t.hasta) return `El ${nombre} acaba antes de empezar.`
    if (b.horario.some((o) => o !== t && o.dia === t.dia && o.desde < t.hasta && o.hasta > t.desde)) return `El ${nombre} tiene dos tramos que se pisan.`
  }
  return null
}
export const paraGuardarChat = (b: BorradorChat, embudoDe: (paso: string) => string | null): Record<string, unknown> => ({
  ...b, id: b.id ?? undefined, titulo: b.titulo.trim(), saludo: b.saludo.trim(), fuera: b.fuera.trim(), privacidad: b.privacidad.trim() || null, embudo_id: embudoDe(b.paso_id),
  horario: [...b.horario].sort((x, y) => x.dia - y.dia || x.desde.localeCompare(y.desde)),
})
export const urlChat = (origen: string, token: string): string => `${origen}/chat.html?t=${token}`
/** Lo que se pega en la web, antes de cerrar el cuerpo de la página. */
export const codigoChat = (origen: string, token: string): string => `<script src="${origen}/chat-web.js" data-chat="${token}" async></script>`
