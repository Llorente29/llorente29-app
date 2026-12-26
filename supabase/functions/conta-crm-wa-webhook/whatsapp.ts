// supabase/functions/conta-crm-wa-webhook/whatsapp.ts
//
// CRM · WhatsApp (Cloud API de Meta) · lo que no necesita red ni base. Puro, y por eso probado en unitarias
// (tests/unit/modules/conta/crm/whatsapp.test.ts). Lo usan conta-crm-wa-webhook (lo que entra) y
// conta-crm-wa-enviar (lo que sale).
//
//   · La firma de Meta: X-Hub-Signature-256 = «sha256=» + HMAC-SHA256 del cuerpo TAL CUAL llegó, con la clave
//     secreta de la app. Se compara en tiempo constante.
//   · El teléfono, como lo escribe Meta (wa_id): solo cifras, con el prefijo del país y sin «+» ni «00». Un móvil
//     o fijo español de 9 cifras recibe el 34.
//   · El aviso de Meta, a dos listas: los mensajes que entran y los estados de los que salieron.
//   · La ventana de 24 h: dentro, texto libre; fuera, solo plantilla aprobada (lo exige Meta).
//   · Qué hacer con un fallo al enviar: repetir (red, 5xx, límite de Meta) o darlo por fallido (lo demás).

import { igualesEnTiempoConstante } from '../_shared/avisos/autenticidad.ts'

const codificador = new TextEncoder()

function deHex(s: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/i.test(s) || s.length % 2 !== 0) return null
  const out = new Uint8Array(s.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16)
  return out
}

