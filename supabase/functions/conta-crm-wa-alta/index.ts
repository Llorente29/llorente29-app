// supabase/functions/conta-crm-wa-alta/index.ts
//
// CW7 · CRM · El alta guiada de WhatsApp de cada despacho (registro integrado de Meta, con coexistencia).
//
//   · POST { accion: 'datos' } (cualquiera con sesión): lo que la pantalla necesita para abrir la ventana de Meta (el id
//     de la app y el del ajuste de registro). Nada de eso es secreto.
//   · POST { accion: 'conectar', cuenta, codigo, wabaId, phoneNumberId, businessId, coexistencia } (un administrador del
//     CRM del despacho): cambia el código de Meta (vale 5 minutos) por el permiso del número, suscribe la app a
//     su cuenta de WhatsApp, registra el número si es nuevo (con un PIN que se guarda en el Vault) o, con coexistencia,
//     pide a Meta los contactos y el historial (solo se puede una vez y en 24 h), y lo guarda todo en
//     conta_crm_canal_wa_conectar: el permiso va al Vault y nadie lo ve.
//
// En ningún registro va el código, el permiso, el PIN ni la clave de la app.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SECRETO_APP = Deno.env.get('CRM_WA_APP_SECRET') ?? null
const APP_ID = Deno.env.get('CRM_WA_APP_ID') ?? '1154759057529724'
const AJUSTE_ID = Deno.env.get('CRM_WA_CONFIG_ID') ?? '1869006414249632'
const GRAPH = Deno.env.get('CRM_WA_GRAPH_VERSION') ?? 'v24.0'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const mal = (texto: string, status = 200) => json({ ok: false, texto }, status)

const soloCifras = (s: unknown) => /^\d{5,25}$/.test(String(s ?? '')) ? String(s) : null

/** Una llamada a Meta. Devuelve el JSON o un texto en palabras con su código (sin claves). */
async function meta(ruta: string, token: string | null, metodo: 'GET' | 'POST' = 'GET', cuerpo?: unknown): Promise<{ ok: true; datos: any } | { ok: false; texto: string }> {
  try {
    const r = await fetch(`https://graph.facebook.com/${GRAPH}/${ruta}`, {
      method: metodo,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(20_000),
    })
    const datos = await r.json().catch(() => ({}))
    if (r.ok && !datos?.error) return { ok: true, datos }
    const e = datos?.error ?? {}
    return { ok: false, texto: [e.code, e.error_subcode, e.error_user_msg ?? e.message].filter(Boolean).join(' · ') || `HTTP ${r.status}` }
  } catch {
    return { ok: false, texto: 'Meta no ha contestado.' }
  }
}

function pinNuevo(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000
  return String(n).padStart(6, '0')
}

