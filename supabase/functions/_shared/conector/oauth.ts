// supabase/functions/_shared/conector/oauth.ts
//
// IAN1 · Lo puro del permiso entre Sumied y la IA de cada persona (OAuth 2.1 con PKCE, lo que piden Claude y ChatGPT para un
// conector propio). Sin red ni base: lo usan la función conta-conector y la página del permiso (conector.html).

import { esHostDeDespachoSumied } from '../marcas.ts'

/** Las rutas públicas, en el dominio de Sumied (vercel.json las lleva a conta-conector; el permiso, a conector.html). */
export const RUTAS = { mcp: '/mcp', autorizar: '/conector/autorizar', registro: '/conector/registro', llave: '/conector/llave', soltar: '/conector/soltar' } as const

/** ¿Es un dominio de Sumied? app.sumied.com o <despacho>.sumied.com. Lo que llega en ?h= no se cree sin mirarlo. */
export function hostDeSumied(h: string | null | undefined): string | null {
  const host = (h ?? '').trim().toLowerCase()
  return host === 'app.sumied.com' || esHostDeDespachoSumied(host) ? host : null
}

export function metadatosDelRecurso(base: string) {
  return { resource: `${base}${RUTAS.mcp}`, authorization_servers: [base], bearer_methods_supported: ['header'], scopes_supported: ['leer'], resource_name: 'Sumied' }
}

export function metadatosDelServidor(base: string) {
  return {
    issuer: base, authorization_endpoint: `${base}${RUTAS.autorizar}`, token_endpoint: `${base}${RUTAS.llave}`,
    registration_endpoint: `${base}${RUTAS.registro}`, revocation_endpoint: `${base}${RUTAS.soltar}`,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'], scopes_supported: ['leer'],
  }
}

/**
 * Qué IA hay detrás de una dirección de vuelta, o null si no se admite. El nombre que enseña la pantalla sale de AQUÍ y no
 * del que la aplicación diga de sí misma: así nadie se hace pasar por Claude. «Este ordenador» es un programa instalado
 * (Claude Code y parecidos), que vuelve a localhost.
 */
export function iaDeLaVuelta(vuelta: string): string | null {
  let u: URL
  try { u = new URL(vuelta) } catch { return null }
  if (u.username || u.password || u.hash) return null
  if (u.protocol === 'https:' && !u.port) {
    if ((u.hostname === 'claude.ai' || u.hostname === 'claude.com') && u.pathname === '/api/mcp/auth_callback') return 'Claude'
    if (u.hostname === 'chatgpt.com' && (u.pathname === '/connector_platform_oauth_redirect' || u.pathname.startsWith('/connector/oauth/'))) return 'ChatGPT'
    return null
  }
  if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return 'Un programa de este ordenador'
  return null
}

/** Las vueltas de un alta: de 1 a 5, y todas de la misma IA admitida. Null si no valen. */
export function vueltasDelAlta(x: unknown): { nombre: string; vueltas: string[] } | null {
  if (!Array.isArray(x) || x.length < 1 || x.length > 5 || x.some((v) => typeof v !== 'string' || v.length > 500)) return null
  const vueltas = x as string[]
  const nombres = new Set(vueltas.map(iaDeLaVuelta))
  const [nombre] = nombres
  return nombres.size === 1 && nombre ? { nombre, vueltas } : null
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export const esUuid = (x: unknown): x is string => typeof x === 'string' && UUID.test(x)

export interface Solicitud { cliente: string; vuelta: string; reto: string; estado: string | null }

/** Lo que trae la dirección del permiso. Null si le falta algo: entonces no se vuelve a ningún sitio, se dice en pantalla. */
export function leerSolicitud(q: URLSearchParams): Solicitud | null {
  const cliente = q.get('client_id'); const vuelta = q.get('redirect_uri'); const reto = q.get('code_challenge')
  if (q.get('response_type') !== 'code' || q.get('code_challenge_method') !== 'S256') return null
  if (!esUuid(cliente) || !vuelta || !iaDeLaVuelta(vuelta) || !reto || !/^[A-Za-z0-9_-]{43}$/.test(reto)) return null
  return { cliente, vuelta, reto, estado: q.get('state') }
}

/** La dirección de vuelta con su respuesta (el código o el no), conservando el «state». */
export function volverCon(s: Solicitud, datos: Record<string, string>): string {
  const u = new URL(s.vuelta)
  for (const [k, v] of Object.entries(datos)) u.searchParams.set(k, v)
  if (s.estado !== null) u.searchParams.set('state', s.estado)
  return u.toString()
}

const base64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const sha256 = async (t: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))

/** Una llave nueva: 256 bits al azar. Se da una vez y no se guarda. */
export const llaveNueva = () => base64url(crypto.getRandomValues(new Uint8Array(32)))
/** Lo que se guarda de una llave: su sha256 en hexadecimal. */
export const huellaDe = async (llave: string) => [...await sha256(llave)].map((b) => b.toString(16).padStart(2, '0')).join('')
/** PKCE: el reto S256 de un verificador, o null si el verificador no tiene la forma que pide la norma. */
export const retoDe = async (verificador: string) => (/^[A-Za-z0-9._~-]{43,128}$/.test(verificador) ? base64url(await sha256(verificador)) : null)

/** La llave que trae una petición («Bearer …»). */
export const llaveDeLaCabecera = (c: string | null) => /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(c ?? '')?.[1] ?? null
