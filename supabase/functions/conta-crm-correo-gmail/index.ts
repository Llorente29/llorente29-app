// supabase/functions/conta-crm-correo-gmail/index.ts
//
// CW2/CW4 · CRM · Los Gmail conectados al CRM: el personal de cada persona y los compartidos de la cuenta (CW4).
// verify_jwt = false: Google vuelve aquí sin sesión, y el repaso llega con x-cron-secret; conectar y desconectar
// comprueban la sesión de la persona.
//
//   · POST { accion: 'conectar', cuenta, origen, compartido?, buzon? } (con sesión): la página de Google (leer y
//     enviar). Sin `compartido`, el Gmail de la persona; con él, uno compartido de la cuenta (solo un administrador
//     del CRM; `buzon` para reconectar uno que ya existe). La vuelta es ESTA función; al terminar, el navegador vuelve
//     a `origen` (un dominio de Sumied) + /conta/crm?correo=…
//   · GET ?code&state: Google vuelve. El permiso que dura, al Vault; el buzón, «conectada», con su dirección.
//   · POST { accion: 'desconectar', cuenta, buzon? } (con sesión): se le dice a Google y se borra del Vault. Con
//     `buzon`, uno compartido (un administrador).
//   · POST { accion: 'repasar' } con x-cron-secret (el repaso de cada minuto y conta_crm_mandar_mensaje): lee lo
//     nuevo de cada buzón (historyId; la primera vez, 30 días), lo apunta (solo lo de contactos con ficha) y manda lo
//     que espera en la cola del correo.
//
// Credenciales: CRM_GMAIL_CLIENT_ID y CRM_GMAIL_CLIENT_SECRET (la app «Sumied» del proyecto de Google Cloud).
// En ningún registro va un permiso ni el texto de un correo. Una cuenta de demostración no manda nada.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { MARCAS } from '../_shared/marcas.ts'
import { cuentaPuedeSalir, EN_LA_DEMO } from '../_shared/puerta.ts'
import { revocar } from '../_shared/gmail/gmail.ts'
import {
  acceso, base64url, CABECERAS, cambiarCodigo, correoEntero, credenciales, DIAS_PRIMERA_VEZ, FALTA_ALTA_CRM, FalloCorreo, gmail, leerMensaje,
  MENSAJES_POR_VUELTA, MINUTOS_AUTORIZAR, paginaDeGoogle, proximoIntento, sePuedeRepetir, type MensajeCrm, type MensajeGmail,
} from './correo.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? null
const CRED = credenciales(Deno.env.get('CRM_GMAIL_CLIENT_ID'), Deno.env.get('CRM_GMAIL_CLIENT_SECRET'))
/** La vuelta de Google: esta misma función (se da de alta tal cual en Google Cloud). */
const VUELTA = `${SUPABASE_URL}/functions/v1/conta-crm-correo-gmail`
const DOMINIOS = new Set([...Object.values(MARCAS).flatMap((m) => m.dominios), ...(Deno.env.get('GOOGLE_DOMINIOS') ?? '').split(',').map((x) => x.trim()).filter(Boolean)])

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const mal = (texto: string, status = 200) => json({ ok: false, texto }, status)

