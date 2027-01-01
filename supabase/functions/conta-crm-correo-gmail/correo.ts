// supabase/functions/conta-crm-correo-gmail/correo.ts
//
// CW2 · El correo de cada persona en el CRM (Gmail), sin Deno: lo que se puede probar sin red
// (tests/unit/modules/conta/crm/correo.test.ts).
//
//   · Conectar: la página de Google con dos permisos (leer y enviar), con el alta de Sumied en el Google Workspace del
//     despacho (app interna: así leer el correo no pide la evaluación CASA). Credenciales en CRM_GMAIL_CLIENT_ID y
//     CRM_GMAIL_CLIENT_SECRET, distintas de las de «Envío de facturas» (que solo envía).
//   · Leer: de cada mensaje de Gmail sale lo que guarda el CRM (quién, a quién, asunto, cuándo, las primeras líneas) y
//     con qué direcciones se busca su ficha. Solo se guardan los mensajes de contactos que ya tienen ficha: el resto
//     del buzón no entra en Sumied.
//   · Enviar: la respuesta, en el mismo hilo (In-Reply-To y References), desde el buzón de quien la escribe.
//
// Lo de siempre de Gmail (base64, cabeceras, tipos de fallo) se reutiliza de _shared/gmail/gmail.ts sin cambiarlo.

import { base64url, cabecera, direccion, tipoDeFallo, type TipoFallo } from '../_shared/gmail/gmail.ts'

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export const PERMISO_LEER = 'https://www.googleapis.com/auth/gmail.readonly'
export const PERMISO_ENVIAR = 'https://www.googleapis.com/auth/gmail.send'
export const PERMISOS = [PERMISO_LEER, PERMISO_ENVIAR]
/** BOR1 · Crear borradores. Opcional: no entra en PERMISOS (sin él, el buzón se conecta igual). Ver borrador.ts. */
export const PERMISO_REDACTAR = 'https://www.googleapis.com/auth/gmail.compose'
const AUTORIZAR = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = 'https://oauth2.googleapis.com/token'
export const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me'

export const FALTA_ALTA_CRM =
  'Aún no se puede conectar el correo al CRM: falta dar de alta Sumied en el Google Workspace del despacho (una vez, en Google Cloud) y poner su id y su clave en CRM_GMAIL_CLIENT_ID y CRM_GMAIL_CLIENT_SECRET.'

/** Cuánto vale una autorización empezada (el «state»). */
export const MINUTOS_AUTORIZAR = 20
/** La primera vez que se conecta un buzón, cuánto correo de antes se trae (solo el de contactos con ficha). */
export const DIAS_PRIMERA_VEZ = 30
/** Cuántos mensajes nuevos se leen de un buzón en una vuelta; el resto, en la siguiente. */
export const MENSAJES_POR_VUELTA = 200
/** Sin historyId se listan los ids de los últimos DIAS_PRIMERA_VEZ días; por encima de esto no se pone al día (dejaría huecos). */
/** Cuánto vale el turno de un buzón (lo suelta solo si una ejecución se cae). */
export const SEGUNDOS_DE_TURNO = 150
/** Lo que se escribe en `sincro_error` cuando el cursor no avanza (más de una tanda de correos en el mismo segundo); la vuelta siguiente lee una tanda cinco veces mayor. */
/** Segundos de margen hacia atrás del cursor cuando Gmail entrega una tanda desordenada. */
/** Ventana de tiempo de la puesta al día (segundos), la más corta a la que baja, y cuántas se miran como mucho en una vuelta. */
export const VENTANA_SEG = 3 * 86400
export const VENTANA_MIN_SEG = 3600
export const MAX_VENTANAS = 12
export const MARGEN_DESORDEN = 6 * 3600
export const ATASCO = 'La lectura no avanza: hay más correos en el mismo segundo (o desordenados) que los de una vuelta. Se lee una tanda mayor.'

/**
 * De los registros del historial de Gmail (de más viejo a más nuevo), los que caben en una vuelta: siempre el primero
 * y, mientras no pasen del tope, los siguientes. `completo`: se han cogido todos.
 */
