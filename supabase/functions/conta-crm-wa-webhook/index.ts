// supabase/functions/conta-crm-wa-webhook/index.ts
//
// CW1 · CRM · Lo que entra por WhatsApp (Cloud API de Meta). verify_jwt = false: llama Meta, sin sesión.
//
//   · GET con hub.mode=subscribe: el alta del webhook en Meta. Devuelve el «challenge» si el código es
//     CRM_WA_VERIFY_TOKEN; si no, 403.
//   · POST de Meta: SOLO si la firma (X-Hub-Signature-256, con CRM_WA_APP_SECRET) es buena. Se guarda tal cual en la
//     cola (conta_crm_canal_entrada), se contesta 200 enseguida y se trabaja después. Si no se puede guardar, 500:
//     Meta lo repite (cero mensajes perdidos). Firma mala: 401 y no se guarda nada.
//   · { accion: 'repasar' } con x-cron-secret: el repaso de cada minuto (conta_crm_canal_repasar) trabaja lo que espera
//     y lo que falló.
//
// El trabajo de cada aviso: whatsapp.ts lo lee (puro, probado) y conta_crm_canal_wa_apuntar lo apunta en UNA
// transacción: conversación, mensaje (único por wamid: un aviso repetido no duplica), enlace con la ficha y
// actividad del CRM si el núcleo ya está, y estados de lo enviado.
// En ningún registro va un token, la clave de la app ni el texto de un mensaje.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { firmaMetaValida, leerAvisoApp, leerAvisoMeta, leerAvisoPlantillas, retoDeAlta } from './whatsapp.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SECRETO_APP = Deno.env.get('CRM_WA_APP_SECRET') ?? null
const CODIGO_ALTA = Deno.env.get('CRM_WA_VERIFY_TOKEN') ?? null
const CRON = Deno.env.get('CRON_SECRET') ?? null
const POR_VUELTA = 50

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined
const despues = (p: Promise<unknown>) => {
  const seguro = p.catch((e) => console.error('[conta-crm-wa-webhook] trabajo:', e instanceof Error ? e.message : String(e)))
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(seguro)
}

/** Trabaja un aviso de la cola. Si falla, se repite a los 2 min (hasta 5 veces) y el registro dice por qué. */
async function trabajar(db: SupabaseClient, fila: { id: string; cuerpo: unknown; intentos: number }) {
  const { mensajes, estados } = leerAvisoMeta(fila.cuerpo)
  const app = leerAvisoApp(fila.cuerpo)  // CW7 · coexistencia: lo escrito desde el móvil, el historial y la desconexión
  const plantillas = leerAvisoPlantillas(fila.cuerpo)  // WAPL · Meta ha aprobado, rechazado o pausado una plantilla
  const hayMeta = mensajes.length > 0 || estados.length > 0
  const hayApp = app.mensajes.length > 0 || app.quitados.length > 0
  if (!hayMeta && !hayApp && !plantillas.length) {
    await db.from('conta_crm_canal_entrada').update({ estado: 'ignorado', hecho_at: new Date().toISOString(), error: 'Sin mensajes ni estados que entender.' }).eq('id', fila.id)
    return
  }
  // Lo de la app primero (marca la entrada como hecha); lo de Meta después, que puede dejarla para repetir.
  let error: { message: string } | null = null
  if (hayApp) {
    // El historial puede traer miles de mensajes: en tandas de 500.
    for (let i = 0; i < Math.max(app.mensajes.length, 1) && !error; i += 500) {
      const r = await db.rpc('conta_crm_canal_wa_apuntar_app', { p_entrada: hayMeta ? null : fila.id, p_mensajes: app.mensajes.slice(i, i + 500), p_quitados: i === 0 ? app.quitados : [] })
      error = r.error
    }
  }
  if (!error && plantillas.length) {
    const r = await db.rpc('conta_crm_canal_wa_plantillas_estado', { p_entrada: hayMeta ? null : fila.id, p_avisos: plantillas })
    error = r.error
  }
  if (!error && hayMeta) {
    const r = await db.rpc('conta_crm_canal_wa_apuntar', { p_entrada: fila.id, p_mensajes: mensajes, p_estados: estados })
    error = r.error
  }
  if (error) {
    const intentos = fila.intentos + 1
    await db.from('conta_crm_canal_entrada').update({
      estado: 'fallo', intentos, error: `No se ha podido apuntar: ${error.message}`.slice(0, 500),
      proximo_intento_at: intentos < 5 ? new Date(Date.now() + 2 * 60_000).toISOString() : null,
    }).eq('id', fila.id)
  }
}

async function repasar(db: SupabaseClient) {
  const ahora = new Date().toISOString()
  const hace = (ms: number) => new Date(Date.now() - ms).toISOString()
  const { data, error } = await db.from('conta_crm_canal_entrada').select('id, cuerpo, intentos, estado, proximo_intento_at, recibido_at')
    .or(`and(estado.eq.pendiente,recibido_at.lt.${hace(30_000)}),and(estado.eq.fallo,proximo_intento_at.lte.${ahora}),and(estado.eq.trabajando,recibido_at.lt.${hace(600_000)})`)
    .order('recibido_at').limit(POR_VUELTA)
  if (error) throw new Error(error.message)
  let n = 0
  for (const f of data ?? []) {
    // Se marca «trabajando» solo si nadie lo ha cogido entre tanto.
    const { data: cogida } = await db.from('conta_crm_canal_entrada').update({ estado: 'trabajando' }).eq('id', f.id).eq('estado', f.estado).select('id')
    if (!cogida?.length) continue
    await trabajar(db, f as { id: string; cuerpo: unknown; intentos: number })
    n++
  }
  return n
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const url = new URL(req.url)
  if (req.method === 'GET') {
    const reto = retoDeAlta(url.searchParams, CODIGO_ALTA)
    return reto === null ? new Response('No.', { status: 403 }) : new Response(reto, { status: 200, headers: { 'Content-Type': 'text/plain' } })
  }
  if (req.method !== 'POST') return json(405, { error: 'usa POST' })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })

  // El repaso (sin firma de Meta, con el código del cron).
  const cron = req.headers.get('x-cron-secret')
  if (cron !== null) {
    if (!CRON || cron !== CRON) return json(401, { error: 'No.' })
    try { return json(200, { ok: true, trabajados: await repasar(db) }) } catch (e) { return json(500, { ok: false, texto: e instanceof Error ? e.message : String(e) }) }
  }

  const cuerpo = new Uint8Array(await req.arrayBuffer())
  const v = await firmaMetaValida({ cuerpo, cabecera: req.headers.get('x-hub-signature-256'), secreto: SECRETO_APP })
  if (!v.ok) {
    console.warn(`[conta-crm-wa-webhook] aviso rechazado: ${v.porque}`)
    return json(v.porque === 'sin_secreto' ? 500 : 401, { error: 'No.' })
  }
  let datos: unknown
  try { datos = JSON.parse(new TextDecoder().decode(cuerpo)) } catch { return json(400, { error: 'No es JSON.' }) }
  const { data: fila, error } = await db.from('conta_crm_canal_entrada').insert({ canal: 'whatsapp', cuerpo: datos, estado: 'trabajando' }).select('id, cuerpo, intentos').single()
  if (error || !fila) {
    console.error('[conta-crm-wa-webhook] no se ha podido guardar el aviso en la cola:', error?.code ?? '', error?.message ?? '')
    return json(500, { error: 'No se ha podido guardar el aviso.' })
  }
  despues(trabajar(db, fila as { id: string; cuerpo: unknown; intentos: number }))
  return json(200, { ok: true })
})
