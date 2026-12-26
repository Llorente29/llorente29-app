// supabase/functions/conta-crm-wa-plantillas/index.ts
//
// WAPL · Las plantillas de WhatsApp del despacho, con Meta. Solo con sesión y solo cuando una persona lo pide:
//
//   · POST { accion: 'al_dia', cuenta } (cualquiera de la cuenta): lee en Meta las plantillas del número del despacho y en qué está cada
//     una. No cambia nada en Meta.
//   · POST { accion: 'mandar', cuenta, plantilla } (un administrador del CRM): manda UNA plantilla a revisar. Meta contesta en un momento o
//     en unas horas; mandar a revisar no cuesta dinero ni escribe a ningún cliente.
//
// En ningún registro va el permiso de Meta ni el texto de una plantilla.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { estadoPlantilla, motivoPlantilla } from '../conta-crm-wa-webhook/whatsapp.ts'
import { categoriaDeMeta, deMeta, paraMeta, type FilaPlantilla } from './plantillas.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const GRAPH = Deno.env.get('CRM_WA_GRAPH_VERSION') ?? 'v24.0'
const TOKEN_PRUEBA = Deno.env.get('CRM_WA_TOKEN') ?? null
const CAMPOS = 'id,name,language,status,category,components,rejected_reason'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const mal = (texto: string, status = 200) => json({ ok: false, texto }, status)

async function meta(ruta: string, token: string, cuerpo?: unknown): Promise<{ ok: true; datos: any } | { ok: false; texto: string }> {
  try {
    const r = await fetch(`https://graph.facebook.com/${GRAPH}/${ruta}`, {
      method: cuerpo ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(20_000),
    })
    const datos = await r.json().catch(() => ({}))
    if (r.ok && !datos?.error) return { ok: true, datos }
    const e = datos?.error ?? {}
    return { ok: false, texto: [e.code, e.error_user_msg ?? e.message].filter(Boolean).join(' · ') || `HTTP ${r.status}` }
  } catch { return { ok: false, texto: 'no ha contestado' } }
}

interface Numero { id: string; waba_id: string; token: string }

/** El número con el que escribe el despacho (el mismo que elige el envío) y su permiso, o por qué no se puede. */
async function numeroDe(db: SupabaseClient, cuenta: string): Promise<Numero | string> {
  const { data, error } = await db.from('conta_crm_canal_wa').select('id, waba_id, estado').eq('account_id', cuenta).neq('estado', 'apagado').order('creado_at')
  if (error) return 'No se ha podido leer el WhatsApp del despacho.'
  const w = (data ?? []).find((x) => x.estado === 'conectado') ?? data?.[0]
  if (!w) return 'El despacho no tiene WhatsApp conectado. Conéctalo en Conversaciones › Ajustes del correo.'
  if (!w.waba_id) return 'Falta saber de qué cuenta de WhatsApp es el número. Vuelve a pulsar «Conectar WhatsApp».'
  const { data: t } = await db.rpc('conta_crm_canal_wa_token', { p_canal: w.id })
  const token = typeof t === 'string' && t ? t : w.estado === 'prueba' ? TOKEN_PRUEBA : null
  return token ? { id: w.id, waba_id: w.waba_id, token } : 'Falta el permiso de Meta de este número. Vuelve a pulsar «Conectar WhatsApp».'
}

async function alDia(db: SupabaseClient, cuenta: string, n: Numero): Promise<Response> {
  const filas: FilaPlantilla[] = []
  let despues = ''
  let entera = false
  for (let i = 0; i < 20 && !entera; i++) {
    const r = await meta(`${n.waba_id}/message_templates?fields=${CAMPOS}&limit=100${despues ? `&after=${encodeURIComponent(despues)}` : ''}`, n.token)
    if (!r.ok) return mal(`Meta no ha dado las plantillas: ${r.texto}.`)
    for (const m of r.datos?.data ?? []) { const f = deMeta(m); if (f) filas.push(f) }
    despues = r.datos?.paging?.next ? String(r.datos?.paging?.cursors?.after ?? '') : ''
    entera = !despues
  }
  const { error } = await db.rpc('conta_crm_canal_wa_plantillas_apuntar', { p_cuenta: cuenta, p_waba: n.waba_id, p_filas: filas, p_entera: entera })
  if (error) { console.error('[conta-crm-wa-plantillas] apuntar:', error.message); return mal('No se han podido guardar las plantillas que ha dado Meta.') }
  return json({ ok: true, plantillas: filas.length })
}