export function elegirRegistros<T extends { ids: string[] }>(registros: T[], tope: number): { registros: T[]; completo: boolean } {
  const cogidos: T[] = []
  let n = 0
  for (const r of registros) {
    if (cogidos.length && n + r.ids.length > tope) return { registros: cogidos, completo: false }
    cogidos.push(r); n += r.ids.length
  }
  return { registros: cogidos, completo: true }
}

/** El segundo (época) hasta el que está leída una tanda: el del correo más nuevo, menos uno (repetir uno no hace daño). Null si no hay fecha. */
export function segundoLeido(internalDatesMs: number[]): number | null {
  const fechas = internalDatesMs.filter((x) => Number.isFinite(x) && x > 0)
  return fechas.length ? Math.floor(Math.max(...fechas) / 1000) - 1 : null
}

export interface Credenciales { clientId: string; clave: string }

export function credenciales(id: string | null | undefined, clave: string | null | undefined): Credenciales | null {
  const i = String(id ?? '').trim(), c = String(clave ?? '').trim()
  return i && c ? { clientId: i, clave: c } : null
}

export class FalloCorreo extends Error {
  constructor(readonly tipo: TipoFallo, mensaje: string) { super(mensaje) }
}

/** La página de Google: entra la persona con su cuenta del despacho y acepta leer y enviar. */
export function paginaDeGoogle(c: Credenciales, vuelta: string, state: string, correo?: string | null, borradores = false): string {
  const q = new URLSearchParams({
    client_id: c.clientId, redirect_uri: vuelta, response_type: 'code', scope: (borradores ? [...PERMISOS, PERMISO_REDACTAR] : PERMISOS).join(' '),
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state,
  })
  if (correo) q.set('login_hint', correo)
  return `${AUTORIZAR}?${q.toString()}`
}

/** Google tiene que haber dado los dos permisos. Si falta alguno, la frase para la persona; si están, null. */
export function permisosBastan(scope: string | null | undefined): string | null {
  const p = String(scope ?? '').split(/\s+/).filter(Boolean)
  const faltan = PERMISOS.filter((x) => !p.includes(x))
  if (!faltan.length) return null
  return faltan.includes(PERMISO_LEER)
    ? 'En Google no se ha marcado «Ver tus mensajes de correo»: sin ese permiso el CRM no ve lo que te escriben tus contactos. Vuelve a conectar y márcalo.'
    : 'En Google no se ha marcado «Enviar correo en tu nombre»: sin ese permiso no se puede contestar desde el CRM. Vuelve a conectar y márcalo.'
}

interface RespuestaToken { access_token?: string; refresh_token?: string; scope?: string; error?: string }

async function aToken(f: Fetch, cuerpo: Record<string, string>): Promise<{ estado: number; r: RespuestaToken }> {
  const res = await f(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(cuerpo).toString() })
  return { estado: res.status, r: (await res.json().catch(() => ({}))) as RespuestaToken }
}

/** BOR1 · Un buzón compartido que ya es de una dirección solo se vuelve a autorizar con esa misma cuenta de Google:
 *  con otra, se cambiaría (o se borraría) el buzón que funcionaba. La frase para la persona, o null si vale. */
export function otraCuenta(compartido: boolean | null, correo: string | null, entrado: string): string | null {
  if (!compartido || !correo || entrado.trim().toLowerCase() === correo.trim().toLowerCase()) return null
  return `Has entrado en Google con ${entrado} y este buzón es ${correo}. No se ha cambiado nada: vuelve a intentarlo con ${correo}.`
}

