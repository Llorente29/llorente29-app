// supabase/functions/_shared/drive/escritor.ts
//
// GDR1 · ESCRIBIR EN GOOGLE DRIVE con el permiso de la cuenta del despacho (OAuth, el mismo alta de Sumied que el Gmail
// del CRM). Aquí solo el mundo: la red entra por `f` (fetch) para probarlo con dobles. Las reglas, en ./guardar.ts.
//
// Permiso: https://www.googleapis.com/auth/drive. Hace falta el completo (y no drive.file) porque se escribe en carpetas
// que ya existen y que Sumied no ha creado.

import type { Fetch } from './lector.ts'

export const PERMISO_DRIVE_ESCRIBIR = 'https://www.googleapis.com/auth/drive'
const AUTORIZAR = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = 'https://oauth2.googleapis.com/token'
const API = 'https://www.googleapis.com/drive/v3'
const SUBIDA = 'https://www.googleapis.com/upload/drive/v3/files'
export const CARPETA = 'application/vnd.google-apps.folder'

export class FalloEscritura extends Error {
  constructor(public tipo: 'permiso' | 'no_esta' | 'otro', mensaje: string) { super(mensaje) }
}
export interface Credenciales { clientId: string; clave: string }

export function paginaDeGoogle(c: Credenciales, vuelta: string, state: string, correo?: string | null): string {
  const q = new URLSearchParams({
    client_id: c.clientId, redirect_uri: vuelta, response_type: 'code', scope: PERMISO_DRIVE_ESCRIBIR,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state,
  })
  if (correo) q.set('login_hint', correo)
  return `${AUTORIZAR}?${q.toString()}`
}

interface RespuestaToken { access_token?: string; refresh_token?: string; scope?: string; error?: string }
async function aToken(f: Fetch, cuerpo: Record<string, string>) {
  const res = await conPlazo(f, TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(cuerpo).toString() })
  return { estado: res.status, r: (await res.json().catch(() => ({}))) as RespuestaToken }
}

export async function cambiarCodigo(f: Fetch, c: Credenciales, code: string, vuelta: string): Promise<{ renovacion: string; acceso: string }> {
  const { estado, r } = await aToken(f, { code, client_id: c.clientId, client_secret: c.clave, redirect_uri: vuelta, grant_type: 'authorization_code' })
  if (estado >= 400 || !r.access_token) {
    if (r.error === 'invalid_grant') throw new FalloEscritura('permiso', 'El permiso de Google ya se usó o ha caducado. Vuelve a conectar.')
    if (r.error === 'invalid_client') throw new FalloEscritura('otro', 'Google no reconoce el alta de Sumied en el Workspace (CRM_GMAIL_CLIENT_ID o su clave no valen).')
    throw new FalloEscritura('otro', `Google no ha dado el permiso (${r.error ?? `HTTP ${estado}`}).`)
  }
  if (!String(r.scope ?? '').split(/\s+/).includes(PERMISO_DRIVE_ESCRIBIR)) {
    throw new FalloEscritura('permiso', 'En Google no se ha marcado el permiso de Drive («Ver, editar, crear y borrar todos tus archivos de Google Drive»). Vuelve a conectar y márcalo.')
  }
  if (!r.refresh_token) throw new FalloEscritura('permiso', 'Google no ha dado el permiso que dura. Vuelve a conectar.')
  return { renovacion: r.refresh_token, acceso: r.access_token }
}

export async function acceso(f: Fetch, c: Credenciales, renovacion: string): Promise<string> {
  const { estado, r } = await aToken(f, { refresh_token: renovacion, client_id: c.clientId, client_secret: c.clave, grant_type: 'refresh_token' })
  if (r.access_token && estado < 400) return r.access_token
  if (r.error === 'invalid_grant' || r.error === 'unauthorized_client') {
    throw new FalloEscritura('permiso', 'Google ya no deja a Sumied escribir en Drive (se quitó el permiso o caducó). Vuelve a conectar Drive.')
  }
  throw new FalloEscritura('otro', `Google no ha contestado bien (${r.error ?? `HTTP ${estado}`}).`)
}

/** El correo de la cuenta que acaba de dar el permiso. */
export async function quienEs(f: Fetch, token: string): Promise<string> {
  const j = await llamar<{ user?: { emailAddress?: string } }>(f, token, `${API}/about?fields=user(emailAddress)`)
  if (!j.user?.emailAddress) throw new FalloEscritura('otro', 'Google no ha dicho qué cuenta es.')
  return j.user.emailAddress
}