async function conectar(db: SupabaseClient, yo: string, b: Record<string, unknown>): Promise<Response> {
  if (!SECRETO_APP) return mal('Falta la clave de la app de Meta en el servidor (CRM_WA_APP_SECRET).')
  const cuenta = String(b.cuenta ?? '')
  const codigo = String(b.codigo ?? '')
  const waba = soloCifras(b.wabaId)
  const numero = soloCifras(b.phoneNumberId)
  const negocio = soloCifras(b.businessId)
  const coexistencia = b.coexistencia === true
  if (!codigo || codigo.length > 2000) return mal('Meta no ha devuelto el código del alta. Vuelve a pulsar «Conectar WhatsApp».')
  if (!waba || !numero) return mal('Meta no ha dicho qué cuenta y qué número has elegido. Vuelve a pulsar «Conectar WhatsApp» y llega hasta el final.')

  // 1 · El código por el permiso del número (el código vale 5 minutos y una sola vez).
  const q = new URLSearchParams({ client_id: APP_ID, client_secret: SECRETO_APP, code: codigo })
  const t = await meta(`oauth/access_token?${q.toString()}`, null)
  if (!t.ok) return mal(`Meta no ha aceptado el alta (${t.texto}). Vuelve a pulsar «Conectar WhatsApp».`)
  const token = String(t.datos?.access_token ?? '')
  if (!token) return mal('Meta no ha devuelto el permiso del número. Vuelve a pulsar «Conectar WhatsApp».')

  // 2 · Cómo se ve el número.
  const n = await meta(`${numero}?fields=display_phone_number,verified_name,is_on_biz_app,platform_type`, token)
  const visible = n.ok ? String(n.datos?.display_phone_number ?? '') || null : null
  const enLaApp = coexistencia || (n.ok && n.datos?.is_on_biz_app === true)

  // 3 · Que los avisos de esa cuenta de WhatsApp lleguen a Sumied.
  const s = await meta(`${waba}/subscribed_apps`, token, 'POST')
  if (!s.ok) return mal(`No se ha podido suscribir Sumied a tu cuenta de WhatsApp (${s.texto}).`)

  // 4 · Número nuevo: registrarlo en la API con un PIN nuestro. Con coexistencia ya está registrado (no se toca).
  let pin: string | null = null
  if (!enLaApp) {
    pin = pinNuevo()
    const r = await meta(`${numero}/register`, token, 'POST', { messaging_product: 'whatsapp', pin })
    if (!r.ok) return mal(`Meta no ha dejado registrar el número (${r.texto}). Si ya tenía un PIN de verificación en dos pasos, quítalo en el Administrador de WhatsApp y vuelve a conectarlo.`)
  }

  // 5 · Guardarlo (el permiso y el PIN, al Vault).
  const { data: canal, error } = await db.rpc('conta_crm_canal_wa_conectar', {
    p_cuenta: cuenta, p_phone_number_id: numero, p_waba_id: waba, p_business_id: negocio, p_numero_visible: visible,
    p_coexistencia: enLaApp, p_token: token, p_usuario: yo, p_pin: pin,
  })
  if (error || !canal) return mal(error?.message ?? 'No se ha podido guardar el número.')

  // 6 · Coexistencia: los contactos y los chats de antes (180 días). Solo una vez por alta y en 24 h.
  let historial: string | null = null
  if (enLaApp) {
    const c = await meta(`${numero}/smb_app_data`, token, 'POST', { messaging_product: 'whatsapp', sync_type: 'smb_app_state_sync' })
    const h = await meta(`${numero}/smb_app_data`, token, 'POST', { messaging_product: 'whatsapp', sync_type: 'history' })
    historial = h.ok ? null : `No se ha podido pedir el historial a Meta (${h.texto}).`
    await db.rpc('conta_crm_canal_wa_historial_pedido', {
      p_canal: canal, p_aviso: [c.ok ? null : `No se han podido pedir los contactos a Meta (${c.texto}).`, historial].filter(Boolean).join(' ') || null,
    })
  }

  return json({ ok: true, canal, numero: visible, coexistencia: enLaApp, historial })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return mal('No es JSON.', 400) }

  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
  const { data: u } = await sb.auth.getUser()
  const yo = u?.user?.id
  if (!yo) return mal('Entra en Sumied para conectar el WhatsApp.', 401)

  if (b.accion === 'datos') return json({ ok: true, appId: APP_ID, ajusteId: AJUSTE_ID, graph: GRAPH })

  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  const cuenta = String(b.cuenta ?? '')
  const { data: admin } = await db.rpc('conta_crm_canal_es_admin', { p_cuenta: cuenta, p_user: yo })
  if (admin !== true) return mal('El WhatsApp del despacho lo conecta un administrador del CRM.', 403)

  if (b.accion === 'conectar') {
    // La puerta (DM1): una cuenta de demostración no conecta un número de verdad en Meta.
    if (!(await cuentaPuedeSalir(db, cuenta))) return mal('En la demo no se conecta un WhatsApp de verdad.')
    try { return await conectar(db, yo, b) } catch (e) {
      console.error('[conta-crm-wa-alta] conectar:', e instanceof Error ? e.message : String(e))
      return mal('Algo ha fallado al conectar el número. Vuelve a intentarlo.')
    }
  }
  return mal('No sé qué hacer con eso.', 400)
})