export async function cambiarCodigo(f: Fetch, c: Credenciales, code: string, vuelta: string): Promise<{ renovacion: string; acceso: string; borradores: boolean }> {
  const { estado, r } = await aToken(f, { code, client_id: c.clientId, client_secret: c.clave, redirect_uri: vuelta, grant_type: 'authorization_code' })
  if (estado >= 400 || !r.access_token) {
    if (r.error === 'invalid_grant') throw new FalloCorreo('permiso', 'El permiso de Google ya se usó o ha caducado. Vuelve a conectar.')
    if (r.error === 'invalid_client') throw new FalloCorreo('otro', 'Google no reconoce el alta de Sumied en el Workspace (CRM_GMAIL_CLIENT_ID o su clave no valen).')
    throw new FalloCorreo('otro', `Google no ha dado el permiso (${r.error ?? `HTTP ${estado}`}).`)
  }
  const mal = permisosBastan(r.scope)
  if (mal) throw new FalloCorreo('permiso', mal)
  if (!r.refresh_token) throw new FalloCorreo('permiso', 'Google no ha dado el permiso que dura. Vuelve a conectar.')
  return { renovacion: r.refresh_token, acceso: r.access_token, borradores: String(r.scope ?? '').split(/\s+/).includes(PERMISO_REDACTAR) }
}

export async function acceso(f: Fetch, c: Credenciales, renovacion: string): Promise<string> {
  const { estado, r } = await aToken(f, { refresh_token: renovacion, client_id: c.clientId, client_secret: c.clave, grant_type: 'refresh_token' })
  if (r.access_token && estado < 400) return r.access_token
  if (r.error === 'invalid_grant' || r.error === 'unauthorized_client') {
    throw new FalloCorreo('permiso', 'Google ya no deja al CRM usar este correo (se quitó el permiso o caducó). Vuelve a conectar tu correo.')
  }
  throw new FalloCorreo('otro', `Google no ha contestado bien (${r.error ?? `HTTP ${estado}`}).`)
}

