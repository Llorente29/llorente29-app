// supabase/functions/_shared/gmail/gmail.ts
//
// R23s · ENVIAR LAS FACTURAS DESDE EL GMAIL DE LA EMPRESA. Lo que se habla con Google, sin Deno: la red llega como
// `fetch`, para que las unitarias lo prueben con un Google simulado (tests/unit/modules/conta/r23s/gmail.test.ts).
//
//   · UN SOLO PERMISO: enviar correo (gmail.send). Ni leer el correo, ni la configuración, ni la dirección de la cuenta.
//     Si Google devuelve el permiso con otro más, o sin el de enviar, no se guarda nada y se dice.
//   · El permiso que dura (el de renovación) lo guarda quien llama, en el Vault. Aquí solo se usa y se tira.
//   · El correo va entero (RFC 2822) a users.messages.send: el texto, la versión HTML y el PDF guardado al emitir como
//     adjunto, con sus mismos bytes. Lleva la clave de idempotencia del envío en el Message-ID.
//   · Lo que contesta Google, en tres casos: el permiso ya no vale (hay que volver a conectar), Gmail ha puesto un
//     límite (se para y se sigue después) u otra cosa (se dice tal cual).
//
// En ningún registro va un token, el id de Sumied en Google ni su clave.

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

/** El único permiso que pide Sumied: enviar correo en nombre de la cuenta. */
export const PERMISO_ENVIAR = 'https://www.googleapis.com/auth/gmail.send'
const AUTORIZAR = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = 'https://oauth2.googleapis.com/token'
const REVOCAR = 'https://oauth2.googleapis.com/revoke'
const ENVIAR = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'

/** Lo que dice la pantalla mientras Julio no haya dado de alta Sumied en Google. */
export const FALTA_ALTA_EN_GOOGLE =
  'Aún no se puede conectar: falta dar de alta Sumied en Google (lo hace Julio una vez, en Google Cloud, y pega su id y su clave en los secretos del servidor).'

export interface CredencialesGoogle { clientId: string; clave: string }

/** Las credenciales de Sumied en Google (GOOGLE_GMAIL_CLIENT_ID y GOOGLE_GMAIL_CLIENT_SECRET), o null si falta alguna. */
export function credencialesGoogle(id: string | null | undefined, clave: string | null | undefined): CredencialesGoogle | null {
  const i = String(id ?? '').trim(), c = String(clave ?? '').trim()
  return i && c ? { clientId: i, clave: c } : null
}

export type TipoFallo = 'permiso' | 'limite' | 'otro'

/** Lo que sale mal hablando con Google, con su tipo: «permiso» (volver a conectar), «limite» (seguir después) u «otro». `pasajero`: Google no contesta ahora. */
export class FalloGmail extends Error {
  constructor(readonly tipo: TipoFallo, mensaje: string, readonly pasajero = false) { super(mensaje) }
}

/** La página de Google donde la persona entra con su cuenta y acepta enviar correo. */
export function paginaDeGoogle(c: CredencialesGoogle, vuelta: string, state: string): string {
  const q = new URLSearchParams({
    client_id: c.clientId, redirect_uri: vuelta, response_type: 'code', scope: PERMISO_ENVIAR,
    // offline: para que Google dé el permiso que dura; consent: para que lo dé también la segunda vez.
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state,
  })
  return `${AUTORIZAR}?${q.toString()}`
}

interface RespuestaToken { access_token?: string; refresh_token?: string; scope?: string; error?: string; error_description?: string }

async function aToken(f: Fetch, cuerpo: Record<string, string>): Promise<{ estado: number; r: RespuestaToken }> {
  const res = await f(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(cuerpo).toString() })
  return { estado: res.status, r: (await res.json().catch(() => ({}))) as RespuestaToken }
}