/** CTL3 · Google a veces no contesta nunca: sin un plazo, la pasada se quedaba colgada y no se guardaba nada durante 15 minutos. */
const PLAZO_MS = 60_000
async function conPlazo(f: Fetch, url: string, init?: RequestInit): Promise<Response> {
  try { return await f(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(PLAZO_MS) }) } catch (e) {
    if ((e as Error)?.name === 'TimeoutError') throw new FalloEscritura('otro', 'Google Drive no contesta.')
    throw e
  }
}

async function llamar<T>(f: Fetch, token: string, url: string, init?: RequestInit): Promise<T> {
  const res = await conPlazo(f, url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) } })
  const cuerpo = await res.json().catch(() => null)
  if (res.ok) return cuerpo as T
  const msg = (cuerpo as { error?: { message?: string } } | null)?.error?.message ?? `HTTP ${res.status}`
  throw new FalloEscritura(res.status === 401 ? 'permiso' : res.status === 404 ? 'no_esta' : 'otro', msg)
}

/** Para dentro de una consulta q= de Drive. */
export const comilla = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

const COMUN = 'supportsAllDrives=true'

/** Las subcarpetas directas de una carpeta (todas las páginas). */
export async function subcarpetas(f: Fetch, token: string, padre: string): Promise<{ id: string; name: string }[]> {
  const fuera: { id: string; name: string }[] = []
  let pagina: string | undefined
  do {
    const q = new URLSearchParams({
      q: `'${comilla(padre)}' in parents and mimeType = '${CARPETA}' and trashed = false`, fields: 'nextPageToken, files(id, name)',
      pageSize: '1000', includeItemsFromAllDrives: 'true', supportsAllDrives: 'true', ...(pagina ? { pageToken: pagina } : {}),
    })
    const r = await llamar<{ files?: { id: string; name: string }[]; nextPageToken?: string }>(f, token, `${API}/files?${q}`)
    fuera.push(...(r.files ?? []))
    pagina = r.nextPageToken
  } while (pagina && fuera.length < 20000)
  return fuera
}

export async function nombreDe(f: Fetch, token: string, id: string): Promise<string> {
  return (await llamar<{ name: string }>(f, token, `${API}/files/${encodeURIComponent(id)}?fields=name&${COMUN}`)).name
}

export async function crearCarpeta(f: Fetch, token: string, nombre: string, padre: string): Promise<string> {
  const r = await llamar<{ id: string }>(f, token, `${API}/files?fields=id&${COMUN}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: nombre, mimeType: CARPETA, parents: [padre] }),
  })
  return r.id
}

/** Una subcarpeta por su nombre exacto; si no está, se crea. Una pasada solo la toca a la vez (candado en la base). */
export async function asegurarSubcarpeta(f: Fetch, token: string, padre: string, nombre: string): Promise<string> {
  const q = new URLSearchParams({
    q: `'${comilla(padre)}' in parents and mimeType = '${CARPETA}' and name = '${comilla(nombre)}' and trashed = false`,
    fields: 'files(id)', pageSize: '1', includeItemsFromAllDrives: 'true', supportsAllDrives: 'true',
  })
  const r = await llamar<{ files?: { id: string }[] }>(f, token, `${API}/files?${q}`)
  return r.files?.[0]?.id ?? await crearCarpeta(f, token, nombre, padre)
}

export async function asegurarRuta(f: Fetch, token: string, raiz: string, carpetas: string[]): Promise<string> {
  let id = raiz
  for (const c of carpetas) id = await asegurarSubcarpeta(f, token, id, c)
  return id
}

/** ¿Hay ya en la carpeta un fichero subido por GDR1 con ese contenido? (red de abajo si la base perdió el apunte) */
export async function yaHayContenido(f: Fetch, token: string, padre: string, sha256: string): Promise<{ id: string; md5: string } | null> {
  const q = new URLSearchParams({
    q: `'${comilla(padre)}' in parents and appProperties has { key='gdr1_sha256' and value='${comilla(sha256)}' } and trashed = false`,
    fields: 'files(id, md5Checksum)', pageSize: '1', includeItemsFromAllDrives: 'true', supportsAllDrives: 'true',
  })
  const r = await llamar<{ files?: { id: string; md5Checksum?: string }[] }>(f, token, `${API}/files?${q}`)
  const x = r.files?.[0]
  return x ? { id: x.id, md5: x.md5Checksum ?? '' } : null
}

/** ¿Hay ya un fichero con ese nombre en la carpeta? */
export async function hayNombre(f: Fetch, token: string, padre: string, nombre: string): Promise<boolean> {
  const q = new URLSearchParams({
    q: `'${comilla(padre)}' in parents and name = '${comilla(nombre)}' and trashed = false`,
    fields: 'files(id)', pageSize: '1', includeItemsFromAllDrives: 'true', supportsAllDrives: 'true',
  })
  return ((await llamar<{ files?: { id: string }[] }>(f, token, `${API}/files?${q}`)).files ?? []).length > 0
}

/** DRV5 · Si la carpeta es de la cuenta conectada. La que ha compartido un cliente es suya: ahí se lee, pero no se cambia nada. Ante la duda, no lo es. */
export async function esDelDespacho(f: Fetch, token: string, id: string): Promise<boolean> {
  const r = await llamar<{ ownedByMe?: boolean; driveId?: string }>(f, token, `${API}/files/${encodeURIComponent(id)}?fields=ownedByMe,driveId&${COMUN}`)
  return r.ownedByMe === true || !!r.driveId // en una unidad compartida no hay dueño: es del equipo
}

/** Cambia el nombre de un fichero. Su id y su contenido siguen igual: Sumied lo reconoce como el mismo. */
export async function renombrar(f: Fetch, token: string, id: string, nombre: string): Promise<void> {
  await llamar(f, token, `${API}/files/${encodeURIComponent(id)}?fields=id&${COMUN}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: nombre }),
  })
}