/** Una llamada a la API de Gmail con su fallo tipificado. */
export async function gmail<T>(f: Fetch, token: string, ruta: string, init?: RequestInit): Promise<T> {
  const res = await f(`${GMAIL}${ruta}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) } })
  const cuerpo = await res.json().catch(() => null)
  if (res.ok) return cuerpo as T
  const tipo = res.status === 404 ? 'otro' : tipoDeFallo(res.status, cuerpo)
  const e = new FalloCorreo(tipo, (cuerpo as { error?: { message?: string } } | null)?.error?.message ?? `HTTP ${res.status}`)
  ;(e as FalloCorreo & { estado?: number }).estado = res.status
  throw e
}

// ── Leer ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const CORREO = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g

/** Las direcciones de una cabecera (From, To, Cc), en minúsculas y sin repetir. */
export function direcciones(h: string | null | undefined): string[] {
  const vistas = new Set<string>()
  for (const m of String(h ?? '').matchAll(CORREO)) vistas.add(m[0].toLowerCase())
  return [...vistas]
}

export interface ParteGmail {
  partId?: string; mimeType?: string; filename?: string
  headers?: { name: string; value: string }[]
  body?: { size?: number; data?: string; attachmentId?: string }
  parts?: ParteGmail[]
}
export interface MensajeGmail {
  id: string; threadId?: string; snippet?: string; internalDate?: string; labelIds?: string[]
  payload?: ParteGmail
}

export interface MensajeCrm {
  /** El Message-ID de la cabecera (sin <>): el mismo correo en dos buzones del despacho se guarda una vez. */
  id: string
  gmail_id: string
  hilo: string | null
  direccion: 'entrada' | 'salida'
  de: string | null
  para: string[]
  asunto: string
  texto: string
  ts: string
  /** Con qué direcciones se busca la ficha: quien escribe (entrada) o a quién se escribe (salida). */
  contactos: string[]
  /** El nombre con el que firma quien escribe (de la cabecera From), si lo trae. */
  nombre: string | null
  /** Las direcciones del despacho por las que pasó: a las que escribió el contacto (las nuestras primero) o desde la
   *  que salió. La primera con regla en el buzón decide el responsable y desde dónde se contesta (CW4). */
  nuestras: string[]
  /** Boletín, aviso automático o promoción: nunca crea un prospecto (CW4). */
  masivo: boolean
  /** Lo que hace falta para contestar en el mismo hilo. */
  referencias: string | null
  /** CW6 · Las etiquetas del usuario en ese Gmail, por su nombre (las de sistema, INBOX, SENT…, no). */
  etiquetas: string[]
  /** CW6 · Trae adjuntos (multipart/mixed). Cuáles, se ve al abrirlo. */
  adjuntos: boolean
}

const FUERA = ['DRAFT', 'SPAM', 'TRASH', 'CHAT']
/** Las cabeceras que pide la lectura (format=metadata). */
export const CABECERAS = ['From', 'To', 'Cc', 'Delivered-To', 'Subject', 'Date', 'Message-ID', 'References',
  'List-Unsubscribe', 'List-Id', 'Precedence', 'Auto-Submitted', 'Content-Type']
const CATEGORIAS_MASIVAS = ['CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL', 'CATEGORY_UPDATES', 'CATEGORY_FORUMS']
const REMITENTE_AUTOMATICO = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?|notificaciones|notifications?|alertas?|newsletters?|boletin|info-noreply)([+._-]|@)/i
/** CW5 · «noreply» en cualquier sitio de la parte de antes de la @ (workspace-noreply@, avisos.no-reply@…). */
const NO_CONTESTAR = /(no-?reply|do-?not-?reply)[^@]*@/i

/** El nombre de una cabecera From («Ana Pérez» <ana@…>), sin comillas. Null si solo trae la dirección. */
export function nombreDe(h: string | null | undefined): string | null {
  const t = String(h ?? '').replace(/<[^>]*>/g, '').replace(CORREO, '').replace(/["']/g, '').trim()
  return t ? t.slice(0, 200) : null
}

/** ¿Es un correo masivo o automático? (listas, boletines, avisos, promociones). */
export function esMasivo(labels: string[], h: (n: string) => string | null, de: string | null): boolean {
  if (labels.some((l) => CATEGORIAS_MASIVAS.includes(l))) return true
  if (h('List-Unsubscribe') || h('List-Id')) return true
  if (/^(bulk|list|junk)$/i.test((h('Precedence') ?? '').trim())) return true
  const auto = (h('Auto-Submitted') ?? '').trim().toLowerCase()
  if (auto && auto !== 'no') return true
  return de != null && (REMITENTE_AUTOMATICO.test(de) || NO_CONTESTAR.test(de))
}

/** Un mensaje de Gmail, como lo guarda el CRM. Null: borrador, spam, papelera o chat, que no entran. */
export function leerMensaje(m: MensajeGmail, miCorreo: string, otrosMios: string[] = [], nombresEtiquetas: Map<string, string> = new Map()): MensajeCrm | null {
  if ((m.labelIds ?? []).some((l) => FUERA.includes(l))) return null
  const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n.toLowerCase())?.value ?? null
  const mios = new Set([miCorreo, ...otrosMios].map((x) => x.toLowerCase()))
  const de = direcciones(h('From'))[0] ?? null
  const para = [...direcciones(h('To')), ...direcciones(h('Cc'))]
  const salida = (de != null && mios.has(de)) || (m.labelIds ?? []).includes('SENT')
  const contactos = salida ? para.filter((x) => !mios.has(x)) : (de && !mios.has(de) ? [de] : [])
  const entregado = direcciones(h('Delivered-To'))
  const nuestras = salida
    ? (de ? [de] : [])
    : [...new Set([...para.filter((x) => mios.has(x)), ...entregado, ...para.filter((x) => x !== de)])]
  const rfc = String(h('Message-ID') ?? h('Message-Id') ?? '').trim().replace(/^<|>$/g, '')
  const ms = Number(m.internalDate)
  const ts = Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : new Date(Date.parse(h('Date') ?? '') || 0).toISOString()
  const refs = [h('References'), rfc ? `<${rfc}>` : null].filter(Boolean).join(' ').trim()
  return {
    id: rfc || `gmail:${miCorreo.toLowerCase()}:${m.id}`,
    gmail_id: m.id, hilo: m.threadId ?? null,
    direccion: salida ? 'salida' : 'entrada',
    de, para, asunto: (h('Subject') ?? '').slice(0, 500),
    texto: desentidades(m.snippet ?? '').slice(0, 2000), ts, contactos,
    nombre: salida ? null : nombreDe(h('From')), nuestras, masivo: esMasivo(m.labelIds ?? [], h, de),
    referencias: refs ? refs.slice(-1900) : null,
    etiquetas: etiquetasDe(m.labelIds ?? [], nombresEtiquetas),
    adjuntos: /^multipart\/mixed/i.test(m.payload?.mimeType || h('Content-Type') || ''),
  }
}

/** CW6 · Las etiquetas del usuario por su nombre (Label_12 → «altas@»), sin las de sistema. Ordenadas. */
export function etiquetasDe(ids: string[], nombres: Map<string, string>): string[] {
  return [...new Set(ids.filter((i) => i.startsWith('Label_')).map((i) => nombres.get(i)).filter((x): x is string => !!x))].sort()
}

// ── Abrir un correo (CW6) ──────────────────────────────────────────────────────────────────────────────────────────
// El cuerpo y los adjuntos no se guardan en Sumied: se piden a Gmail al abrir el correo (format=full).

export interface Adjunto { id: string; nombre: string; tipo: string; tamano: number; enLinea: string | null }
export interface CorreoAbierto {
  html: string | null; texto: string | null; adjuntos: Adjunto[]
  de: string | null; para: string | null; cc: string | null; fecha: string | null; asunto: string | null
}

/** De base64url (lo que da Gmail) a texto UTF-8. */
export function deBase64url(b: string): string {
  const bin = atob(b.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, ''))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

/** El cuerpo de un mensaje completo: el html (o el texto, si no trae html) y la lista de adjuntos. */
export function abrirMensaje(m: MensajeGmail): CorreoAbierto {
  let html: string | null = null, texto: string | null = null
  const adjuntos: Adjunto[] = []
  const recorrer = (p: ParteGmail | undefined) => {
    if (!p) return
    const tipo = (p.mimeType ?? '').toLowerCase()
    const cab = (n: string) => p.headers?.find((h) => h.name.toLowerCase() === n)?.value ?? null
    const cid = (cab('content-id') ?? '').replace(/^<|>$/g, '').trim() || null
    if (p.body?.attachmentId && (p.filename || cid)) {
      const enLinea = /^inline/i.test(cab('content-disposition') ?? '') || (!p.filename && !!cid) ? cid : null
      adjuntos.push({ id: p.body.attachmentId, nombre: p.filename || cid || 'adjunto', tipo: tipo || 'application/octet-stream', tamano: p.body.size ?? 0, enLinea })
      return
    }
    if (p.parts?.length) { p.parts.forEach(recorrer); return }
    if (!p.body?.data) return
    if (tipo === 'text/html' && html == null) html = deBase64url(p.body.data)
    else if (tipo === 'text/plain' && texto == null) texto = deBase64url(p.body.data)
  }
  recorrer(m.payload)
  const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n.toLowerCase())?.value ?? null
  return { html, texto, adjuntos, de: h('From'), para: h('To'), cc: h('Cc'), fecha: h('Date'), asunto: h('Subject') }
}

// ── Reglas desde las etiquetas (CW6) ───────────────────────────────────────────────────────────────────────────────

export interface Muestra { etiqueta: string; direcciones: string[][] }
export interface ReglaPropuesta { etiqueta: string; direccion: string; mensajes: number; de: number }

/** Para cada etiqueta, la dirección del despacho a la que se escribió en la mayoría de sus correos (≥ 60 %). Si el
 *  nombre de la etiqueta ya es una dirección (o su parte de antes de la @) del despacho, gana esa. */
export function proponerReglas(muestras: Muestra[], dominios: string[]): ReglaPropuesta[] {
  const nuestro = (d: string) => dominios.some((x) => d.endsWith(`@${x}`))
  const fuera: ReglaPropuesta[] = []
  for (const m of muestras) {
    const cuenta = new Map<string, number>()
    for (const ds of m.direcciones) for (const d of new Set(ds.filter(nuestro))) cuenta.set(d, (cuenta.get(d) ?? 0) + 1)
    const nombre = m.etiqueta.trim().toLowerCase()
    const porNombre = [...cuenta.keys()].find((d) => d === nombre || d.split('@')[0] === nombre.replace(/@.*$/, ''))
      ?? (nombre.includes('@') && nuestro(nombre) ? nombre : null)
    const [mejor, veces] = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0]
    const direccion = porNombre ?? (mejor && m.direcciones.length && veces / m.direcciones.length >= 0.6 ? mejor : null)
    if (direccion) fuera.push({ etiqueta: m.etiqueta, direccion, mensajes: cuenta.get(direccion) ?? 0, de: m.direcciones.length })
  }
  return fuera
}

function desentidades(s: string): string {
  return s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

// ── Enviar ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export function asuntoRespuesta(asunto: string | null | undefined): string {
  const a = String(asunto ?? '').trim()
  if (!a) return '(sin asunto)'
  return /^(re|rv|fw|fwd):/i.test(a) ? a : `Re: ${a}`
}

export interface CorreoCrm {
  desde: string; desdeNombre: string | null; para: string; asunto: string; texto: string
  /** El Message-ID (sin <>) del mensaje al que se contesta, y la cadena de References. */
  enRespuestaA: string | null; referencias: string | null
  /** La clave del mensaje en el CRM: va en el Message-ID (el mismo envío no sale dos veces con dos ids). */
  clave: string
  /** CRM P4 · Las copias (Cc) y las copias ocultas (Bcc). Gmail quita el Bcc del correo y lo entrega igual. */
  cc?: string[] | null; cco?: string[] | null
}

/** CRM P4 · Una lista de direcciones para una cabecera: solo las que tienen forma de correo, sin repetir. */
export function listaDirecciones(xs: string[] | null | undefined): string {
  const vistas = new Set<string>()
  for (const x of xs ?? []) {
    const d = x.trim().toLowerCase()
    if (/^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$/.test(d)) vistas.add(d)
  }
  return [...vistas].join(', ')
}

const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const utf8b64 = (s: string) => base64url(s).replace(/-/g, '+').replace(/_/g, '/')

/** El correo en RFC 2822: texto y html, en el hilo de lo que se contesta. */
export function correoEntero(c: CorreoCrm): string {
  const limite = `=_sumied_crm_${c.clave.replace(/[^A-Za-z0-9]/g, '')}`
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5">${c.texto.split(/\n{2,}/).map((p) => `<p>${escapar(p).replace(/\n/g, '<br />')}</p>`).join('')}</div>`
  const enLineas = (s: string) => s.replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '')
  const pad = (s: string) => s + '='.repeat((4 - (s.length % 4)) % 4)
  return [
    `From: ${direccion(c.desdeNombre, c.desde)}`,
    `To: ${c.para}`,
    ...(listaDirecciones(c.cc) ? [`Cc: ${listaDirecciones(c.cc)}`] : []),
    ...(listaDirecciones(c.cco) ? [`Bcc: ${listaDirecciones(c.cco)}`] : []),
    `Subject: ${cabecera(c.asunto)}`,
    `Message-ID: <crm-${c.clave}@sumied.com>`,
    ...(c.enRespuestaA ? [`In-Reply-To: <${c.enRespuestaA}>`] : []),
    ...(c.referencias ? [`References: ${c.referencias}`] : c.enRespuestaA ? [`References: <${c.enRespuestaA}>`] : []),
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${limite}"`, '',
    `--${limite}`, 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', enLineas(pad(utf8b64(c.texto))),
    `--${limite}`, 'Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', enLineas(pad(utf8b64(html))),
    `--${limite}--`, '',
  ].join('\r\n')
}

