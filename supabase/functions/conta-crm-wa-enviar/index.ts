// supabase/functions/conta-crm-wa-enviar/index.ts
//
// CW1 · CRM · Lo que sale por WhatsApp (Cloud API de Meta). verify_jwt = false; solo con x-cron-secret.
//
//   { accion: 'repasar' }: coge lo que espera en la cola (conta_crm_canal_wa_por_enviar, con reserva para que dos
//   vueltas no manden lo mismo) y lo manda a Meta con el token de su número (del Vault). El resultado, a
//   conta_crm_canal_wa_resultado: enviado con su wamid, o repetir más tarde (red caída, 5xx, límite de Meta) o
//   fallido con el porqué en palabras. Los estados de después (entregado, leído) los trae el webhook.
//
// Una cuenta de demostración no manda nada (la puerta de las demos, DM1).
// Lo despiertan conta_crm_mandar_mensaje (al momento) y el repaso de cada minuto (si algo se quedó).
// WAPL · Una plantilla con huecos con nombre va con el nombre de cada uno: lo monta cuerpoDeEnvio, que vive en la carpeta del
// webhook. Un cambio allí no despliega esta sola: hay que tocarla en el mismo PR.
// En ningún registro va el token ni el texto de un mensaje.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { cuentaPuedeSalir, EN_LA_DEMO } from '../_shared/puerta.ts'
import { cuerpoDeEnvio, proximoIntentoEnvio, sePuedeRepetir, ventanaAbierta, type Plantilla } from '../conta-crm-wa-webhook/whatsapp.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? null
const GRAPH = Deno.env.get('CRM_WA_GRAPH_VERSION') ?? 'v24.0'
/** El token del número de PRUEBA de Meta (la app Sumied), mientras el alta guiada no guarde el de cada cuenta en el Vault. */
const TOKEN_PRUEBA = Deno.env.get('CRM_WA_TOKEN') ?? null

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

interface PorEnviar {
  mensaje_id: string; cuenta: string; canal_id: string | null; phone_number_id: string | null; para: string
  texto: string | null; plantilla: Plantilla | null; ultima_entrada_at: string | null; intentos: number
}

async function resultado(db: SupabaseClient, id: string, wamid: string | null, error: string | null, repetirAt: number | null) {
  const { error: e } = await db.rpc('conta_crm_canal_wa_resultado', {
    p_mensaje: id, p_wamid: wamid, p_error: error, p_repetir_at: repetirAt === null ? null : new Date(repetirAt).toISOString(),
  })
  if (e) console.error('[conta-crm-wa-enviar] no se ha podido apuntar el resultado:', e.message)
}

async function repasar(db: SupabaseClient) {
  const { data, error } = await db.rpc('conta_crm_canal_wa_por_enviar', { p_limite: 20 })
  if (error) throw new Error(error.message)
  const tokens = new Map<string, string | null>()
  let enviados = 0, fallidos = 0, aRepetir = 0
  for (const m of (data ?? []) as PorEnviar[]) {
    const intentos = m.intentos + 1
    // DM1 · La puerta: el WhatsApp de una cuenta de demostración no sale. Queda sin enviar y lo dice; no se repite.
    if (!(await cuentaPuedeSalir(db, m.cuenta))) { await resultado(db, m.mensaje_id, null, EN_LA_DEMO, null); fallidos++; continue }
    if (!m.canal_id || !m.phone_number_id) { await resultado(db, m.mensaje_id, null, 'La cuenta ya no tiene WhatsApp conectado.', null); fallidos++; continue }
    if (!tokens.has(m.canal_id)) {
      const { data: t } = await db.rpc('conta_crm_canal_wa_token', { p_canal: m.canal_id })
      tokens.set(m.canal_id, typeof t === 'string' && t ? t : TOKEN_PRUEBA)
    }
    const token = tokens.get(m.canal_id)
    if (!token) { await resultado(db, m.mensaje_id, null, 'Falta el permiso de Meta de este número: vuelve a conectarlo.', null); fallidos++; continue }
    const c = cuerpoDeEnvio({ para: m.para, texto: m.texto, plantilla: m.plantilla, ventana: ventanaAbierta(m.ultima_entrada_at, Date.now()) })
    if (!c.ok) { await resultado(db, m.mensaje_id, null, c.texto, null); fallidos++; continue }
    let status: number | null = null
    let r: Record<string, any> = {}
    try {
      const resp = await fetch(`https://graph.facebook.com/${GRAPH}/${m.phone_number_id}/messages`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(c.cuerpo),
        signal: AbortSignal.timeout(20_000),
      })
      status = resp.status
      r = await resp.json().catch(() => ({}))
    } catch { /* sin respuesta: red caída o Meta sin contestar */ }
    const wamid = r?.messages?.[0]?.id
    if (status !== null && status < 300 && typeof wamid === 'string') { await resultado(db, m.mensaje_id, wamid, null, null); enviados++; continue }
    const codigo = typeof r?.error?.code === 'number' ? r.error.code : null
    const porque = status === null ? 'Meta no ha contestado.' : `Meta: ${[codigo, r?.error?.message].filter(Boolean).join(' · ') || `HTTP ${status}`}`
    const repetir = sePuedeRepetir(status, codigo) ? proximoIntentoEnvio(intentos, Date.now()) : null
    await resultado(db, m.mensaje_id, null, porque, repetir)
    if (repetir === null) fallidos++; else aRepetir++
  }
  return { enviados, fallidos, aRepetir }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'usa POST' })
  const cron = req.headers.get('x-cron-secret')
  if (!CRON || cron !== CRON) return json(401, { error: 'No.' })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  try { return json(200, { ok: true, ...(await repasar(db)) }) } catch (e) { return json(500, { ok: false, texto: e instanceof Error ? e.message : String(e) }) }
})
