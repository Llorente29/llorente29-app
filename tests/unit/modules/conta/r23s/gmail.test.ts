// tests/unit/modules/conta/r23s/gmail.test.ts
//
// R23s · Enviar las facturas desde el Gmail de la empresa, con GOOGLE Y GMAIL SIMULADOS: nunca sale un correo de verdad.
// Se prueba: conectar (un único permiso, enviar), la vuelta (el permiso al Vault), la dirección desde la que sale con su
// correo de prueba, enviar una factura con el PDF guardado (los mismos bytes), el permiso caducado («volver a conectar»),
// el límite de Gmail (se para y se dice), desconectar y «sin el alta de Sumied en Google».

import { describe, expect, it } from 'vitest'
import {
  accesoGmail, base64Bytes, correoEntero, credencialesGoogle, enviarPorGmail, FALTA_ALTA_EN_GOOGLE, FalloGmail, paginaDeGoogle, PERMISO_ENVIAR, permisoJusto, tipoDeFallo,
} from '../../../../../supabase/functions/_shared/gmail/gmail'
import { desconectar, empezarConexion, mandarPrueba, terminarConexion, type FilaGmail, type Piezas } from '../../../../../supabase/functions/_shared/gmail/conexion'
import { enviarFacturaQbo, type Empezado, type Piezas as PiezasEnvio } from '../../../../../supabase/functions/_shared/facturaQboEnviar'

const CRED = { clientId: 'id-inventado.apps.googleusercontent.com', clave: 'clave-inventada' }
const VUELTA = 'https://app.sumied.com/correo/google/vuelta'
const STATE = 'a'.repeat(64)
const AHORA = new Date('2026-11-30T21:00:00Z')

/** Un Google simulado: apunta cada llamada y contesta lo que diga `respuestas` por dirección. */
function google(respuestas: Record<string, (body: string) => { status: number; json: unknown }>) {
  const llamadas: { url: string; body: string; auth: string | null }[] = []
  const f = async (url: string, init?: RequestInit) => {
    const body = String(init?.body ?? '')
    llamadas.push({ url, body, auth: (init?.headers as Record<string, string> | undefined)?.Authorization ?? null })
    const k = Object.keys(respuestas).find((x) => url.startsWith(x))
    if (!k) throw new Error(`Google simulado: nadie contesta a ${url}`)
    const r = respuestas[k](body)
    return new Response(JSON.stringify(r.json), { status: r.status, headers: { 'Content-Type': 'application/json' } })
  }
  return { f, llamadas }
}
const TOKEN_OK = () => ({ status: 200, json: { access_token: 'acceso-1', refresh_token: 'renovacion-1', scope: PERMISO_ENVIAR, token_type: 'Bearer' } })
const ENVIO_OK = () => ({ status: 200, json: { id: 'gmail-msg-1', threadId: 't1', labelIds: ['SENT'] } })

function base(x: Partial<Piezas> = {}, fila: Partial<FilaGmail> | null = null) {
  const filas = new Map<string, Record<string, unknown>>()
  if (fila) filas.set('c', { company_id: 'c', account_id: 'a', estado: 'sin_conectar', desde: null, estado_oauth_at: null, vuelta: null, ...fila })
  const vault = new Map<string, string>()
  const quitados: unknown[][] = []
  const p: Piezas = {
    f: async () => { throw new Error('sin red') }, cred: CRED, ahora: () => AHORA, aleatorio: () => STATE, sha256: async (s) => `h:${s}`,
    leer: async (e) => (filas.get(e) as unknown as FilaGmail) ?? null,
    porHuella: async (h) => ([...filas.values()].find((f) => f.estado_oauth_huella === h) as unknown as FilaGmail) ?? null,
    guardar: async (e, cuenta, cambios) => { filas.set(e, { company_id: e, account_id: cuenta, estado: 'sin_conectar', ...(filas.get(e) ?? {}), ...cambios }) },
    secreto: async (e) => vault.get(e) ?? null,
    ponerSecreto: async (e, v) => { vault.set(e, v) },
    quitar: async (e, estado, motivo, quien) => { quitados.push([e, estado, motivo, quien]); vault.delete(e); filas.set(e, { ...(filas.get(e) ?? {}), estado }) },
    ...x,
  }
  return { p, filas, vault, quitados }
}