/** Lo que se repite: un límite de Gmail o un fallo de red/servidor. Un permiso retirado, no (hay que reconectar). */
export function sePuedeRepetir(tipo: TipoFallo): boolean {
  return tipo !== 'permiso'
}

export const ESPERAS_ENVIO_MIN = [1, 5, 15, 60, 180]

export function proximoIntento(intentos: number, ahora: Date): Date | null {
  const m = ESPERAS_ENVIO_MIN[intentos]
  return m == null ? null : new Date(ahora.getTime() + m * 60_000)
}

export { base64url }

/**
 * Lo que toca leer en esta vuelta, de lo más viejo a lo más nuevo, y con qué se marca lo leído.
 *  · `hasta`: el historyId de ANTES de empezar a listar (lo que llegue mientras tanto entra en la vuelta siguiente).
 *  · `completo`: lo que se lista cabe en esta vuelta. Solo entonces se guarda `hasta` como punto del buzón.
 *  · Si no cabe, se trabaja de lo más viejo a lo más nuevo y se deja un punto: `siguiente` (historyId del último
 *    registro leído) o, sin historyId, el cursor (el segundo del último correo leído, en la vuelta).
 */
export interface Tanda { ids: string[]; quedan: number; hasta: string | null; completo: boolean; siguiente: string | null; caducado: boolean
  /** Sin historyId: hasta qué segundo se ha mirado ya (ventanas de tiempo). null si la tanda no acabó una ventana. */ finVentana?: number | null }