async function mandar(db: SupabaseClient, cuenta: string, id: string, n: Numero): Promise<Response> {
  const { data: p } = await db.from('conta_crm_canal_wa_plantilla').select('*').eq('id', id).eq('account_id', cuenta).maybeSingle()
  if (!p) return mal('Esa plantilla ya no existe.')
  // Se coge antes de salir: dos pulsaciones no la mandan dos veces.
  const { data: cogida } = await db.from('conta_crm_canal_wa_plantilla').update({ estado: 'en_revision', motivo: null, enviada_at: new Date().toISOString(), estado_at: new Date().toISOString() })
    .eq('id', id).in('estado', ['borrador', 'rechazada', 'pausada']).select('id')
  if (!cogida?.length) return mal('Esa plantilla ya está en Meta.')
  const nueva = !p.meta_id || p.waba_id !== n.waba_id
  const r = await meta(nueva ? `${n.waba_id}/message_templates` : String(p.meta_id), n.token, paraMeta(p, nueva))
  if (!r.ok) {
    await db.from('conta_crm_canal_wa_plantilla').update({ estado: p.estado, motivo: `Meta no la ha aceptado: ${r.texto}`.slice(0, 500), estado_at: new Date().toISOString() }).eq('id', id)
    return mal(`Meta no ha aceptado la plantilla: ${r.texto}.`)
  }
  const estado = estadoPlantilla(r.datos?.status) ?? 'en_revision'
  const { error } = await db.from('conta_crm_canal_wa_plantilla').update({
    waba_id: n.waba_id, meta_id: String(r.datos?.id ?? p.meta_id), estado, motivo: estado === 'rechazada' ? motivoPlantilla(r.datos?.rejected_reason) : null,
    ...(r.datos?.category ? { categoria: categoriaDeMeta(r.datos.category) } : {}), estado_at: new Date().toISOString(),
  }).eq('id', id)
  if (error) console.error('[conta-crm-wa-plantillas] mandada y sin apuntar:', error.message)
  return json({ ok: true, estado })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  let b: Record<string, unknown>
  try { b = await req.json() } catch { return mal('No es JSON.', 400) }

  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
  const { data: u } = await sb.auth.getUser()
  const yo = u?.user?.id
  if (!yo) return mal('Entra en Sumied para ver las plantillas.', 401)

  const cuenta = String(b.cuenta ?? '')
  // Con su sesión: si la cuenta no es suya, la base lo dice.
  const { error: ajena } = await sb.rpc('conta_crm_wa_plantillas', { p_cuenta: cuenta })
  if (ajena) return mal('Esa cuenta no es la tuya.', 403)

  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  try {
    if (!(await cuentaPuedeSalir(db, cuenta))) return mal('En la demo no se habla con Meta.')
    if (b.accion === 'mandar') {
      const { data: admin } = await db.rpc('conta_crm_canal_es_admin', { p_cuenta: cuenta, p_user: yo })
      if (admin !== true) return mal('Las plantillas de WhatsApp las manda un administrador del CRM.', 403)
    } else if (b.accion !== 'al_dia') return mal('No sé qué hacer con eso.', 400)
    const n = await numeroDe(db, cuenta)
    if (typeof n === 'string') return mal(n)
    return b.accion === 'mandar' ? await mandar(db, cuenta, String(b.plantilla ?? ''), n) : await alDia(db, cuenta, n)
  } catch (e) {
    console.error('[conta-crm-wa-plantillas]', e instanceof Error ? e.message : String(e))
    return mal('Algo ha fallado al hablar con Meta. Vuelve a intentarlo.')
  }
})