/** El HMAC-SHA256 del cuerpo, en hexadecimal (lo que firma Meta, sin el «sha256=»). */
export async function firmaMeta(cuerpo: string | Uint8Array, secreto: string): Promise<string> {
  const clave = await crypto.subtle.importKey('raw', codificador.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const datos = typeof cuerpo === 'string' ? codificador.encode(cuerpo) : new Uint8Array(cuerpo)
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', clave, datos))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export type FirmaVeredicto = { ok: true } | { ok: false; porque: 'sin_secreto' | 'sin_firma' | 'firma_mala' }

/** La cabecera X-Hub-Signature-256 contra el cuerpo tal cual llegó. */
export async function firmaMetaValida(a: { cuerpo: string | Uint8Array; cabecera: string | null; secreto: string | null }): Promise<FirmaVeredicto> {
  if (!a.secreto) return { ok: false, porque: 'sin_secreto' }
  const c = (a.cabecera ?? '').trim()
  if (!c) return { ok: false, porque: 'sin_firma' }
  const m = /^sha256=([0-9a-f]{64})$/i.exec(c)
  const recibida = m ? deHex(m[1]) : null
  if (!recibida) return { ok: false, porque: 'firma_mala' }
  const esperada = deHex(await firmaMeta(a.cuerpo, a.secreto))!
  return igualesEnTiempoConstante(recibida, esperada) ? { ok: true } : { ok: false, porque: 'firma_mala' }
}

/** El reto de alta del webhook (GET): devuelve el «challenge» si el código coincide; si no, null. */
export function retoDeAlta(q: URLSearchParams, codigo: string | null): string | null {
  if (!codigo) return null
  if (q.get('hub.mode') !== 'subscribe') return null
  if (q.get('hub.verify_token') !== codigo) return null
  return q.get('hub.challenge')
}

/**
 * El teléfono como lo escribe Meta: solo cifras, con su país. «+34 600 00 00 00», «0034600000000» y «600000000»
 * dan «34600000000». Lo que no parece un teléfono (menos de 8 cifras o más de 15) da null.
 * Un número de 9 cifras que empieza por 6, 7, 8 o 9 se toma por español. Uno de 9 que empiece por otra cifra, o uno
 * más largo sin prefijo, se deja tal cual (se supone que ya lleva el suyo).
 */
export function normalizarTelefono(t: string | null | undefined, paisPorDefecto = '34'): string | null {
  if (!t) return null
  let s = String(t).trim()
  const conMas = s.startsWith('+')
  s = s.replace(/\D/g, '')
  if (!conMas && s.startsWith('00')) s = s.slice(2)
  if (!conMas && s.length === 9 && /^[6-9]/.test(s)) s = paisPorDefecto + s
  if (s.length < 8 || s.length > 15) return null
  return s
}

export type EstadoWa = 'enviado' | 'entregado' | 'leido' | 'fallido'

export interface MensajeEntrante {
  phoneNumberId: string
  de: string
  nombre: string | null
  wamid: string
  ts: string
  tipo: string
  texto: string | null
}

export interface EstadoSaliente {
  phoneNumberId: string
  wamid: string
  estado: EstadoWa
  ts: string
  error: string | null
}

const ESTADOS_META: Record<string, EstadoWa> = { sent: 'enviado', delivered: 'entregado', read: 'leido', failed: 'fallido' }

/** Lo que se guarda como texto de un mensaje que no es texto: qué es, en palabras, y su pie si lo trae. */
function textoDe(m: Record<string, any>): string | null {
  switch (m.type) {
    case 'text': return typeof m.text?.body === 'string' ? m.text.body : null
    case 'button': return typeof m.button?.text === 'string' ? m.button.text : null
    case 'interactive': return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null
    case 'image': case 'video': case 'document': case 'audio': case 'sticker': {
      const pie = m[m.type]?.caption
      const nombre = m.type === 'document' ? m[m.type]?.filename : null
      const que = { image: 'Imagen', video: 'Vídeo', document: 'Documento', audio: 'Audio', sticker: 'Sticker' }[m.type as string]
      return [`[${que}${nombre ? `: ${nombre}` : ''}]`, pie].filter(Boolean).join(' ')
    }
    case 'location': return `[Ubicación${m.location?.name ? `: ${m.location.name}` : ''}]`
    case 'contacts': return '[Contacto compartido]'
    case 'reaction': return m.reaction?.emoji ? `[Reacción ${m.reaction.emoji}]` : null
    default: return `[${String(m.type ?? 'mensaje')}]`
  }
}

const isoDe = (ts: unknown): string => {
  const n = Number(ts)
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : new Date(0).toISOString()
}

/** El aviso de Meta (el JSON del POST), a mensajes que entran y estados de los que salieron. Lo que no entiende, fuera. */
export function leerAvisoMeta(cuerpo: unknown): { mensajes: MensajeEntrante[]; estados: EstadoSaliente[] } {
  const mensajes: MensajeEntrante[] = []
  const estados: EstadoSaliente[] = []
  const c = cuerpo as Record<string, any> | null
  if (!c || c.object !== 'whatsapp_business_account' || !Array.isArray(c.entry)) return { mensajes, estados }
  for (const e of c.entry) {
    for (const ch of Array.isArray(e?.changes) ? e.changes : []) {
      if (ch?.field !== 'messages') continue
      const v = ch.value ?? {}
      const pnid = String(v.metadata?.phone_number_id ?? '')
      if (!pnid) continue
      const nombres = new Map<string, string>()
      for (const ct of Array.isArray(v.contacts) ? v.contacts : []) {
        if (ct?.wa_id && ct?.profile?.name) nombres.set(String(ct.wa_id), String(ct.profile.name))
      }
      for (const m of Array.isArray(v.messages) ? v.messages : []) {
        if (!m?.id || !m?.from) continue
        const de = normalizarTelefono(String(m.from), '') ?? String(m.from)
        mensajes.push({ phoneNumberId: pnid, de, nombre: nombres.get(String(m.from)) ?? null, wamid: String(m.id), ts: isoDe(m.timestamp), tipo: String(m.type ?? 'otro'), texto: textoDe(m) })
      }
      for (const s of Array.isArray(v.statuses) ? v.statuses : []) {
        const estado = ESTADOS_META[String(s?.status)]
        if (!s?.id || !estado) continue
        const err = Array.isArray(s.errors) && s.errors[0] ? s.errors[0] : null
        const error = err ? [err.code, err.title, err.error_data?.details].filter(Boolean).join(' · ') : null
        estados.push({ phoneNumberId: pnid, wamid: String(s.id), estado, ts: isoDe(s.timestamp), error })
      }
    }
  }
  return { mensajes, estados }
}

/** CW7 · Un mensaje que llega de la app WhatsApp Business del móvil (coexistencia): escrito desde el móvil o del historial. */
export interface MensajeApp {
  phoneNumberId: string
  contacto: string
  nombre: string | null
  wamid: string
  ts: string
  tipo: string
  texto: string | null
  direccion: 'entrada' | 'salida'
  historial: boolean
}

/**
 * CW7 · Lo que manda Meta con coexistencia: lo que el despacho escribe desde el móvil (smb_message_echoes), los chats
 * de antes del alta (history) y la desconexión desde el móvil (account_update PARTNER_REMOVED, por cuenta de WhatsApp).
 * En el historial, un mensaje es «salida» si lo escribió el propio número del despacho.
 */
export function leerAvisoApp(cuerpo: unknown): { mensajes: MensajeApp[]; quitados: string[] } {
  const mensajes: MensajeApp[] = []
  const quitados: string[] = []
  const c = cuerpo as Record<string, any> | null
  if (!c || c.object !== 'whatsapp_business_account' || !Array.isArray(c.entry)) return { mensajes, quitados }
  for (const e of c.entry) {
    for (const ch of Array.isArray(e?.changes) ? e.changes : []) {
      const v = ch?.value ?? {}
      if (ch?.field === 'account_update') {
        if (String(v.event ?? '') === 'PARTNER_REMOVED') {
          const waba = String(v.waba_info?.waba_id ?? e?.id ?? '')
          if (waba) quitados.push(waba)
        }
        continue
      }
      const pnid = String(v.metadata?.phone_number_id ?? '')
      if (!pnid) continue
      const mio = normalizarTelefono(String(v.metadata?.display_phone_number ?? ''), '') ?? ''
      if (ch?.field === 'smb_message_echoes') {
        for (const m of Array.isArray(v.message_echoes) ? v.message_echoes : []) {
          if (!m?.id || !m?.to) continue
          const contacto = normalizarTelefono(String(m.to), '') ?? String(m.to)
          mensajes.push({ phoneNumberId: pnid, contacto, nombre: null, wamid: String(m.id), ts: isoDe(m.timestamp), tipo: String(m.type ?? 'otro'),
            texto: textoDe(m), direccion: 'salida', historial: false })
        }
      } else if (ch?.field === 'history') {
        for (const h of Array.isArray(v.history) ? v.history : []) {
          for (const t of Array.isArray(h?.threads) ? h.threads : []) {
            const hilo = normalizarTelefono(String(t?.id ?? ''), '') ?? String(t?.id ?? '')
            for (const m of Array.isArray(t?.messages) ? t.messages : []) {
              if (!m?.id) continue
              const de = normalizarTelefono(String(m.from ?? ''), '') ?? String(m.from ?? '')
              const salida = mio !== '' && de === mio
              const contacto = salida ? (normalizarTelefono(String(m.to ?? ''), '') ?? hilo) : (de || hilo)
              if (!contacto) continue
              mensajes.push({ phoneNumberId: pnid, contacto, nombre: null, wamid: String(m.id), ts: isoDe(m.timestamp), tipo: String(m.type ?? 'otro'),
                texto: textoDe(m), direccion: salida ? 'salida' : 'entrada', historial: true })
            }
          }
        }
      }
    }
  }
  return { mensajes, quitados }
}

// ── WAPL · Lo que dice Meta de las plantillas ──

export type EstadoPlantilla = 'en_revision' | 'aprobada' | 'rechazada' | 'pausada' | 'desactivada' | 'borrada'
const ESTADOS_PLANTILLA: Record<string, EstadoPlantilla> = {
  APPROVED: 'aprobada', REINSTATED: 'aprobada', UNARCHIVED: 'aprobada', PENDING: 'en_revision', IN_APPEAL: 'en_revision', REJECTED: 'rechazada', PAUSED: 'pausada',
  DISABLED: 'desactivada', LIMIT_EXCEEDED: 'desactivada', DELETED: 'borrada', PENDING_DELETION: 'borrada', ARCHIVED: 'borrada',
}
/** El estado de Meta en los nuestros; null si no cambia en qué está la plantilla (FLAGGED, LOCKED…) o no se conoce. */
export const estadoPlantilla = (s: unknown): EstadoPlantilla | null => ESTADOS_PLANTILLA[String(s ?? '').toUpperCase()] ?? null

const MOTIVOS: Record<string, string> = {
  ABUSIVE_CONTENT: 'Meta cree que el contenido es ofensivo o amenazante.',
  INCORRECT_CATEGORY: 'La categoría no es la suya: si ofrece o anuncia algo, es de marketing.',
  TAG_CONTENT_MISMATCH: 'La categoría o el idioma no casan con lo que dice el texto.',
  INVALID_FORMAT: 'El formato no vale: mira los huecos y que el texto sea bastante más largo que ellos.',
  PROMOTIONAL: 'Es promocional y no está puesta como marketing.',
  SCAM: 'Meta cree que puede ser un engaño (por ejemplo, porque pide datos o dinero).',
}
/** El porqué de un rechazo, en palabras. */
export function motivoPlantilla(razon: unknown, consejo?: unknown): string | null {
  const r = String(razon ?? '').toUpperCase()
  if (!r || r === 'NONE' || r === 'NULL') return typeof consejo === 'string' && consejo ? consejo : null
  return [MOTIVOS[r] ?? `Meta dice: ${r}.`, typeof consejo === 'string' ? consejo : null].filter(Boolean).join(' ')
}

export interface AvisoPlantilla { waba: string; meta_id: string; estado: EstadoPlantilla; motivo: string | null }

/** Los avisos message_template_status_update: qué plantilla ha cambiado de estado. */
export function leerAvisoPlantillas(cuerpo: unknown): AvisoPlantilla[] {
  const c = cuerpo as Record<string, any> | null
  if (!c || c.object !== 'whatsapp_business_account' || !Array.isArray(c.entry)) return []
  const out: AvisoPlantilla[] = []
  for (const e of c.entry) for (const ch of Array.isArray(e?.changes) ? e.changes : []) {
    if (ch?.field !== 'message_template_status_update') continue
    const v = ch.value ?? {}
    const estado = estadoPlantilla(v.event)
    if (!estado || !v.message_template_id || !e?.id) continue
    out.push({ waba: String(e.id), meta_id: String(v.message_template_id), estado, motivo: estado === 'aprobada' ? null : motivoPlantilla(v.reason, v.rejection_info?.recommendation) })
  }
  return out
}

export const VENTANA_MS = 24 * 3600_000

/** Dentro de las 24 h desde el último mensaje del cliente se puede escribir libre. */
export function ventanaAbierta(ultimaEntrada: string | null, ahora: number): boolean {
  if (!ultimaEntrada) return false
  const t = Date.parse(ultimaEntrada)
  return Number.isFinite(t) && ahora - t < VENTANA_MS
}

/** WAPL · «claves»: el nombre de cada hueco, si la plantilla los lleva con nombre ({{nombre}}); sin ellas, van por orden ({{1}}). */
export interface Plantilla { nombre: string; idioma?: string; variables?: string[]; claves?: string[] }

export type CuerpoEnvio = { ok: true; cuerpo: Record<string, unknown> } | { ok: false; texto: string }

/**
 * Lo que se manda a Meta. Con plantilla, siempre vale. Con texto libre, solo con la ventana abierta: fuera, Meta lo
 * rechaza (131047), así que no se intenta y se dice por qué en palabras.
 */
export function cuerpoDeEnvio(a: { para: string; texto?: string | null; plantilla?: Plantilla | null; ventana: boolean }): CuerpoEnvio {
  const base = { messaging_product: 'whatsapp', recipient_type: 'individual', to: a.para }
  if (a.plantilla?.nombre) {
    const vars = a.plantilla.variables ?? []
    return { ok: true, cuerpo: { ...base, type: 'template', template: { name: a.plantilla.nombre, language: { code: a.plantilla.idioma || 'es' },
      ...(vars.length ? { components: [{ type: 'body', parameters: vars.map((t, i) => ({ type: 'text', ...(a.plantilla?.claves?.[i] ? { parameter_name: a.plantilla.claves[i] } : {}), text: t })) }] } : {}) } } }
  }
  const texto = (a.texto ?? '').trim()
  if (!texto) return { ok: false, texto: 'El mensaje está vacío.' }
  if (texto.length > 4096) return { ok: false, texto: 'El mensaje pasa de 4.096 caracteres, el máximo de WhatsApp.' }
  if (!a.ventana) return { ok: false, texto: 'Han pasado más de 24 horas desde el último mensaje del cliente: WhatsApp solo deja mandar una plantilla aprobada.' }
  return { ok: true, cuerpo: { ...base, type: 'text', text: { preview_url: false, body: texto } } }
}

/** Errores de Meta que se arreglan solos esperando: límites de envío y caídas. Lo demás no mejora repitiendo. */
const REPETIBLES = new Set([1, 2, 4, 17, 80007, 130429, 131000, 131016, 131056, 133004])

/** Tras un intento fallido: repetir (true) o darlo por fallido. Sin respuesta (red caída) o 5xx/429 se repite. */
export function sePuedeRepetir(status: number | null, codigoMeta: number | null): boolean {
  if (status === null || status === 429 || status >= 500) return true
  return codigoMeta !== null && REPETIBLES.has(codigoMeta)
}

/** Esperas entre intentos de envío, en minutos. Después de la última, fallido y a la bandeja con el porqué. */
export const ESPERAS_ENVIO_MIN = [1, 2, 5, 15, 30, 60]

export function proximoIntentoEnvio(intentosHechos: number, ahora: number): number | null {
  const espera = ESPERAS_ENVIO_MIN[intentosHechos - 1]
  return espera === undefined ? null : ahora + espera * 60_000
}