export async function idsNuevos(fetchFn: typeof fetch, token: string, historyId: string | null, cursor: number | null = null, tamano: number = MENSAJES_POR_VUELTA): Promise<Tanda> {
  const perfil = await gmail<{ historyId?: string }>(fetchFn, token, '/profile')
  const hasta = perfil.historyId ?? null
  let caducado = false
  if (historyId) {
    try {
      const registros: { id: string; ids: string[] }[] = []
      let pagina: string | undefined
      let total = 0
      do {
        const q = new URLSearchParams({ startHistoryId: historyId, historyTypes: 'messageAdded', maxResults: '500', ...(pagina ? { pageToken: pagina } : {}) })
        const r = await gmail<{ history?: { id?: string; messagesAdded?: { message: { id: string } }[] }[]; nextPageToken?: string }>(fetchFn, token, `/history?${q}`)
        for (const h of r.history ?? []) {
          const ids = (h.messagesAdded ?? []).map((a) => a.message.id)
          registros.push({ id: h.id ?? '', ids }); total += ids.length
        }
        pagina = r.nextPageToken
      } while (pagina && total < tamano * 5)
      const elegidos = elegirRegistros(registros, tamano)
      const ids = [...new Set(elegidos.registros.flatMap((x) => x.ids))]
      // Si se han leído todos los registros y no había más páginas, el punto es el de antes de empezar; si no, el del último leído.
      const completo = elegidos.completo && !pagina
      const siguiente = completo ? null : (elegidos.registros.at(-1)?.id || null)
      return { ids, quedan: completo ? 0 : Math.max(1, total - ids.length), hasta, completo, siguiente, caducado: false }
    } catch (e) {
      // 404: Gmail ya no guarda ese punto (más de una semana sin leer). Se vuelve a la lectura de 30 días, con su cursor.
      if (!(e instanceof FalloCorreo && (e as FalloCorreo & { estado?: number }).estado === 404)) throw e
    }
    cursor = null
    caducado = true
  }
  // Sin historyId (la primera vez o si caducó): los últimos DIAS_PRIMERA_VEZ días, POR VENTANAS de tiempo, de lo más viejo a lo más nuevo.
  // Cada ventana se lista entera (after:/before:), así el cursor avanza por el tiempo que se ha mirado y no por la fecha de lo leído:
  // no depende del orden de Gmail, una ventana sin correo también avanza y cada vuelta lista poco.
  const ahora = Math.floor(Date.now() / 1000)
  let inicio = cursor ?? ahora - DIAS_PRIMERA_VEZ * 86400
  let ventana = VENTANA_SEG
  const acumulados: string[] = []
  let alDia = false
  for (let n = 0; n < MAX_VENTANAS && !alDia; n++) {
    const fin = inicio + ventana
    const ultima = fin > ahora
    const ids: string[] = []
    let pagina: string | undefined
    do {
      const q = new URLSearchParams({
        q: `-in:chats -in:drafts after:${inicio - 1}${ultima ? '' : ` before:${fin}`}`, maxResults: '500', ...(pagina ? { pageToken: pagina } : {}),
      })
      const r = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>(fetchFn, token, `/messages?${q}`)
      for (const m of r.messages ?? []) ids.push(m.id)
      pagina = r.nextPageToken
    } while (pagina && ids.length <= tamano * 5)
    const viejoAlNuevo = [...new Set(ids)].reverse() // Gmail los da del más nuevo al más viejo
    if (acumulados.length + viejoAlNuevo.length <= tamano) {
      acumulados.push(...viejoAlNuevo); inicio = ultima ? ahora : fin; alDia = ultima
      continue
    }
    if (acumulados.length > 0) break // esta ventana no cabe junto a lo ya reunido: se lee en la vuelta siguiente
    if (ventana > VENTANA_MIN_SEG) { ventana = Math.max(VENTANA_MIN_SEG, Math.floor(ventana / 2)); n--; continue } // más correos que una tanda: ventana más corta
    // Una ventana mínima con más correos que una tanda (y aun la tanda grande): se lee lo más viejo de ella y el punto sale de la fecha de lo leído.
    const ids2 = viejoAlNuevo.slice(0, tamano)
    return { ids: ids2, quedan: viejoAlNuevo.length - ids2.length, hasta, completo: false, siguiente: null, caducado, finVentana: null }
  }
  return { ids: acumulados, quedan: alDia ? 0 : 1, hasta, completo: alDia, siguiente: null, caducado, finVentana: alDia ? null : inicio }
}


