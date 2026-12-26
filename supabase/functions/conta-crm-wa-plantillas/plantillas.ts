// supabase/functions/conta-crm-wa-plantillas/plantillas.ts
//
// WAPL · Las plantillas de WhatsApp, entre Nexo y Meta: lo que se le manda para revisar y lo que contesta. Puro, y por eso probado en
// unitarias (tests/unit/modules/conta/crm/plantillasWhatsApp.test.ts).

import { estadoPlantilla, motivoPlantilla, type EstadoPlantilla } from '../conta-crm-wa-webhook/whatsapp.ts'

export interface Hueco { clave: string; ejemplo: string }
export type Categoria = 'utilidad' | 'marketing' | 'autenticacion'

const A_META: Record<Categoria, string> = { utilidad: 'UTILITY', marketing: 'MARKETING', autenticacion: 'AUTHENTICATION' }
export const categoriaDeMeta = (c: unknown): Categoria => (Object.keys(A_META) as Categoria[]).find((k) => A_META[k] === String(c ?? '').toUpperCase()) ?? 'utilidad'

const cuerpo = (texto: string, huecos: readonly Hueco[]) => [{
  type: 'BODY', text: texto,
  ...(huecos.length ? { example: { body_text_named_params: huecos.map((h) => ({ param_name: h.clave, example: h.ejemplo })) } } : {}),
}]

/** Lo que se manda a Meta: una plantilla nueva entera o, si ya la tiene (rechazada o pausada), solo lo que se puede cambiar. */
export function paraMeta(p: { nombre: string; idioma: string; categoria: Categoria; texto: string; huecos: readonly Hueco[] }, nueva: boolean): Record<string, unknown> {
  const comun = { category: A_META[p.categoria], parameter_format: 'NAMED', components: cuerpo(p.texto, p.huecos) }
  return nueva ? { name: p.nombre, language: p.idioma, ...comun } : comun
}

export interface FilaPlantilla {
  meta_id: string; nombre: string; idioma: string; categoria: Categoria; estado: EstadoPlantilla; motivo: string | null
  texto: string; huecos: Hueco[]; posicional: boolean; no_sirve: string | null
}

/** Los huecos de un texto, sin repetir y en el orden en que Meta los espera: los numerados, por su número; los de nombre, según salen. */
function huecosDe(texto: string): string[] {
  const claves = [...new Set([...texto.matchAll(/\{\{\s*([^{}\s]+)\s*\}\}/g)].map((m) => m[1]))]
  return claves.every((c) => /^\d+$/.test(c)) ? claves.sort((a, b) => Number(a) - Number(b)) : claves
}

/** Por qué una plantilla no se puede mandar desde Nexo, que solo rellena los huecos del texto. */
function noSirve(componentes: Record<string, any>[], categoria: Categoria): string | null {
  if (categoria === 'autenticacion') return 'Es de códigos de acceso.'
  for (const c of componentes) {
    const tipo = String(c?.type ?? '').toUpperCase()
    if (tipo === 'HEADER' && String(c.format ?? 'TEXT').toUpperCase() !== 'TEXT') return 'Lleva una foto, un vídeo o un documento en la cabecera.'
    if (tipo === 'HEADER' && /\{\{/.test(String(c.text ?? ''))) return 'Lleva un hueco en la cabecera.'
    if (tipo === 'BUTTONS') {
      for (const b of Array.isArray(c.buttons) ? c.buttons : []) {
        const t = String(b?.type ?? '').toUpperCase()
        if (t === 'URL' && /\{\{/.test(String(b.url ?? ''))) return 'Lleva un botón con un enlace distinto para cada persona.'
        if (!['URL', 'QUICK_REPLY', 'PHONE_NUMBER'].includes(t)) return 'Lleva un botón que Nexo no sabe rellenar.'
      }
    }
    if (!['HEADER', 'BODY', 'FOOTER', 'BUTTONS'].includes(tipo)) return 'Lleva una parte que Nexo no sabe rellenar.'
  }
  return null
}

/** Una plantilla como la da Meta, a una fila nuestra; null si no tiene texto o su estado no se entiende. */
export function deMeta(m: Record<string, any>): FilaPlantilla | null {
  const estado = estadoPlantilla(m?.status)
  const componentes: Record<string, any>[] = Array.isArray(m?.components) ? m.components : []
  const body = componentes.find((c) => String(c?.type).toUpperCase() === 'BODY')
  const texto = String(body?.text ?? '').trim()
  if (!m?.id || !m?.name || !m?.language || !estado || !texto || texto.length > 1024) return null
  const claves = huecosDe(texto)
  const posicional = claves.length > 0 && claves.every((c) => /^\d+$/.test(c))
  const conNombre = new Map<string, string>((body?.example?.body_text_named_params ?? []).map((x: any) => [String(x?.param_name), String(x?.example ?? '')]))
  const enOrden: unknown[] = body?.example?.body_text?.[0] ?? []
  const categoria = categoriaDeMeta(m.category)
  return {
    meta_id: String(m.id), nombre: String(m.name), idioma: String(m.language), categoria, estado,
    motivo: estado === 'aprobada' || estado === 'en_revision' ? null : motivoPlantilla(m.rejected_reason),
    texto, huecos: claves.map((clave, i) => ({ clave, ejemplo: String((posicional ? enOrden[i] : conNombre.get(clave)) ?? '') })), posicional, no_sirve: noSirve(componentes, categoria),
  }
}