/** Comprueba que Google ha dado justo el permiso de enviar, y ninguno más. */
export function permisoJusto(scope: string | null | undefined): string | null {
  const p = String(scope ?? '').split(/\s+/).filter(Boolean)
  if (!p.includes(PERMISO_ENVIAR)) return 'En Google no se ha marcado «Enviar correo electrónico en tu nombre»: sin ese permiso Sumied no puede enviar. Vuelve a pulsar «Conectar con Google» y márcalo.'
  const otros = p.filter((x) => x !== PERMISO_ENVIAR)
  if (otros.length) return 'Google ha dado a Sumied más permisos de los que pide (solo pide enviar correo): no se ha guardado nada. Vuelve a conectar.'
  return null
}

/** Cambia el código de la vuelta por el permiso que dura. */
export async function cambiarCodigo(f: Fetch, c: CredencialesGoogle, code: string, vuelta: string): Promise<{ renovacion: string; acceso: string }> {
  const { estado, r } = await aToken(f, { code, client_id: c.clientId, client_secret: c.clave, redirect_uri: vuelta, grant_type: 'authorization_code' })
  if (estado >= 400 || !r.access_token) {
    if (r.error === 'invalid_grant') throw new FalloGmail('permiso', 'El permiso de Google ya se usó o ha caducado. Vuelve a pulsar «Conectar con Google».')
    if (r.error === 'invalid_client') throw new FalloGmail('otro', 'Google no reconoce el alta de Sumied (el id o la clave de Sumied en Google no valen). Lo tiene que revisar Julio.')
    throw new FalloGmail('otro', `Google no ha dado el permiso (${r.error ?? `HTTP ${estado}`}).`)
  }
  const mal = permisoJusto(r.scope)
  if (mal) throw new FalloGmail('permiso', mal)
  if (!r.refresh_token) throw new FalloGmail('permiso', 'Google no ha dado el permiso para enviar más adelante. Vuelve a pulsar «Conectar con Google».')
  return { renovacion: r.refresh_token, acceso: r.access_token }
}

/** Un permiso de un rato, con el que dura. Si Google ya no lo acepta (retirado o caducado), FalloGmail «permiso». */
export async function accesoGmail(f: Fetch, c: CredencialesGoogle, renovacion: string): Promise<string> {
  const { estado, r } = await aToken(f, { refresh_token: renovacion, client_id: c.clientId, client_secret: c.clave, grant_type: 'refresh_token' })
  if (r.access_token && estado < 400) return r.access_token
  if (r.error === 'invalid_grant' || r.error === 'unauthorized_client') {
    throw new FalloGmail('permiso', 'Google ya no deja a Sumied enviar desde este Gmail (se ha quitado el permiso o ha caducado). Hay que volver a conectar en Ajustes.')
  }
  if (r.error === 'invalid_client') throw new FalloGmail('otro', 'Google no reconoce el alta de Sumied (el id o la clave de Sumied en Google no valen). Lo tiene que revisar Julio.')
  throw new FalloGmail('otro', `Google no ha contestado bien (${r.error ?? `HTTP ${estado}`}).`, estado >= 500 || estado === 429)
}

/** Al desconectar: se le dice a Google que el permiso ya no vale. Si no contesta, en Sumied se borra igual. */
export async function revocar(f: Fetch, renovacion: string): Promise<boolean> {
  try {
    const res = await f(REVOCAR, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: renovacion }).toString() })
    return res.ok
  } catch { return false }
}

// ── El correo entero ──────────────────────────────────────────────────────────

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Base64 de unos bytes (sin btoa: igual en Deno, en Node y en el navegador). */
export function base64Bytes(b: Uint8Array): string {
  let s = ''
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0)
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=')
  }
  return s
}
const utf8 = (s: string) => new TextEncoder().encode(s)
const enLineas = (s: string) => s.replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '')
/** Lo más largo de un nombre visible de remitente (A16: lo mismo que deja guardar la base). */
export const NOMBRE_REMITENTE_MAX = 70
// eslint-disable-next-line no-control-regex -- se buscan justo los caracteres de control (CR, LF…), que no pueden ir en una cabecera
const CONTROL = /[\x00-\x1f\x7f]+/g