/** Lo que el buzón guarda de su punto de lectura antes de cada vuelta (las columnas de conta_crm_canal_buzon). */
export interface PuntoBuzon { history_id: string | null; sincro_cursor: number | null; sincro_hasta: string | null }

/**
 * Las columnas que se guardan al acabar una vuelta, y si la lectura está atascada (no avanza).
 *  · Completa: el punto es el historyId de ANTES de empezar la puesta al día (`sincro_hasta`; sin ella, el de esta vuelta); se borran cursor y marca.
 *  · A medias con historial: el id del último registro leído.
 *  · A medias sin historial (o con el historial caducado): el cursor avanza al segundo del correo más nuevo leído, y se guarda UNA vez el
 *    historyId de la primera vuelta (`sincro_hasta`), que es con el que se acaba: así entra también lo que llega o se importa durante la puesta al día.
 */
export function siguientePunto(bz: PuntoBuzon, t: Tanda, fechasMs: number[]): { campos: Partial<PuntoBuzon>; atascado: boolean } {
  const enHistorial = bz.history_id != null && !t.caducado
  if (t.completo) {
    const hasta = (enHistorial ? null : bz.sincro_hasta) ?? t.hasta ?? bz.history_id
    return { campos: { history_id: hasta, sincro_cursor: null, sincro_hasta: null }, atascado: false }
  }
  if (enHistorial) return { campos: t.siguiente ? { history_id: t.siguiente } : {}, atascado: !t.siguiente }
  const base = t.caducado ? null : bz.sincro_cursor
  const marca = t.caducado ? t.hasta : (bz.sincro_hasta ?? t.hasta)
  // Por ventanas de tiempo: el cursor es lo ya mirado, no depende de las fechas de lo leído.
  if (t.finVentana != null) return { campos: { ...(t.caducado ? { history_id: null } : {}), sincro_hasta: marca, sincro_cursor: t.finVentana }, atascado: false }
  const cursor = segundoLeido(fechasMs)
  // Si Gmail no entregó la tanda por fecha creciente (correo importado), no se sabe qué hay por debajo del mayor: no se avanza (se lee una tanda mayor hasta terminar).
  // Con desorden se avanza con un margen hacia atrás (MARGEN_DESORDEN): lo leído de más lo descarta apuntar (idempotente) y siempre hay progreso si la tanda abarca más que el margen.
  const enOrden = fechasMs.every((f, i) => i === 0 || !(f < fechasMs[i - 1]))
  const punto = cursor != null && !enOrden ? cursor - MARGEN_DESORDEN : cursor
  const avanza = punto != null && punto > (base ?? 0)
  return {
    campos: { ...(t.caducado ? { history_id: null } : {}), sincro_hasta: marca, sincro_cursor: avanza ? punto : base },
    atascado: !avanza,
  }
}
