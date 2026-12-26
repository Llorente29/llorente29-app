// WAPL · Las plantillas de WhatsApp de mentira: la base y «Meta», en memoria. Todo inventado (T11). Nada sale de aquí.
type Fila = Record<string, unknown>
const q = new URLSearchParams(window.location.search)
const pl = (id: string, titulo: string, estado: string, texto: string, x: Fila = {}): Fila => ({
  id, titulo, nombre: id, idioma: 'es', categoria: 'utilidad', texto, estado, motivo: null, no_sirve: null, estado_at: '2026-12-20T10:00:00Z', archivada: false, lista: estado === 'aprobada',
  huecos: [...new Set([...texto.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))].map((clave) => ({ clave, ejemplo: 'algo' })), ...x })
const plantillas: Fila[] = q.has('sinplantillas') ? [] : [
  pl('p1', 'Pedir documentación', 'aprobada', 'Hola, {{nombre}}. Soy {{quien}}, de tu asesoría. Para seguir con tu trámite nos falta: {{que_falta}}. Puedes mandarlo por aquí mismo. Gracias.'),
  pl('p2', 'Servicio de nóminas', 'aprobada', 'Hola, {{nombre}}. Desde enero también llevamos nóminas. ¿Quieres que te contemos cómo funciona?', { categoria: 'marketing' }),
  pl('p3', 'Recordar una cita', 'en_revision', 'Hola, {{nombre}}. Te recordamos tu cita el {{dia}}. Si no puedes venir, contesta a este mensaje.'),
  pl('p4', 'Descuento de Navidad', 'rechazada', 'Hola, {{nombre}}. Este mes tienes un descuento en tu cuota.', { motivo: 'La categoría no es la suya: si ofrece o anuncia algo, es de marketing.' }),
  pl('p5', 'Catálogo', 'aprobada', 'Mira nuestros servicios.', { lista: false, no_sirve: 'Lleva una foto, un vídeo o un documento en la cabecera.' }),
]
const una = (id: unknown) => plantillas.find((x) => x.id === id)!
export const enviados: Fila[] = []
;(window as unknown as { enviados: Fila[] }).enviados = enviados
export const RPC_WA: Record<string, (a: Fila) => unknown> = {
  conta_crm_canal_wa_inteligente: () => ({ puede_cambiar: true, ajuste: null, colas: [], reglas: [], personas: [] }),
  conta_crm_canal_reglas: () => [], conta_crm_canal_firma: () => ({ texto: null, activa: false, puedo: true }),
  conta_crm_wa_plantillas: () => ({ puede: true, conectado: !q.has('sinwa'), numero: '+34 600 00 01 00', de_prueba: false, yo: 'Luis Ficticio', plantillas: structuredClone(plantillas) }),
  conta_crm_wa_plantilla_guardar: ({ p }) => {
    const b = p as Fila, id = (b.id as string) ?? `n${plantillas.length}`
    const f = pl(id, b.titulo as string, b.id ? una(id).estado as string : 'borrador', b.texto as string, { categoria: b.categoria })
    if (b.id) Object.assign(una(id), f); else plantillas.push(f)
    return id
  },
  conta_crm_wa_plantilla_archivar: ({ p_plantilla, p_archivar }) => { if (una(p_plantilla).estado === 'borrador') plantillas.splice(plantillas.indexOf(una(p_plantilla)), 1); else una(p_plantilla).archivada = p_archivar; return null },
  conta_crm_wa_escribir: ({ p }) => { if (q.has('fallawa')) throw new Error('Ese mismo mensaje acaba de salir para este contacto. Espera un momento antes de repetirlo.'); enviados.push(p as Fila); return { conversacion: 'cv2', mensaje: 'm1', contacto: '34600000105', texto: '' } },
}
export function conMeta(b: Fila): Fila {
  if (q.has('sinmeta')) return { ok: false, texto: 'Meta no ha dado las plantillas: no ha contestado.' }
  if (b.accion === 'mandar') { una(b.plantilla).estado = 'en_revision'; una(b.plantilla).motivo = null; return { ok: true, estado: 'en_revision' } }
  return { ok: true, plantillas: plantillas.filter((x) => x.estado !== 'borrador').length }
}
