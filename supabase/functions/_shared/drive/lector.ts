// supabase/functions/_shared/drive/lector.ts
//
// DRV1 · LEER UNA CARPETA DE GOOGLE DRIVE con la cuenta de servicio de Sumied (secreto GOOGLE_DRIVE_LECTOR: el
// JSON entero de su clave). Solo lectura (drive.readonly) y solo lo que se haya compartido con ella: cada empresa
// comparte su carpeta con el correo de la cuenta de servicio, como Lector. Sumied nunca escribe en Drive.
//
// Sin base ni Deno: la red entra por `f` (fetch), para probarlo con dobles.

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export const PERMISO_DRIVE = 'https://www.googleapis.com/auth/drive.readonly'
const API = 'https://www.googleapis.com/drive/v3'
const CARPETA = 'application/vnd.google-apps.folder'

export interface ClaveServicio { correo: string; clavePem: string; tokenUri: string }

export class FalloDrive extends Error {
  constructor(public tipo: 'sin_clave' | 'permiso' | 'no_esta' | 'otro', mensaje: string) { super(mensaje) }
}

/** La clave de la cuenta de servicio (el JSON que da Google Cloud), o null si falta o no lo es. */
export function claveDeServicio(json: string | null | undefined): ClaveServicio | null {
  if (!json?.trim()) return null
  try {
    const j = JSON.parse(json) as Record<string, unknown>
    const correo = typeof j.client_email === 'string' ? j.client_email : ''
    const clavePem = typeof j.private_key === 'string' ? j.private_key : ''
    if (!/@.+\.iam\.gserviceaccount\.com$/.test(correo) || !clavePem.includes('PRIVATE KEY')) return null
    const tokenUri = typeof j.token_uri === 'string' && /^https:\/\/oauth2\.googleapis\.com\//.test(j.token_uri) ? j.token_uri : 'https://oauth2.googleapis.com/token'
    return { correo, clavePem, tokenUri }
  } catch { return null }
}

/** El id de una carpeta desde su enlace (…/folders/<id>, ?id=<id>) o el id a secas; null si no lo parece. */
export function carpetaDelEnlace(texto: string | null | undefined): string | null {
  const t = (texto ?? '').trim()
  const m = t.match(/\/folders\/([A-Za-z0-9_-]{10,100})/) ?? t.match(/[?&]id=([A-Za-z0-9_-]{10,100})/) ?? t.match(/^([A-Za-z0-9_-]{10,100})$/)
  return m ? m[1] : null
}

const b64url = (b: Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b
  let s = ''
  for (const x of bytes) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Lo que se firma para pedir el acceso (JWT de la cuenta de servicio, RFC 7523). */
export function reclamos(c: ClaveServicio, ahoraS: number) {
  return { iss: c.correo, scope: PERMISO_DRIVE, aud: c.tokenUri, iat: ahoraS, exp: ahoraS + 3600 }
}

async function firmar(c: ClaveServicio, ahoraS: number): Promise<string> {
  const der = Uint8Array.from(atob(c.clavePem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (x) => x.charCodeAt(0))
  const clave = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const cuerpo = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify(reclamos(c, ahoraS)))}`
  const firma = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', clave, new TextEncoder().encode(cuerpo)))
  return `${cuerpo}.${b64url(firma)}`
}

/** El token de acceso de una hora. */
export async function accesoDrive(f: Fetch, c: ClaveServicio, ahoraS = Math.floor(Date.now() / 1000)): Promise<string> {
  const r = await f(c.tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await firmar(c, ahoraS) }).toString(),
  })
  const j = await r.json().catch(() => ({})) as { access_token?: string; error?: string; error_description?: string }
  if (!r.ok || !j.access_token) throw new FalloDrive('permiso', `Google no da acceso a la cuenta de servicio (${j.error_description ?? j.error ?? r.status}).`)
  return j.access_token
}

async function pedir(f: Fetch, acceso: string, url: string): Promise<Response> {
  const r = await f(url, { headers: { Authorization: `Bearer ${acceso}` } })
  if (r.status === 404) throw new FalloDrive('no_esta', 'La carpeta no está o no se ha compartido con el lector de Sumied.')
  if (r.status === 401 || r.status === 403) throw new FalloDrive('permiso', 'El lector de Sumied no tiene permiso: comparte la carpeta con él, como Lector.')
  if (!r.ok) throw new FalloDrive('otro', `Drive ha contestado ${r.status}.`)
  return r
}

export type FicheroDrive = { id: string; nombre: string; tipo: string; md5: string | null; bytes: number | null; creado: string | null; ruta: string }

/** El nombre de la carpeta (para comprobar que se ve). */
export async function nombreDeCarpeta(f: Fetch, acceso: string, id: string): Promise<string> {
  const r = await pedir(f, acceso, `${API}/files/${encodeURIComponent(id)}?fields=id,name,mimeType&supportsAllDrives=true`)
  const j = await r.json() as { name?: string; mimeType?: string }
  if (j.mimeType !== CARPETA) throw new FalloDrive('no_esta', 'Ese enlace es de un fichero, no de una carpeta.')
  return j.name ?? ''
}

/** Todos los ficheros de la carpeta y de sus subcarpetas (sin la papelera), con su ruta. */
export async function listarCarpeta(f: Fetch, acceso: string, id: string, o: { hondo?: number; maximo?: number } = {}): Promise<FicheroDrive[]> {
  const hondo = o.hondo ?? 6, maximo = o.maximo ?? 3000
  const out: FicheroDrive[] = []
  const pendientes: { id: string; ruta: string; nivel: number }[] = [{ id, ruta: '', nivel: 0 }]
  const vistas = new Set<string>()
  while (pendientes.length && out.length < maximo) {
    const c = pendientes.shift()!
    if (vistas.has(c.id)) continue
    vistas.add(c.id)
    let pagina: string | undefined
    do {
      const q = new URLSearchParams({
        q: `'${c.id}' in parents and trashed = false`, pageSize: '1000', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
        fields: 'nextPageToken,files(id,name,mimeType,md5Checksum,size,createdTime)',
        ...(pagina ? { pageToken: pagina } : {}),
      })
      const j = await (await pedir(f, acceso, `${API}/files?${q}`)).json() as {
        nextPageToken?: string; files?: { id: string; name: string; mimeType: string; md5Checksum?: string; size?: string; createdTime?: string }[]
      }
      for (const x of j.files ?? []) {
        if (x.mimeType === CARPETA) { if (c.nivel < hondo) pendientes.push({ id: x.id, ruta: c.ruta ? `${c.ruta}/${x.name}` : x.name, nivel: c.nivel + 1 }); continue }
        out.push({ id: x.id, nombre: x.name, tipo: x.mimeType, md5: x.md5Checksum ?? null, bytes: x.size ? Number(x.size) : null, creado: x.createdTime ?? null, ruta: c.ruta })
      }
      pagina = j.nextPageToken
    } while (pagina)
  }
  return out
}

/** Los bytes de un fichero. */
export async function bajarDeDrive(f: Fetch, acceso: string, id: string): Promise<Uint8Array> {
  const r = await pedir(f, acceso, `${API}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`)
  return new Uint8Array(await r.arrayBuffer())
}
