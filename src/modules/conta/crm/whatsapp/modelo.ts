// src/modules/conta/crm/whatsapp/modelo.ts
//
// WAPL · Las plantillas de WhatsApp: qué se enseña de cada una, sus huecos y lo que cobra Meta. Puro, probado en
// tests/unit/modules/conta/crm/plantillasWhatsApp.test.ts.

export type EstadoPlantilla = 'borrador' | 'en_revision' | 'aprobada' | 'rechazada' | 'pausada' | 'desactivada'
export type Categoria = 'utilidad' | 'marketing' | 'autenticacion'
export interface Hueco { clave: string; ejemplo: string }
export interface PlantillaWa {
  id: string; nombre: string; idioma: string; titulo: string; categoria: Categoria; texto: string; huecos: Hueco[]
  estado: EstadoPlantilla; motivo: string | null; no_sirve: string | null; estado_at: string; archivada: boolean
  /** Aprobada, del número de ahora y de las que Nexo sabe rellenar: se puede mandar. */
  lista: boolean
}
export interface PlantillasWa { puede: boolean; conectado: boolean; numero: string | null; de_prueba: boolean; yo: string | null; plantillas: PlantillaWa[] }

export const ESTADO: Record<EstadoPlantilla, { nombre: string; tono: 'ok' | 'duda' | 'falta' | 'gris' }> = {
  borrador: { nombre: 'Borrador', tono: 'gris' }, en_revision: { nombre: 'La está revisando Meta', tono: 'duda' }, aprobada: { nombre: 'Aprobada', tono: 'ok' },
  rechazada: { nombre: 'Rechazada', tono: 'falta' }, pausada: { nombre: 'Pausada por Meta', tono: 'falta' }, desactivada: { nombre: 'Desactivada por Meta', tono: 'falta' },
}
export const seEdita = (e: EstadoPlantilla) => e === 'borrador' || e === 'rechazada' || e === 'pausada'

/**
 * Lo que cobra Meta por cada mensaje entregado a un móvil español, en euros y sin IVA: su tarifa en euros en vigor desde el 01/10/2026
 * (la cifra, de tres proveedores que coinciden; developers.facebook.com › WhatsApp › Pricing confirma la fecha y la subida). Meta la puede cambiar cada trimestre: al cambiarla, se cambia aquí con su fecha.
 */
export const TARIFA = { desde: '01/10/2026', utilidad: 0.0166, marketing: 0.0585 } as const
const euros = (n: number) => `${n.toLocaleString('es-ES', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} €`
/** «Meta cobra 0,0166 € sin IVA…». A un número de fuera de España, la tarifa es otra y no se dice una cifra. Nueve cifras sin prefijo son de aquí. */
export function precioDe(categoria: Categoria, telefono: string | null): string {
  const cifras = (telefono ?? '').replace(/\D/g, '').replace(/^00/, '')
  if (cifras && !/^(34)?[6-9]\d{8}$/.test(cifras)) return 'Meta cobra este mensaje según la tarifa del país de ese número.'
  return `Meta cobra ${euros(categoria === 'marketing' ? TARIFA.marketing : TARIFA.utilidad)} sin IVA por este mensaje.`
}

/** Los huecos que lleva un texto escrito aquí, sin repetir y en su orden. */
export const huecosDe = (texto: string) => [...new Set([...texto.matchAll(/\{\{([a-z_]{1,30})\}\}/g)].map((m) => m[1]))]