/** Una cabecera con acentos: =?UTF-8?B?…?= (solo si hace falta). RFC 2047: cada trozo codificado, de 75 caracteres como
 *  mucho, sin partir una letra; si hacen falta varios, van en líneas plegadas (CRLF + espacio), que el lector junta sin
 *  espacio entre ellos. */
export function cabecera(s: string): string {
  const limpio = s.replace(CONTROL, ' ').trim()
  if (/^[\x20-\x7e]*$/.test(limpio)) return limpio
  const trozos: string[] = []
  let bytes: number[] = []
  for (const letra of Array.from(limpio)) {
    const b = Array.from(utf8(letra))
    // 45 bytes son 60 de base64: «=?UTF-8?B?» + 60 + «?=» = 72.
    if (bytes.length + b.length > 45) { trozos.push(`=?UTF-8?B?${base64Bytes(Uint8Array.from(bytes))}?=`); bytes = [] }
    bytes.push(...b)
  }
  if (bytes.length) trozos.push(`=?UTF-8?B?${base64Bytes(Uint8Array.from(bytes))}?=`)
  return trozos.join('\r\n ')
}
/** El nombre visible, limpio: sin caracteres de control (saltos de línea incluidos), sin espacios de más y con 70 letras
 *  como mucho. Vacío: null. */
