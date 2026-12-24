// supabase/functions/conta-crm-calendario/index.ts
//
// EMB11 · El calendario de cada persona del despacho. verify_jwt = false:
//
//   GET ?t=<enlace>  : sus citas en iCalendar, para que su Google, Outlook o iPhone se suscriba. El enlace es secreto (32 letras) y se
//                      puede cambiar desde Sumied. Uno que no existe contesta 404, sin decir más.
//   POST { accion: 'repasar' }, solo con x-cron-secret: lee los calendarios de Google, Outlook o iCloud que toca (cada 15 minutos) y apunta a
//                      qué horas está ocupada cada persona. De ahí no sale ningún título ni ninguna persona.
//
// Lo despiertan conta_crm_calendario_mio (al poner el enlace) y conta_crm_citas_minuto. En ningún registro va un enlace.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { esDeCalendario, hacerIcs, ocupadoDe, type CitaIcs } from './ics.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? null
const TOPE = 8_000_000, DIAS = 95

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

/** El texto de un calendario, con tope de tamaño y de tiempo. Una redirección solo se sigue si va a otro de los permitidos. */
async function traer(url: string): Promise<string> {
  let a = url
  for (let salto = 0; salto < 4; salto++) {
    if (!esDeCalendario(a)) throw new Error('El enlace lleva a otro sitio que no es un calendario de Google, Outlook o iCloud.')
    const r = await fetch(a, { redirect: 'manual', headers: { Accept: 'text/calendar' }, signal: AbortSignal.timeout(20_000) }).catch(() => { throw new Error('El calendario no contesta. Se vuelve a intentar en un cuarto de hora.') })
    if (r.status >= 300 && r.status < 400) { await r.body?.cancel(); a = new URL(r.headers.get('location') ?? '', a).href; continue }
    if (!r.ok || !r.body) { await r.body?.cancel(); throw new Error(r.status === 404 || r.status === 403 || r.status === 401 ? 'Ese enlace ya no vale. Copia otra vez el de tu calendario.' : `El calendario ha contestado con un error (${r.status}).`) }
    const trozos: Uint8Array[] = []
    let n = 0
    for await (const t of r.body) { n += t.length; if (n > TOPE) throw new Error('Ese calendario es demasiado grande.'); trozos.push(t) }
    return new TextDecoder().decode(await new Blob(trozos as BlobPart[]).arrayBuffer())
  }
  throw new Error('El enlace del calendario da demasiadas vueltas.')
}

async function repasar(db: SupabaseClient) {
  const { data, error } = await db.rpc('conta_crm_calendario_por_leer', { p_limite: 20 })
  if (error) throw new Error(error.message)
  let leidos = 0, fallos = 0
  for (const c of (data ?? []) as { cuenta: string; persona: string; url: string }[]) {
    let ocupado: [string, string][] = [], porque: string | null = null
    try { ocupado = ocupadoDe(await traer(c.url), Date.now() - 86_400_000, Date.now() + DIAS * 86_400_000) } catch (e) { porque = e instanceof Error ? e.message : 'No se ha podido leer.' }
    const { error: e } = await db.rpc('conta_crm_calendario_leido', { p_cuenta: c.cuenta, p_persona: c.persona, p_url: c.url, p_ocupado: ocupado, p_error: porque })
    if (e) console.error('[conta-crm-calendario] no se ha podido apuntar lo leído:', e.message)
    if (porque || e) fallos++; else leidos++
  }
  return { leidos, fallos }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  if (req.method === 'GET' || req.method === 'HEAD') {
    const t = new URL(req.url).searchParams.get('t') ?? ''
    if (!/^[0-9a-f]{32}$/.test(t)) return new Response('No está.', { status: 404 })
    const { data, error } = await db.rpc('conta_crm_calendario_citas', { p_token: t })
    if (error) return new Response('Ahora mismo no se puede leer.', { status: 503 })
    if (!data) return new Response('No está.', { status: 404 })
    return new Response(hacerIcs((data as { citas: CitaIcs[] }).citas), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=300', 'Content-Disposition': 'inline; filename="citas.ics"' } })
  }
  if (req.method !== 'POST') return json(405, { error: 'usa GET o POST' })
  if (!CRON || req.headers.get('x-cron-secret') !== CRON) return json(401, { error: 'No.' })
  try { return json(200, { ok: true, ...(await repasar(db)) }) } catch (e) { return json(500, { ok: false, texto: e instanceof Error ? e.message : String(e) }) }
})