/** Saca del correo entero la parte del PDF y la devuelve en bytes. */
function pdfDelCorreo(raw: string): Uint8Array {
  const m = /Content-Type: application\/pdf[^]*?\r\n\r\n([A-Za-z0-9+/=\r\n]+?)\r\n--/.exec(raw)
  if (!m) throw new Error('el correo no lleva el PDF')
  return Uint8Array.from(atob(m[1].replace(/\r\n/g, '')), (c) => c.charCodeAt(0))
}
function desdeBase64url(s: string): string {
  const b = s.replace(/-/g, '+').replace(/_/g, '/')
  return new TextDecoder().decode(Uint8Array.from(atob(b + '='.repeat((4 - (b.length % 4)) % 4)), (c) => c.charCodeAt(0)))
}

describe('R23s · conectar con Google', () => {
  it('sin el alta de Sumied en Google, no se va a Google y se dice qué falta', async () => {
    expect(credencialesGoogle('', 'x')).toBeNull(); expect(credencialesGoogle('x', null)).toBeNull()
    const s = base({ cred: null })
    expect(await empezarConexion(s.p, 'c', 'a', VUELTA)).toEqual({ ok: false, texto: FALTA_ALTA_EN_GOOGLE })
    expect(s.filas.size).toBe(0)
  })
  it('pide un único permiso, enviar correo, y deja solo la huella del «state»', async () => {
    const s = base()
    const r = await empezarConexion(s.p, 'c', 'a', VUELTA)
    expect(r.ok).toBe(true)
    const u = new URL((r as { url: string }).url)
    expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(u.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/gmail.send')
    expect(u.searchParams.get('redirect_uri')).toBe(VUELTA)
    expect(u.searchParams.get('access_type')).toBe('offline')
    expect(u.searchParams.get('state')).toBe(STATE)
    expect(s.filas.get('c')).toMatchObject({ estado_oauth_huella: `h:${STATE}`, vuelta: VUELTA })
    expect(paginaDeGoogle(CRED, VUELTA, 's')).not.toContain('gmail.readonly')
  })
  it('a la vuelta: el permiso que dura, al Vault; conectada, y la dirección hay que comprobarla otra vez', async () => {
    const g = google({ 'https://oauth2.googleapis.com/token': TOKEN_OK })
    const s = base({ f: g.f }, { estado_oauth_huella: `h:${STATE}`, estado_oauth_at: '2026-11-30T20:55:00Z', vuelta: VUELTA, desde: 'facturas@ejemplo.test' } as Partial<FilaGmail>)
    const r = await terminarConexion(s.p, STATE, 'codigo-1', 'Ana', async () => true)
    expect(r.ok).toBe(true)
    expect(s.vault.get('c')).toBe('renovacion-1')
    expect(s.filas.get('c')).toMatchObject({ estado: 'conectada', desde_comprobado_at: null, estado_oauth_huella: null, conectado_por: 'Ana' })
    expect(new URLSearchParams(g.llamadas[0].body).get('grant_type')).toBe('authorization_code')
    // El «state» vale una vez.
    expect((await terminarConexion(s.p, STATE, 'codigo-1', 'Ana', async () => true)).ok).toBe(false)
  })
  it('si Google da más permisos de los que se piden, o no el de enviar, no se guarda nada', async () => {
    expect(permisoJusto(`${PERMISO_ENVIAR} https://www.googleapis.com/auth/gmail.readonly`)).toContain('más permisos')
    expect(permisoJusto('openid')).toContain('Enviar correo')
    const g = google({ 'https://oauth2.googleapis.com/token': () => ({ status: 200, json: { access_token: 'x', refresh_token: 'y', scope: 'openid' } }) })
    const s = base({ f: g.f }, { estado_oauth_huella: `h:${STATE}`, estado_oauth_at: '2026-11-30T20:55:00Z', vuelta: VUELTA } as Partial<FilaGmail>)
    const r = await terminarConexion(s.p, STATE, 'c1', null, async () => true)
    expect(r.ok).toBe(false); expect(s.vault.size).toBe(0); expect(s.filas.get('c')?.estado).toBe('sin_conectar')
  })
  it('una autorización de hace más de 20 minutos, o de quien no puede, no conecta', async () => {
    const g = google({ 'https://oauth2.googleapis.com/token': TOKEN_OK })
    const vieja = base({ f: g.f }, { estado_oauth_huella: `h:${STATE}`, estado_oauth_at: '2026-11-30T20:30:00Z', vuelta: VUELTA } as Partial<FilaGmail>)
    expect((await terminarConexion(vieja.p, STATE, 'c1', null, async () => true)).texto).toContain('caducado')
    const nadie = base({ f: g.f }, { estado_oauth_huella: `h:${STATE}`, estado_oauth_at: '2026-11-30T20:55:00Z', vuelta: VUELTA } as Partial<FilaGmail>)
    expect((await terminarConexion(nadie.p, STATE, 'c1', null, async () => false)).ok).toBe(false)
    expect(g.llamadas).toHaveLength(0); expect(vieja.vault.size + nadie.vault.size).toBe(0)
  })
})

describe('R23s · desde qué dirección sale', () => {
  it('manda el correo de prueba DESDE esa dirección a quien lo pide, y la deja sin comprobar', async () => {
    const g = google({ 'https://oauth2.googleapis.com/token': () => ({ status: 200, json: { access_token: 'acceso-2' } }), 'https://gmail.googleapis.com/': ENVIO_OK })
    const s = base({ f: g.f }, { estado: 'conectada' })
    s.vault.set('c', 'renovacion-1')
    const r = await mandarPrueba(s.p, 'c', 'a', ' Facturas@Ejemplo.TEST ', 'ana@ejemplo.test', 'Gestoría de Prueba')
    expect(r).toEqual({ ok: true, texto: 'Te he mandado un correo de prueba a ana@ejemplo.test. Ábrelo y mira qué pone en «De».' })
    const enviado = g.llamadas.find((l) => l.url.includes('/messages/send'))!
    expect(enviado.auth).toBe('Bearer acceso-2')
    const raw = desdeBase64url(JSON.parse(enviado.body).raw)
    expect(raw).toMatch(/^From: =\?UTF-8\?B\?[^?]+\?= <facturas@ejemplo\.test>\r$/m)
    expect(raw).toContain('To: ana@ejemplo.test')
    expect(s.filas.get('c')).toMatchObject({ desde: 'facturas@ejemplo.test', prueba_para: 'ana@ejemplo.test', desde_comprobado_at: null })
  })
  it('una dirección que no vale, o sin conectar, no manda nada', async () => {
    const s = base({}, { estado: 'conectada' })
    expect((await mandarPrueba(s.p, 'c', 'a', 'no es un correo', null, 'X')).ok).toBe(false)
    const t = base({}, { estado: 'sin_conectar' })
    expect((await mandarPrueba(t.p, 'c', 'a', 'facturas@ejemplo.test', null, 'X')).texto).toBe('Primero conecta con Google.')
  })
})

describe('R23s · permiso caducado, límite y desconectar', () => {
  it('Google ya no acepta el permiso: «volver a conectar», el permiso fuera del Vault y no sale nada', async () => {
    const g = google({ 'https://oauth2.googleapis.com/token': () => ({ status: 400, json: { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' } }) })
    await expect(accesoGmail(g.f, CRED, 'r')).rejects.toMatchObject({ tipo: 'permiso' })
    const s = base({ f: g.f }, { estado: 'conectada' })
    s.vault.set('c', 'renovacion-vieja')
    const r = await mandarPrueba(s.p, 'c', 'a', 'facturas@ejemplo.test', null, 'X')
    expect(r).toMatchObject({ ok: false, reconectar: true })
    expect(s.quitados).toEqual([['c', 'reconectar', expect.stringContaining('ya no deja'), null]])
    expect(s.vault.size).toBe(0)
    expect(g.llamadas.some((l) => l.url.includes('/messages/send'))).toBe(false)
  })
  it('el límite de Gmail se reconoce (429 o «rate limit»), y lo demás no', () => {
    expect(tipoDeFallo(429, null)).toBe('limite')
    expect(tipoDeFallo(403, { error: { code: 403, message: 'User-rate limit exceeded', errors: [{ reason: 'userRateLimitExceeded' }] } })).toBe('limite')
    expect(tipoDeFallo(403, { error: { errors: [{ reason: 'dailyLimitExceeded' }] } })).toBe('limite')
    expect(tipoDeFallo(401, null)).toBe('permiso')
    expect(tipoDeFallo(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } })).toBe('permiso')
    expect(tipoDeFallo(400, { error: { message: 'Invalid To header' } })).toBe('otro')
    expect(new FalloGmail('limite', 'x').tipo).toBe('limite')
  })
  it('desconectar: revoca en Google y borra el permiso; si Google no contesta, se borra igual y se dice', async () => {
    const g = google({ 'https://oauth2.googleapis.com/revoke': () => ({ status: 200, json: {} }) })
    const s = base({ f: g.f }, { estado: 'conectada', desde: 'facturas@ejemplo.test' })
    s.vault.set('c', 'renovacion-1')
    const r = await desconectar(s.p, 'c', 'Ana')
    expect(r.texto).toBe('Desconectado: Sumied ya no puede enviar desde ese Gmail.')
    expect(new URLSearchParams(g.llamadas[0].body).get('token')).toBe('renovacion-1')
    expect(s.quitados).toEqual([['c', 'sin_conectar', null, 'Ana']]); expect(s.vault.size).toBe(0)
    const t = base({ f: async () => { throw new Error('sin red') } }, { estado: 'conectada' })
    t.vault.set('c', 'r')
    expect((await desconectar(t.p, 'c', null)).texto).toContain('Google no ha contestado')
    expect(t.vault.size).toBe(0)
  })
})

describe('R23s · enviar una factura por el Gmail de la empresa (Gmail simulado)', () => {
  const PDF = new Uint8Array(Array.from({ length: 3000 }, (_, i) => (i * 37 + 11) % 256))
  const E: Empezado = {
    envio: 'e1', para: 'uno@ejemplo.test', pdf_path: 'a/ventas/i1/abc.pdf', numero: '2026/1/2750', fecha: '2026-11-30', total: 121, cliente: 'Cliente Uno, S.L.',
    mes: '2026-11', empresa: 'Gestoría de Prueba', empresa_correo: 'contacto@ejemplo.test', asunto: null, cuerpo: null, remitente: null, responder_a: null,
    account_id: 'a', company_id: 'c', via: 'gmail', gmail_desde: 'facturas@ejemplo.test',
  }
  function envio(fGmail: (url: string, init?: RequestInit) => Promise<Response>, e: Empezado = E) {
    const apuntes: unknown[][] = []
    const p: PiezasEnvio = {
      empezar: async () => ({ ok: true, e }),
      apuntar: async (...a) => { apuntes.push(a) },
      esDeVerdad: async () => true, frenoAbierto: () => true,
      bajarPdf: async () => PDF,
      mandar: async () => { throw new Error('por Gmail no se toca Resend') },
      gmail: async (_empresa, c, id) => enviarPorGmail(fGmail, 'acceso-1', { ...c, clave: `r23i-${id}` }),
      buzonDePruebas: null, dominiosVerificados: null,
    }
    return { p, apuntes }
  }
  it('sale desde la dirección comprobada, con el PDF guardado (los mismos bytes) y la clave del envío', async () => {
    const g = google({ 'https://gmail.googleapis.com/': ENVIO_OK })
    const s = envio(g.f)
    const r = await enviarFacturaQbo(s.p, 'i1', false, 'Ana')
    expect(r).toMatchObject({ enviado: true, texto: 'Enviada la 2026/1/2750 a uno@ejemplo.test desde facturas@ejemplo.test.' })
    const raw = desdeBase64url(JSON.parse(g.llamadas[0].body).raw)
    expect(raw).toMatch(/^From: =\?UTF-8\?B\?[^?]+\?= <facturas@ejemplo\.test>\r\n/)
    expect(raw).toContain('Reply-To: facturas@ejemplo.test')
    expect(raw).toContain('Message-ID: <r23i-e1@sumied.com>')
    expect(raw).toContain('filename="Factura 2026-1-2750.pdf"')
    expect(pdfDelCorreo(raw)).toEqual(PDF)
    expect(base64Bytes(PDF)).toBe(btoa(String.fromCharCode(...PDF)))
    expect(s.apuntes).toEqual([['e1', true, 'gmail-msg-1', null, 'facturas@ejemplo.test', 'Factura 2026/1/2750 de Gestoría de Prueba · noviembre de 2026', 'gmail']])
  })
  it('las respuestas van a donde diga Ajustes, si lo dice', async () => {
    const g = google({ 'https://gmail.googleapis.com/': ENVIO_OK })
    await enviarFacturaQbo(envio(g.f, { ...E, responder_a: 'contacto@ejemplo.test' }).p, 'i1', false, null)
    expect(desdeBase64url(JSON.parse(g.llamadas[0].body).raw)).toContain('Reply-To: contacto@ejemplo.test')
  })
  it('el límite de Gmail: no se reintenta, queda en fallo y dice que se para', async () => {
    const g = google({ 'https://gmail.googleapis.com/': () => ({ status: 429, json: { error: { code: 429, message: 'User-rate limit exceeded' } } }) })
    const s = envio(g.f)
    const r = await enviarFacturaQbo(s.p, 'i1', false, null)
    expect(r).toMatchObject({ enviado: false, limite: true }); expect(r.texto).toContain('límite')
    expect(g.llamadas).toHaveLength(1); expect(s.apuntes[0].slice(0, 2)).toEqual(['e1', false]); expect(s.apuntes[0][6]).toBe('gmail')
  })
  it('Gmail dice que el permiso no vale: «volver a conectar»', async () => {
    const g = google({ 'https://gmail.googleapis.com/': () => ({ status: 401, json: { error: { code: 401, message: 'Invalid Credentials' } } }) })
    const r = await enviarFacturaQbo(envio(g.f).p, 'i1', false, null)
    expect(r).toMatchObject({ enviado: false, reconectar: true })
  })
  it('sin dirección comprobada no se manda; un corte de la red dice dónde mirar antes de reenviar', async () => {
    const g = google({})
    const s = envio(g.f, { ...E, gmail_desde: null })
    expect((await enviarFacturaQbo(s.p, 'i1', false, null)).texto).toContain('falta comprobar desde qué dirección')
    expect(g.llamadas).toHaveLength(0)
    const t = envio(async () => { throw new Error('la red se ha cortado') })
    expect((await enviarFacturaQbo(t.p, 'i1', false, null)).texto).toContain('Mira en «Enviados» del Gmail')
  })
  it('el correo entero sin adjunto (la prueba) es solo texto y HTML', () => {
    const raw = correoEntero({ desde: 'a@ejemplo.test', desdeNombre: null, para: 'b@ejemplo.test', responderA: null, asunto: 'Hola', texto: 't', html: '<p>t</p>', adjunto: null, clave: 'k' })
    expect(raw).toContain('Content-Type: multipart/alternative'); expect(raw).not.toContain('application/pdf'); expect(raw).toContain('From: a@ejemplo.test')
  })
})
