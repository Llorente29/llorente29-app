// supabase/functions/conta-crm-push/index.ts
//
// CRM22 · Los avisos del CRM en el móvil (notificaciones push web, estándar VAPID: sin servicio de pago).
// verify_jwt = false, con dos puertas:
//   · { accion: 'clave' } con la sesión de una persona (se comprueba con auth.getUser): devuelve la clave pública. La
//     primera vez la crea (par VAPID nuevo): la privada va al Vault (crm_push_vapid_privada) y la pública a
//     conta_crm_push_ajuste, con _conta_crm_push_guardar_claves (si dos llegan a la vez, gana la primera).
//   · { accion: 'repasar' } con x-cron-secret: lo despierta la base al nacer cada aviso (y el reloj de cada minuto).
//     Reclama la cola (conta_crm_push_reclamar), manda cada aviso a los dispositivos de esa persona y apunta cómo fue
//     (conta_crm_push_resultado): un dispositivo que ya no existe (404/410) se quita solo.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { generateVAPIDKeys, sendNotification, WebPushError } from 'npm:web-push@4.0.0'
import { corsHeaders } from '../_shared/cors.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? null
// El «subject» de VAPID: un contacto para los servicios de push. Sin dato personal: la URL del proyecto, salvo ajuste.
const CONTACTO = Deno.env.get('CRM_PUSH_CONTACTO') || SUPABASE_URL

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

interface Claves { publica: string | null; privada: string | null }
interface Fila { id: number; titulo: string; cuerpo: string; url: string; dispositivos: { endpoint: string; p256dh: string; auth: string }[] }

async function claves(db: SupabaseClient): Promise<Claves> {
  const { data, error } = await db.rpc('_conta_crm_push_claves')
  if (error) throw new Error(`No se pudieron leer las claves: ${error.message}`)
  return data as Claves
}

async function clavePublica(db: SupabaseClient): Promise<string> {
  const c = await claves(db)
  if (c.publica && c.privada) return c.publica
  const nuevas = generateVAPIDKeys()
  const { data, error } = await db.rpc('_conta_crm_push_guardar_claves', { p_publica: nuevas.publicKey, p_privada: nuevas.privateKey })
  if (error) throw new Error(`No se pudieron guardar las claves: ${error.message}`)
  return data as string
}

async function repasar(db: SupabaseClient) {
  const c = await claves(db)
  if (!c.publica || !c.privada) return { enviados: 0, texto: 'Aún no hay claves: nadie ha encendido los avisos.' }
  const vapid = { subject: CONTACTO, publicKey: c.publica, privateKey: c.privada }
  let avisos = 0; let enviados = 0; let caducados = 0
  for (let vuelta = 0; vuelta < 5; vuelta++) {
    const { data, error } = await db.rpc('conta_crm_push_reclamar', { p_limite: 100 })
    if (error) throw new Error(`No se pudo reclamar la cola: ${error.message}`)
    const filas = (data ?? []) as Fila[]
    if (!filas.length) break
    for (const f of filas) {
      avisos++
      const carga = JSON.stringify({ titulo: f.titulo, cuerpo: f.cuerpo, url: f.url, etiqueta: `crm-${f.url}` })
      const ok: string[] = []; const fuera: string[] = []; const errores: string[] = []
      await Promise.all(f.dispositivos.map(async (d) => {
        try {
          await sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, carga,
            { vapidDetails: vapid, TTL: 60 * 60 * 12, urgency: 'high' })
          ok.push(d.endpoint)
        } catch (e) {
          const codigo = e instanceof WebPushError ? e.statusCode : null
          if (codigo === 404 || codigo === 410) fuera.push(d.endpoint)
          else errores.push(`${codigo ?? 'red'}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200))
        }
      }))
      enviados += ok.length; caducados += fuera.length
      const { error: e2 } = await db.rpc('conta_crm_push_resultado', {
        p_id: f.id, p_enviados: ok.length, p_error: errores.length ? errores.join(' · ') : null, p_caducados: fuera, p_ok: ok,
      })
      if (e2) console.error('[conta-crm-push] resultado:', e2.message)
    }
  }
  return { avisos, enviados, caducados }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { ok: false, texto: 'Usa POST.' })
  let p: { accion?: string }
  try { p = await req.json() } catch { p = {} }
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  try {
    if (p.accion === 'clave') {
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
      const { data, error } = token ? await db.auth.getUser(token) : { data: { user: null }, error: null }
      if (error || !data.user) return json(401, { ok: false, texto: 'Sin sesión.' })
      return json(200, { ok: true, clave: await clavePublica(db) })
    }
    if (p.accion === 'repasar') {
      if (!CRON || req.headers.get('x-cron-secret') !== CRON) return json(401, { ok: false, texto: 'No.' })
      return json(200, { ok: true, ...(await repasar(db)) })
    }
    return json(400, { ok: false, texto: 'Acción desconocida.' })
  } catch (e) {
    console.error('[conta-crm-push]', e instanceof Error ? e.message : String(e))
    return json(500, { ok: false, texto: e instanceof Error ? e.message : String(e) })
  }
})
