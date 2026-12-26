// src/modules/conta/crm/web/canales.ts
//
// CHW1 · Los tres canales de una conversación y cómo se llaman en pantalla. Sin nada de React ni de la base.
export type CanalConversacion = 'whatsapp' | 'correo' | 'web'
export const NOMBRE_CANAL: Record<CanalConversacion, string> = { whatsapp: 'WhatsApp', correo: 'Correo', web: 'Chat web' }
/** Una visita a la web lleva detrás de su correo una marca que la distingue de otra visita con el mismo correo: es para la base, no se enseña. */
export const contactoLimpio = (canal: CanalConversacion, contacto: string): string => (canal === 'web' ? contacto.replace(/ #[0-9a-f]{8}$/, '') : contacto)
export const limpia = <T extends { canal: CanalConversacion; contacto: string }>(c: T): T => (c.canal === 'web' ? { ...c, contacto: contactoLimpio(c.canal, c.contacto) } : c)
/** «ejemplo.es/servicios»: desde qué página escribe, sin lo que sobra. */
export const paginaCorta = (url: string): string => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