async function sha256(s: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('')
}
function aleatorio(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('')
}
function origenValido(origen: unknown): string | null {
  try {
    const u = new URL(String(origen))
    return u.protocol === 'https:' && DOMINIOS.has(u.host) ? `https://${u.host}` : null
  } catch { return null }
}
function aSumied(origen: string | null, resultado: string, texto?: string): Response {
  if (!origen) return new Response(texto ?? resultado, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  const q = new URLSearchParams({ correo: resultado, ...(texto ? { texto } : {}) })
  return new Response(null, { status: 302, headers: { Location: `${origen}/conta/crm?${q.toString()}` } })
}

interface Buzon {
  id: string; account_id: string; user_id: string; correo: string | null; estado: string; history_id: string | null
  estado_oauth_at: string | null; vuelta: string | null; compartido: boolean | null
}
const COLUMNAS = 'id, account_id, user_id, correo, estado, history_id, estado_oauth_at, vuelta, compartido'

async function esAdmin(db: SupabaseClient, cuenta: string, yo: string): Promise<boolean> {
  const { data } = await db.rpc('conta_crm_canal_es_admin', { p_cuenta: cuenta, p_user: yo })
  return data === true
}

// ── Conectar y desconectar (con la sesión de la persona) ───────────────────────────────────────────────────────────

async function conPersona(req: Request, db: SupabaseClient, b: Record<string, unknown>): Promise<Response> {
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
  const { data: u } = await sb.auth.getUser()
  const yo = u?.user?.id
  if (!yo) return mal('Entra en Sumied para conectar tu correo.', 401)
  const cuenta = String(b.cuenta ?? '')
  const { data: perfil } = await db.from('user_profiles').select('user_id').eq('account_id', cuenta).eq('user_id', yo).eq('active', true).maybeSingle()
  if (!perfil) return mal('Esa cuenta no es la tuya.', 403)

  const compartido = b.compartido === true || typeof b.buzon === 'string'
  if (compartido && !(await esAdmin(db, cuenta, yo))) {
    return mal('Los buzones compartidos del despacho los conecta y desconecta un administrador del CRM.', 403)
  }

  if (b.accion === 'conectar') {
    if (!CRED) return mal(FALTA_ALTA_CRM)
    const origen = origenValido(b.origen)
    if (!origen) return mal('Entra por la dirección de Sumied (app.sumied.com) para conectar el correo.')
    const state = aleatorio()
    const marca = { estado_oauth_huella: await sha256(state), estado_oauth_at: new Date().toISOString(), vuelta: origen }
    // El buzón que se conecta: el personal de la persona (uno por persona), un compartido que ya existe (reconectar)
    // o uno compartido nuevo (si resulta ser uno que la cuenta ya tenía, al volver se queda el de antes).
    let previo: { id: string; correo: string | null } | null = null
    if (typeof b.buzon === 'string') {
      const { data } = await db.from('conta_crm_canal_buzon').select('id, correo').eq('id', b.buzon).eq('account_id', cuenta).eq('compartido', true).maybeSingle()
      if (!data) return mal('Ese buzón compartido no es de esta cuenta.')
      previo = data
    } else if (!compartido) {
      const { data } = await db.from('conta_crm_canal_buzon').select('id, correo').eq('account_id', cuenta).eq('user_id', yo).not('compartido', 'is', true).maybeSingle()
      previo = data
    }
    const { error } = previo
      ? await db.from('conta_crm_canal_buzon').update(marca).eq('id', previo.id)
      : await db.from('conta_crm_canal_buzon').insert({ account_id: cuenta, user_id: yo, compartido, ...(compartido ? { desconocidos: 'clasificar' } : {}), ...marca })
    if (error) return mal(`No se ha podido empezar: ${error.message}`)
    const pista = compartido ? previo?.correo ?? null : u?.user?.email ?? null
    return json({
      ok: true, url: paginaDeGoogle(CRED, VUELTA, state, pista),
      texto: compartido ? 'Vas a Google: entra con la cuenta del buzón compartido y acepta ver y enviar correo.'
        : 'Vas a Google: entra con tu cuenta del despacho y acepta ver y enviar correo.',
    })
  }

  if (b.accion === 'desconectar') {
    const q = db.from('conta_crm_canal_buzon').select('id').eq('account_id', cuenta)
    const { data: bz } = typeof b.buzon === 'string' ? await q.eq('id', b.buzon).eq('compartido', true).maybeSingle()
      : await q.eq('user_id', yo).not('compartido', 'is', true).maybeSingle()
    if (!bz) return json({ ok: true, texto: compartido ? 'Ese buzón no estaba conectado al CRM.' : 'Tu correo no estaba conectado al CRM.' })
    const { data: renovacion } = await db.rpc('conta_crm_canal_buzon_secreto', { p_buzon: bz.id })
    const avisado = typeof renovacion === 'string' && renovacion ? await revocar(fetch, renovacion) : true
    const { error } = await db.rpc('conta_crm_canal_buzon_quitar', { p_buzon: bz.id, p_estado: 'sin_conectar', p_motivo: null })
    if (error) return mal(`No se ha podido desconectar: ${error.message}`)
    const cual = compartido ? 'ese buzón' : 'tu correo'
    return json({ ok: true, texto: avisado ? `Desconectado: el CRM ya no lee ni envía desde ${cual}.` : 'Desconectado en Sumied. Google no ha contestado; si quieres, quita también a Sumied en la cuenta de Google › Seguridad.' })
  }
  return mal('No sé hacer eso.', 400)
}

// ── La vuelta de Google ────────────────────────────────────────────────────────────────────────────────────────────

async function vuelta(db: SupabaseClient, url: URL): Promise<Response> {
  const state = url.searchParams.get('state') ?? ''
  const code = url.searchParams.get('code') ?? ''
  if (!/^[0-9a-f]{64}$/.test(state)) return aSumied(null, 'mal', 'Google ha vuelto sin el permiso. Vuelve a conectar tu correo desde Sumied.')
  const { data } = await db.from('conta_crm_canal_buzon').select(COLUMNAS)
    .eq('estado_oauth_huella', await sha256(state)).maybeSingle()
  const bz = data as Buzon | null
  if (!bz) return aSumied(null, 'mal', 'Esta autorización ya se usó o no es de Sumied. Vuelve a conectar tu correo desde Sumied.')
  await db.from('conta_crm_canal_buzon').update({ estado_oauth_huella: null, estado_oauth_at: null }).eq('id', bz.id)
  if (!CRED) return aSumied(bz.vuelta, 'mal', FALTA_ALTA_CRM)
  if (url.searchParams.get('error') || !code) return aSumied(bz.vuelta, 'cancelado', 'No se ha conectado: en Google no se aceptó el permiso.')
  if (!bz.estado_oauth_at || Date.now() - Date.parse(bz.estado_oauth_at) > MINUTOS_AUTORIZAR * 60_000) {
    return aSumied(bz.vuelta, 'mal', `La autorización ha caducado (vale ${MINUTOS_AUTORIZAR} minutos). Vuelve a conectar.`)
  }
  try {
    const t = await cambiarCodigo(fetch, CRED, code, VUELTA)
    const perfil = await gmail<{ emailAddress?: string }>(fetch, t.acceso, '/profile')
    if (!perfil.emailAddress) throw new FalloCorreo('otro', 'Google no ha dicho qué correo es.')
    const { error } = await db.rpc('conta_crm_canal_buzon_conectado', { p_buzon: bz.id, p_correo: perfil.emailAddress, p_renovacion: t.renovacion })
    if (error) throw new FalloCorreo('otro', error.message)
    return aSumied(bz.vuelta, 'conectado', `Conectado: ${perfil.emailAddress}. En unos minutos verás en el CRM los correos con ${bz.compartido ? 'los' : 'tus'} contactos.`)
  } catch (e) {
    return aSumied(bz.vuelta, 'mal', e instanceof Error ? e.message : String(e))
  }
}

// ── El repaso: leer cada buzón y mandar lo que espera ──────────────────────────────────────────────────────────────

async function accesoDe(db: SupabaseClient, bz: Pick<Buzon, 'id'>): Promise<string> {
  if (!CRED) throw new FalloCorreo('otro', FALTA_ALTA_CRM)
  const { data: renovacion } = await db.rpc('conta_crm_canal_buzon_secreto', { p_buzon: bz.id })
  if (typeof renovacion !== 'string' || !renovacion) throw new FalloCorreo('permiso', 'Falta el permiso de Google en Sumied. Vuelve a conectar tu correo.')
  return await acceso(fetch, CRED, renovacion)
}

async function quitarPorPermiso(db: SupabaseClient, buzon: string, motivo: string) {
  await db.rpc('conta_crm_canal_buzon_quitar', { p_buzon: buzon, p_estado: 'reconectar', p_motivo: motivo })
}

/** Los ids de lo nuevo: desde su historyId o, la primera vez (o si Gmail ya no lo guarda), los últimos días. */
async function idsNuevos(token: string, historyId: string | null): Promise<{ ids: string[]; hasta: string | null }> {
  const perfil = await gmail<{ historyId?: string }>(fetch, token, '/profile')
  const ids = new Set<string>()
  if (historyId) {
    try {
      let pagina: string | undefined
      do {
        const q = new URLSearchParams({ startHistoryId: historyId, historyTypes: 'messageAdded', maxResults: '500', ...(pagina ? { pageToken: pagina } : {}) })
        const r = await gmail<{ history?: { messagesAdded?: { message: { id: string } }[] }[]; nextPageToken?: string }>(fetch, token, `/history?${q}`)
        for (const h of r.history ?? []) for (const a of h.messagesAdded ?? []) ids.add(a.message.id)
        pagina = r.nextPageToken
      } while (pagina && ids.size < MENSAJES_POR_VUELTA * 5)
      return { ids: [...ids], hasta: perfil.historyId ?? historyId }
    } catch (e) {
      // 404: Gmail ya no guarda ese punto (más de una semana sin leer). Se vuelve a leer la última semana.
      if (!(e instanceof FalloCorreo && (e as FalloCorreo & { estado?: number }).estado === 404)) throw e
    }
  }
  const dias = historyId ? 7 : DIAS_PRIMERA_VEZ
  let pagina: string | undefined
  do {
    const q = new URLSearchParams({ q: `newer_than:${dias}d -in:chats -in:drafts`, maxResults: '500', ...(pagina ? { pageToken: pagina } : {}) })
    const r = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>(fetch, token, `/messages?${q}`)
    for (const m of r.messages ?? []) ids.add(m.id)
    pagina = r.nextPageToken
  } while (pagina && ids.size < 2000)
  return { ids: [...ids], hasta: perfil.historyId ?? null }
}

/** Las direcciones del despacho (reglas de ese buzón y los demás buzones de la cuenta): no son contactos. */
async function delDespacho(db: SupabaseClient, bz: Buzon): Promise<string[]> {
  const [reglas, buzones] = await Promise.all([
    db.from('conta_crm_canal_correo_regla').select('direccion').eq('buzon_id', bz.id),
    db.from('conta_crm_canal_buzon').select('correo').eq('account_id', bz.account_id).not('correo', 'is', null),
  ])
  return [...(reglas.data ?? []).map((r) => r.direccion as string), ...(buzones.data ?? []).map((r) => r.correo as string)]
}

async function leerBuzon(db: SupabaseClient, bz: Buzon) {
  const token = await accesoDe(db, bz)
  const otros = await delDespacho(db, bz)
  const { ids, hasta } = await idsNuevos(token, bz.history_id)
  // Se trabaja en tandas, y el historyId solo avanza si se ha leído todo (lo que queda, en la siguiente vuelta).
  const tanda = ids.slice(0, MENSAJES_POR_VUELTA)
  const mensajes: MensajeCrm[] = []
  for (const id of tanda) {
    const q = new URLSearchParams({ format: 'metadata' })
    for (const h of CABECERAS) q.append('metadataHeaders', h)
    try {
      const m = await gmail<MensajeGmail>(fetch, token, `/messages/${id}?${q}`)
      const leido = leerMensaje(m, bz.correo ?? '', otros)
      if (leido && leido.contactos.length) mensajes.push(leido)
    } catch (e) {
      if (e instanceof FalloCorreo && (e as FalloCorreo & { estado?: number }).estado === 404) continue // borrado entre medias
      throw e
    }
  }
  let r = { apuntados: 0, repetidos: 0, sin_ficha: 0, prospectos: 0, por_clasificar: 0 }
  for (let i = 0; i < mensajes.length; i += 50) {
    const { data, error } = await db.rpc('conta_crm_canal_correo_apuntar', { p_buzon: bz.id, p_mensajes: mensajes.slice(i, i + 50) })
    if (error) throw new FalloCorreo('otro', error.message)
    const d = data as typeof r
    r = { apuntados: r.apuntados + d.apuntados, repetidos: r.repetidos + d.repetidos, sin_ficha: r.sin_ficha + d.sin_ficha, prospectos: r.prospectos + (d.prospectos ?? 0),
      por_clasificar: r.por_clasificar + (d.por_clasificar ?? 0) }
  }
  const todo = ids.length <= MENSAJES_POR_VUELTA
  await db.from('conta_crm_canal_buzon').update({
    sincro_at: new Date().toISOString(), sincro_error: null,
    ...(todo ? { history_id: hasta } : {}),
  }).eq('id', bz.id)
  return { ...r, leidos: tanda.length, quedan: ids.length - tanda.length }
}

interface PorEnviar {
  mensaje_id: string; cuenta: string; buzon_id: string | null; desde: string | null; para: string; asunto: string | null
  texto: string | null; hilo: string | null; en_respuesta_a: string | null; referencias: string | null; intentos: number
}

async function resultado(db: SupabaseClient, id: string, rfc: string | null, hilo: string | null, error: string | null, repetir: Date | null) {
  const { error: e } = await db.rpc('conta_crm_canal_correo_resultado', {
    p_mensaje: id, p_id: rfc, p_hilo: hilo, p_error: error, p_repetir_at: repetir ? repetir.toISOString() : null,
  })
  if (e) console.error('[conta-crm-correo-gmail] no se ha podido apuntar el resultado:', e.message)
}

async function enviar(db: SupabaseClient) {
  const { data, error } = await db.rpc('conta_crm_canal_correo_por_enviar', { p_limite: 20 })
  if (error) throw new Error(error.message)
  const tokens = new Map<string, string | FalloCorreo>()
  let enviados = 0, fallidos = 0, aRepetir = 0
  for (const m of (data ?? []) as PorEnviar[]) {
    if (!(await cuentaPuedeSalir(db, m.cuenta))) { await resultado(db, m.mensaje_id, null, null, EN_LA_DEMO, null); fallidos++; continue }
    if (!m.buzon_id || !m.desde) { await resultado(db, m.mensaje_id, null, null, 'El correo desde el que salía ya no está conectado al CRM.', null); fallidos++; continue }
    if (!tokens.has(m.buzon_id)) {
      try { tokens.set(m.buzon_id, await accesoDe(db, { id: m.buzon_id })) } catch (e) {
        const f = e instanceof FalloCorreo ? e : new FalloCorreo('otro', String(e))
        if (f.tipo === 'permiso') await quitarPorPermiso(db, m.buzon_id, f.message)
        tokens.set(m.buzon_id, f)
      }
    }
    const t = tokens.get(m.buzon_id)!
    if (t instanceof FalloCorreo) {
      const repetir = sePuedeRepetir(t.tipo) ? proximoIntento(m.intentos, new Date()) : null
      await resultado(db, m.mensaje_id, null, null, t.message, repetir)
      if (repetir) aRepetir++; else fallidos++
      continue
    }
    const raw = correoEntero({
      desde: m.desde, desdeNombre: null, para: m.para, asunto: m.asunto ?? '(sin asunto)', texto: m.texto ?? '',
      enRespuestaA: m.en_respuesta_a, referencias: m.referencias, clave: m.mensaje_id,
    })
    try {
      const r = await gmail<{ id?: string; threadId?: string }>(fetch, t, '/messages/send', {
        method: 'POST', body: JSON.stringify({ raw: base64url(raw), ...(m.hilo ? { threadId: m.hilo } : {}) }),
      })
      // El Message-ID con el que ha quedado en Gmail (el que verá la lectura de este y de otros buzones): así lo
      // enviado desde el CRM no se apunta dos veces. Si no se puede leer, el que se puso al escribirlo.
      let rfc = `crm-${m.mensaje_id}@sumied.com`
      if (r.id) {
        try {
          const visto = await gmail<MensajeGmail>(fetch, t, `/messages/${r.id}?format=metadata&metadataHeaders=Message-ID`)
          rfc = leerMensaje(visto, m.desde)?.id ?? rfc
        } catch { /* se queda el nuestro */ }
      }
      await resultado(db, m.mensaje_id, rfc, r.threadId ?? null, null, null)
      enviados++
    } catch (e) {
      const f = e instanceof FalloCorreo ? e : new FalloCorreo('otro', String(e))
      if (f.tipo === 'permiso') await quitarPorPermiso(db, m.buzon_id, f.message)
      const repetir = sePuedeRepetir(f.tipo) ? proximoIntento(m.intentos, new Date()) : null
      await resultado(db, m.mensaje_id, null, null, `Gmail: ${f.message}`, repetir)
      if (repetir) aRepetir++; else fallidos++
    }
  }
  return { enviados, fallidos, aRepetir }
}

async function repasar(db: SupabaseClient) {
  const desde = new Date(Date.now() - 2 * 60_000).toISOString()
  const { data } = await db.from('conta_crm_canal_buzon').select(COLUMNAS)
    .eq('estado', 'conectada').or(`sincro_at.is.null,sincro_at.lt.${desde}`).order('sincro_at', { ascending: true, nullsFirst: true }).limit(10)
  const buzones = []
  for (const bz of (data ?? []) as Buzon[]) {
    try {
      buzones.push({ buzon: bz.id, ...(await leerBuzon(db, bz)) })
    } catch (e) {
      const f = e instanceof FalloCorreo ? e : new FalloCorreo('otro', e instanceof Error ? e.message : String(e))
      if (f.tipo === 'permiso') await quitarPorPermiso(db, bz.id, f.message)
      else await db.from('conta_crm_canal_buzon').update({ sincro_at: new Date().toISOString(), sincro_error: f.message.slice(0, 500) }).eq('id', bz.id)
      buzones.push({ buzon: bz.id, error: f.tipo })
    }
  }
  return { buzones, envio: await enviar(db) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  const url = new URL(req.url)
  if (req.method === 'GET') return await vuelta(db, url)
  if (req.method !== 'POST') return mal('No sé hacer eso.', 405)
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  if (b.accion === 'repasar') {
    if (!CRON || req.headers.get('x-cron-secret') !== CRON) return mal('Solo el servidor.', 401)
    try { return json({ ok: true, ...(await repasar(db)) }) } catch (e) {
      console.error('[conta-crm-correo-gmail] el repaso ha fallado:', e instanceof Error ? e.message : String(e))
      return mal('El repaso ha fallado.', 500)
    }
  }
  return await conPersona(req, db, b)
})