const NOMBRES: Record<string, string> = { nombre: 'Nombre del cliente', quien: 'Quién escribe', que_falta: 'Qué falta', tramite: 'Trámite', dia: 'Día' }
/** Cómo se llama un hueco en la pantalla: «que_falta» → «Qué falta»; el {{2}} de una plantilla de fuera → «Hueco 2». */
export function nombreHueco(clave: string): string {
  if (/^\d+$/.test(clave)) return `Hueco ${clave}`
  if (NOMBRES[clave]) return NOMBRES[clave]
  const t = clave.replace(/_/g, ' ').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Lo que ya se sabe de cada hueco. Lo demás lo escribe quien manda el mensaje. */
export function rellenar(huecos: readonly Hueco[], sabe: { nombre?: string | null; quien?: string | null }): Record<string, string> {
  return Object.fromEntries(huecos.map((h) => [h.clave, h.clave === 'nombre' ? sabe.nombre ?? '' : h.clave === 'quien' ? sabe.quien ?? '' : '']))
}
/** El valor como saldrá: Meta no admite saltos de línea ni espacios seguidos dentro de un hueco. */
export const limpio = (v: string | undefined) => (v ?? '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
export const faltan = (huecos: readonly Hueco[], valores: Record<string, string>) => huecos.filter((h) => !limpio(valores[h.clave])).map((h) => h.clave)

/** El mensaje, partido: lo fijo y los huecos, con su valor o vacíos. Sin huecos por rellenar es exactamente lo que recibirá el cliente. */
export function trozos(texto: string, valores: Record<string, string>): { texto: string; hueco: string | null }[] {
  return texto.split(/(\{\{[^{}]+\}\})/).filter(Boolean).map((t) => {
    const clave = /^\{\{\s*([^{}\s]+)\s*\}\}$/.exec(t)?.[1]
    return clave ? { texto: limpio(valores[clave]) || nombreHueco(clave), hueco: clave } : { texto: t, hueco: null }
  })
}

/** Lo que Meta rechazaría, dicho antes de mandarlo. La base lo vuelve a comprobar. */
export function pegaDelTexto(texto: string): string | null {
  const t = texto.trim()
  if (!t) return null
  if (t.length > 1024) return `Tiene ${t.length} letras y el máximo es 1.024.`
  if (/[{}]/.test(t.replace(/\{\{[a-z_]{1,30}\}\}/g, ''))) return 'Hay un hueco mal escrito. Van así: {{nombre}}, en minúsculas y sin acentos ni espacios.'
  if (/^\{\{/.test(t) || /\}\}[\s\p{P}]*$/u.test(t)) return 'No puede empezar ni acabar con un hueco. Pon alguna palabra antes o después.'
  if (/\}\}\s*\{\{/.test(t)) return 'No puede haber dos huecos seguidos. Pon alguna palabra entre ellos.'
  return null
}

export interface Borrador { id?: string; titulo: string; categoria: Categoria; texto: string; ejemplos: Record<string, string> }
export const borradorDe = (p: PlantillaWa): Borrador => ({ id: p.id, titulo: p.titulo, categoria: p.categoria, texto: p.texto, ejemplos: Object.fromEntries(p.huecos.map((h) => [h.clave, h.ejemplo])) })

/** Para empezar: se copian como borrador, se cambian y, si gustan, se mandan a revisar. Todas hablan de algo que el cliente ya tiene en marcha. */
export const SUGERIDAS: readonly Borrador[] = [
  { titulo: 'Pedir documentación', categoria: 'utilidad', texto: 'Hola, {{nombre}}. Soy {{quien}}, de tu asesoría. Para seguir con tu trámite nos falta: {{que_falta}}. Puedes mandarlo por aquí mismo. Gracias.',
    ejemplos: { nombre: 'Ana', quien: 'Luis', que_falta: 'la factura de la luz de noviembre' } },
  { titulo: 'Recordar una cita', categoria: 'utilidad', texto: 'Hola, {{nombre}}. Te recordamos tu cita con {{quien}} el {{dia}} a las {{hora}}. Si no puedes venir, contesta a este mensaje y buscamos otro momento.',
    ejemplos: { nombre: 'Ana', quien: 'Luis', dia: 'martes 14', hora: '10:30' } },
  { titulo: 'Tu trámite está listo', categoria: 'utilidad', texto: 'Hola, {{nombre}}. Ya hemos terminado: {{tramite}}. Si necesitas una copia o tienes alguna duda, contesta a este mensaje.',
    ejemplos: { nombre: 'Ana', tramite: 'el alta de tu empleado' } },
  { titulo: 'Te hemos llamado', categoria: 'utilidad', texto: 'Hola, {{nombre}}. Soy {{quien}}, de tu asesoría. Te he llamado por {{asunto}} y no hemos podido hablar. ¿A qué hora te viene bien que te llame?',
    ejemplos: { nombre: 'Ana', quien: 'Luis', asunto: 'tu declaración de IVA' } },
  { titulo: 'Seguir una conversación', categoria: 'utilidad', texto: 'Hola, {{nombre}}. Soy {{quien}}, de tu asesoría. Tengo respuesta a lo que nos preguntaste sobre {{asunto}}. Contesta a este mensaje y te lo cuento por aquí.',
    ejemplos: { nombre: 'Ana', quien: 'Luis', asunto: 'la baja de autónomo' } },
]