/** Por encima de esto Google pide subirlo en dos pasos; además, así no hace falta otra copia en memoria. */
const DE_UNA_VEZ = 5 * 1024 * 1024
async function subirGrande(f: Fetch, token: string, padre: string, nombre: string, bytes: Uint8Array, tipo: string, sha256: string): Promise<{ id: string; md5: string }> {
  const r = await conPlazo(f, `${SUBIDA}?uploadType=resumable&fields=id,md5Checksum&${COMUN}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': tipo, 'X-Upload-Content-Length': String(bytes.length) },
    body: JSON.stringify({ name: nombre, parents: [padre], ...(sha256 ? { appProperties: { gdr1_sha256: sha256 } } : {}) }),
  })
  const sitio = r.headers?.get('location')
  if (!r.ok || !sitio) {
    const j = await r.json().catch(() => null) as { error?: { message?: string } } | null
    throw new FalloEscritura(r.status === 401 ? 'permiso' : r.status === 404 ? 'no_esta' : 'otro', j?.error?.message ?? `HTTP ${r.status}`)
  }
  const x = await llamar<{ id: string; md5Checksum?: string }>(f, token, sitio, { method: 'PUT', headers: { 'Content-Type': tipo }, body: bytes as unknown as BodyInit })
  return { id: x.id, md5: x.md5Checksum ?? '' }
}

/** Sube un fichero (multipart) a una carpeta. Devuelve su id y su md5. */
export async function subirFichero(f: Fetch, token: string, padre: string, nombre: string, bytes: Uint8Array, tipo: string, sha256 = ''): Promise<{ id: string; md5: string }> {
  if (bytes.length > DE_UNA_VEZ) return await subirGrande(f, token, padre, nombre, bytes, tipo, sha256)
  const lim = `gdr1-${crypto.randomUUID()}`
  const enc = new TextEncoder()
  const cabeza = enc.encode(`--${lim}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: nombre, parents: [padre], ...(sha256 ? { appProperties: { gdr1_sha256: sha256 } } : {}) })}\r\n--${lim}\r\nContent-Type: ${tipo || 'application/octet-stream'}\r\n\r\n`)
  const cola = enc.encode(`\r\n--${lim}--`)
  const cuerpo = new Uint8Array(cabeza.length + bytes.length + cola.length)
  cuerpo.set(cabeza, 0); cuerpo.set(bytes, cabeza.length); cuerpo.set(cola, cabeza.length + bytes.length)
  const r = await llamar<{ id: string; md5Checksum?: string }>(f, token, `${SUBIDA}?uploadType=multipart&fields=id,md5Checksum&${COMUN}`, {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${lim}` }, body: cuerpo,
  })
  return { id: r.id, md5: r.md5Checksum ?? '' }
}