export function nombreVisible(nombre: string | null | undefined): string | null {
  const n = Array.from(String(nombre ?? '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()).slice(0, NOMBRE_REMITENTE_MAX).join('').trim()
  return n || null
}
/** «Nombre» <correo>. Sin acentos, entre comillas (RFC 5322: una coma, un punto o unos paréntesis fuera de ellas
 *  partirían el nombre), con «\» y «"» escapados; con acentos, codificado (RFC 2047), que ya los lleva dentro. */
export function direccion(nombre: string | null | undefined, correo: string): string {
  const n = nombreVisible(nombre)
  if (!n) return correo
  return /^[\x20-\x7e]*$/.test(n) ? `"${n.replace(/[\\"]/g, '\\$&')}" <${correo}>` : `${cabecera(n)} <${correo}>`
}

export interface CorreoGmail {
  desde: string; desdeNombre: string | null; para: string; responderA: string | null
  asunto: string; texto: string; html: string
  adjunto: { nombre: string; bytes: Uint8Array } | null
  /** FP2g · Imágenes dentro del HTML (el logo del aviso de impagado): el HTML las nombra con «cid:<cid>». */
  imagenes?: { cid: string; tipo: string; bytes: Uint8Array }[]
  /** La clave de idempotencia del envío (r23i-<envío>): va en el Message-ID. */
  clave: string
}

/** El correo en RFC 2822, listo para users.messages.send (antes de pasarlo a base64url). */
export function correoEntero(c: CorreoGmail): string {
  const limite = `=_sumied_${c.clave.replace(/[^A-Za-z0-9]/g, '')}`
  const alt = `${limite}_alt`
  const cab = [
    `From: ${direccion(c.desdeNombre, c.desde)}`,
    `To: ${c.para}`,
    ...(c.responderA ? [`Reply-To: ${c.responderA}`] : []),
    `Subject: ${cabecera(c.asunto)}`,
    `Message-ID: <${c.clave}@sumied.com>`,
    'MIME-Version: 1.0',
  ]
  const alternativa = [
    `--${alt}`, 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', enLineas(base64Bytes(utf8(c.texto))),
    `--${alt}`, 'Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', enLineas(base64Bytes(utf8(c.html))),
    `--${alt}--`,
  ]
  // Cuerpo alternativo: texto y HTML; con imágenes dentro del HTML (FP2g, la firma), el HTML y sus imágenes van en
  // multipart/related. Con adjunto, todo eso va dentro de multipart/mixed junto al PDF.
  const rel = `${limite}_rel`
  const conImagenes = !!c.imagenes?.length
  const cuerpoAlt = !conImagenes ? alternativa : [
    `--${alt}`, 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', enLineas(base64Bytes(utf8(c.texto))),
    `--${alt}`, `Content-Type: multipart/related; boundary="${rel}"`, '',
    `--${rel}`, 'Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', enLineas(base64Bytes(utf8(c.html))),
    ...c.imagenes!.flatMap((i) => {
      const cid = i.cid.replace(/[^A-Za-z0-9._-]/g, '')
      return [`--${rel}`, `Content-Type: ${i.tipo.replace(/[^a-z0-9/+.-]/gi, '')}`, `Content-ID: <${cid}>`, `Content-Disposition: inline; filename="${cid}"`,
        'Content-Transfer-Encoding: base64', '', enLineas(base64Bytes(i.bytes))]
    }),
    `--${rel}--`,
    `--${alt}--`,
  ]
  if (!c.adjunto) return [...cab, `Content-Type: multipart/alternative; boundary="${alt}"`, '', ...cuerpoAlt, ''].join('\r\n')
  const nombre = c.adjunto.nombre.replace(/["\r\n]/g, '')
  return [
    ...cab, `Content-Type: multipart/mixed; boundary="${limite}"`, '',
    `--${limite}`, `Content-Type: multipart/alternative; boundary="${alt}"`, '', ...cuerpoAlt,
    `--${limite}`, `Content-Type: application/pdf; name="${nombre}"`, `Content-Disposition: attachment; filename="${nombre}"`,
    'Content-Transfer-Encoding: base64', '', enLineas(base64Bytes(c.adjunto.bytes)),
    `--${limite}--`, '',
  ].join('\r\n')
}

/** base64url sin relleno, como lo pide la API de Gmail en «raw». El correo entero ya es ASCII. */
export function base64url(s: string): string {
  return base64Bytes(utf8(s)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

interface ErrorGoogle { error?: { code?: number; message?: string; status?: string; errors?: { reason?: string; message?: string }[] } }

const LIMITE = ['rateLimitExceeded', 'userRateLimitExceeded', 'dailyLimitExceeded', 'quotaExceeded']

/** Qué ha pasado, por lo que contesta Gmail. */
export function tipoDeFallo(estado: number, cuerpo: ErrorGoogle | null): TipoFallo {
  const razones = (cuerpo?.error?.errors ?? []).map((e) => e.reason ?? '')
  if (estado === 429 || razones.some((r) => LIMITE.includes(r)) || /limit exceeded/i.test(cuerpo?.error?.message ?? '')) return 'limite'
  if (estado === 401 || razones.includes('insufficientPermissions') || (cuerpo?.error?.status === 'PERMISSION_DENIED' && /scope|permission/i.test(cuerpo?.error?.message ?? ''))) return 'permiso'
  return 'otro'
}

/** `pasajero`: Gmail no lo ha cogido ahora (503) y se puede volver a intentar. `dudoso`: otro error suyo (5xx), que no dice si ha salido. */
export type Enviado = { ok: true; id: string } | { ok: false; tipo: TipoFallo; porque: string; pasajero?: boolean; dudoso?: boolean }

/** Manda el correo por users.messages.send. Nunca reintenta: un límite se dice y se sigue después. */
export async function enviarPorGmail(f: Fetch, acceso: string, c: CorreoGmail): Promise<Enviado> {
  const res = await f(ENVIAR, {
    method: 'POST', headers: { Authorization: `Bearer ${acceso}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: base64url(correoEntero(c)) }),
  })
  const cuerpo = (await res.json().catch(() => null)) as ({ id?: string } & ErrorGoogle) | null
  if (res.ok && cuerpo?.id) return { ok: true, id: cuerpo.id }
  const tipo = tipoDeFallo(res.status, cuerpo)
  const porque = tipo === 'limite'
    ? 'Gmail ha puesto un límite de envíos a esta cuenta por ahora'
    : tipo === 'permiso'
      ? 'Google ya no deja a Sumied enviar desde este Gmail; hay que volver a conectar en Ajustes'
      : (cuerpo?.error?.message ?? `HTTP ${res.status}`)
  return { ok: false, tipo, porque, ...(tipo !== 'otro' || res.status < 500 ? {} : res.status === 503 ? { pasajero: true } : { dudoso: true }) }
}
