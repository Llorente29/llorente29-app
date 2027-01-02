// supabase/functions/_shared/drive/whatsapp.ts
//
// WAF1 · Los ficheros que los clientes mandan por el WhatsApp que atiende Bitrix24. De Bitrix24 SOLO SE LEE (disk.file.get y la descarga).
// Puro: la red entra por parámetro (tests/conta/waf1/). Qué se guarda y qué falta, con las reglas del correo (./control.ts).

import { cliente, numero } from '../../conta-bitrix-leer/recuentoTareas.ts'
import { tipoDe } from '../../conta-bitrix-leer/traerTarea.ts'
import type { AdjuntoCompleto } from './control.ts'
import { MIN_BYTES } from './guardar.ts'

export interface ArchivoDeChat { id: string; nombre: string; bytes: number }

type Traer = (url: string, init?: { method: 'POST'; headers: Record<string, string>; body: string }) => Promise<Response>

/** Notas de voz, vídeos y pegatinas: son conversación, no documentos. */
const CONVERSACION = /\.(ogg|oga|opus|mp3|m4a|aac|amr|wav|mp4|mov|avi|3gp|webm|webp|tgs)$/i

/** En un chat no hay firmas ni logos: una foto pequeña es una foto. */
export const adjuntosDelChat = (archivos: readonly ArchivoDeChat[]): AdjuntoCompleto[] =>
  archivos.filter((a) => !CONVERSACION.test(a.nombre)).map((a) => ({ id: a.id, nombre: a.nombre, tipo: tipoDe(a.nombre), tamano: Math.max(a.bytes, MIN_BYTES), enLinea: null }))

/**
 * El contenido de un fichero de Bitrix24. null: allí dice que no está o que no se puede leer, y se apunta como que falta. Cualquier otra cosa (Bitrix24
 * caído, a medias) es un fallo y se vuelve a probar. Solo se baja del propio portal y por https; la dirección abre el fichero: no va a ningún registro.
 */
export async function bajarDeBitrix(pedir: Traer, url: string, esperar: (ms: number) => Promise<void>, id: string): Promise<Uint8Array | null> {
  const r = await cliente(pedir, url, esperar).pedir('disk.file.get', { id: Number(id) })
  if (r?.error && /NOT_FOUND|ACCESS_DENIED|insufficient_scope/i.test(`${r.error} ${r.error_description ?? ''}`)) return null
  const f = r?.result as Record<string, unknown> | undefined
  if (!f?.DOWNLOAD_URL) throw new Error('Bitrix24 no ha dicho de dónde se baja el fichero.')
  let u: URL
  try { u = new URL(String(f.DOWNLOAD_URL), url) } catch { throw new Error('Bitrix24 ha dado una dirección que no vale.') }
  if (u.protocol !== 'https:' || u.host !== new URL(url).host) throw new Error('Bitrix24 ha dado una dirección de otro sitio: no se baja.')
  const d = await pedir(u.href)
  if (!d.ok) throw new Error(`Bitrix24 ha contestado ${d.status} al bajar el fichero.`)
  const bytes = new Uint8Array(await d.arrayBuffer())
  // Si el tamaño no es el que dice Bitrix24, no es el fichero (una página de error, por ejemplo).
  if (numero(f.SIZE) > 0 && bytes.length !== numero(f.SIZE)) throw new Error('El fichero no ha llegado entero.')
  return bytes
}
