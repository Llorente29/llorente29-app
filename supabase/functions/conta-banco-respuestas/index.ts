// supabase/functions/conta-banco-respuestas/index.ts
//
// PED1 · LO QUE CONTESTA UN CLIENTE A «PEDIR LA FACTURA» (Revisar el banco). La base dice qué correos (conta_banco_respuestas_tomar: solo los del mismo hilo
// que salió de Sumied, con adjuntos, una vez cada uno). Aquí se piden sus adjuntos a Gmail, se guardan en receipt-uploads, entran por la puerta de las
// recibidas (conta_banco_respuesta_llegada) y se leen como cualquier factura (ocr-albaran en modo factura y conta_factura_desde_lectura): quedan en revisión.
// Si se mandó a un correo del propio despacho (que se escribe a sí mismo), la lectura del CRM no apunta lo que contesten: se mira aquí el hilo en Gmail.
// La pasada del banco casa después cada una con su cargo. Aquí no se aprueba nada ni se manda ningún correo.
//
// verify_jwt = false con una sola puerta: { accion: 'repasar' } con x-cron-secret (lo despierta la base cada 5 minutos, solo si hay algo).
// En ningún registro va el nombre de un fichero, una dirección ni el texto de un correo.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { falloDeLlamada } from '../_shared/lecturaFallo.ts'
import { tipoPorDentro } from '../_shared/renta/papeles.ts'
import { nombreDeFichero, repartirAdjuntos, respuestasDelHilo, resumenPapeles, type AdjuntoCorreo, type Papel } from '../_shared/banco/respuesta.ts'
import { abrirMensaje, acceso, credenciales, gmail, type MensajeGmail } from '../conta-crm-correo-gmail/correo.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? null
const CRED = credenciales(Deno.env.get('CRM_GMAIL_CLIENT_ID'), Deno.env.get('CRM_GMAIL_CLIENT_SECRET'))
const BUCKET = 'receipt-uploads'
/** No se empieza otro correo pasado este tiempo: lo que quede, en la vuelta siguiente. */
const TOPE_MS = 80_000

interface Tomada { mensaje_id: string; account_id: string; company_id: string; buzon_id: string; gmail_id: string }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const bytesDe = (b: string) => Uint8Array.from(atob(b.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

async function rpc<T>(db: SupabaseClient, f: string, a: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(f, a)
  if (error) throw new Error(`${f}: ${error.message}`)
  return data as T
}

/** Un adjunto: guardarlo, que entre por la puerta y leerlo. */
async function uno(db: SupabaseClient, t: Tomada, token: string, a: AdjuntoCorreo): Promise<Papel> {
  const r = await gmail<{ data?: string }>(fetch, token, `/messages/${t.gmail_id}/attachments/${encodeURIComponent(a.id)}`)
  if (!r.data) throw new Error('Gmail no ha dado un adjunto')
  const bytes = bytesDe(r.data)
  const tipo = tipoPorDentro(bytes)
  if (!tipo || tipo === 'image/heic' || tipo === 'image/heif') return { nombre: a.nombre, estado: 'fuera', texto: 'No es un PDF ni una foto que se pueda leer: ábrelo en el correo.' }
  const sha256 = hex(await crypto.subtle.digest('SHA-256', bytes))
  const ruta = `${t.account_id}/pedidas/${t.mensaje_id}/${sha256.slice(0, 16)}-${nombreDeFichero(a.nombre)}`
  const { error } = await db.storage.from(BUCKET).upload(ruta, bytes, { contentType: tipo, upsert: true })
  if (error) throw new Error(`guardar el fichero: ${error.message}`)
  const l = await rpc<{ id: string; ya_estaba: boolean; estado?: string }>(db, 'conta_banco_respuesta_llegada', {
    p_mensaje: t.mensaje_id, p: { ruta, nombre: a.nombre.slice(0, 200), tipo, bytes: bytes.length, sha256 },
  })
  // Ya estaba, y leída: no se paga otra lectura. Si llegó a entrar pero no a leerse (se cortó), se lee ahora.
  if (l.ya_estaba && !['recibido', 'error'].includes(l.estado ?? '')) return { nombre: a.nombre, estado: 'repetida', texto: 'Ya estaba en Sumied.' }

  const { data: fila, error: ef } = await db.from('document_inbox').select('file_path').eq('id', l.id).eq('account_id', t.account_id).single()
  if (ef) throw new Error(`leer la llegada: ${ef.message}`)
  let http: number | null = null
  let j: { session_id?: string } = {}
  try {
    const x = await fetch(`${SUPABASE_URL}/functions/v1/ocr-albaran`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SERVICIO}`, 'x-internal-key': SERVICIO },
      body: JSON.stringify({ account_id: t.account_id, file_paths: [fila.file_path], modo: 'factura' }),
    })
    http = x.status
    j = await x.json().catch(() => ({})) as typeof j
  } catch { /* sin respuesta: http null */ }
  if (http == null || http >= 300 || !j.session_id) {
    const f = falloDeLlamada(http, j)
    const texto = f.clase === 'caida' ? 'No se ha podido leer: en ese momento no se podía leer ninguna factura. Está guardada.' : 'No se ha podido leer este documento.'
    await db.from('document_inbox').update({ status: 'error', reason: texto, read_failure: f.clase, read_failure_cause: f.causa, read_failure_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', l.id).eq('account_id', t.account_id)
    // Una caída se vuelve a intentar con el correo entero; un documento ilegible, no.
    if (f.clase === 'caida') throw new Error('la lectura está caída')
    return { nombre: a.nombre, estado: 'error', texto }
  }
  const h = await rpc<{ estado: string; texto: string }>(db, 'conta_factura_desde_lectura', { p_inbox: l.id, p_session: j.session_id })
  return { nombre: a.nombre, estado: h.estado, texto: h.texto }
}

async function accesoDe(db: SupabaseClient, buzon: string): Promise<string> {
  if (!CRED) throw new Error('faltan las credenciales de Gmail del CRM')
  const renovacion = await rpc<string | null>(db, 'conta_crm_canal_buzon_secreto', { p_buzon: buzon })
  if (!renovacion) throw new Error('falta el permiso de Google de ese buzón')
  return await acceso(fetch, CRED, renovacion)
}

interface Hilo { peticion_id: string; buzon_id: string; hilo: string; nuestros: string[]; enviados: string[] }

/** El hilo de una petición mandada a una dirección del despacho: lo que hayan contestado se apunta y sigue el camino de siempre. */
async function mirarHilo(db: SupabaseClient, h: Hilo): Promise<void> {
  const token = await accesoDe(db, h.buzon_id)
  const { messages } = await gmail<{ messages?: MensajeGmail[] }>(fetch, token, `/threads/${encodeURIComponent(h.hilo)}?format=full`)
  const cab = (m: MensajeGmail, n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? null
  const ms = (messages ?? []).map((m) => ({
    m, id: (cab(m, 'message-id') ?? '').trim().replace(/^<|>$/g, ''), gmailId: m.id, ts: new Date(Number(m.internalDate ?? 0)).toISOString(), borrador: (m.labelIds ?? []).includes('DRAFT'),
  }))
  const suyas = new Set(respuestasDelHilo(ms, h.nuestros, h.enviados).map((x) => x.gmailId))
  for (const x of ms.filter((y) => suyas.has(y.gmailId))) {
    await rpc(db, 'conta_banco_hilo_apuntar', { p_peticion: h.peticion_id, p: { id: x.id, gmail_id: x.gmailId, ts: x.ts, asunto: cab(x.m, 'subject'), texto: x.m.snippet ?? null, adjuntos: abrirMensaje(x.m).adjuntos.length > 0 } })
  }
}

async function correo(db: SupabaseClient, t: Tomada): Promise<void> {
  const token = await accesoDe(db, t.buzon_id)
  const { leer, fuera } = repartirAdjuntos(abrirMensaje(await gmail<MensajeGmail>(fetch, token, `/messages/${t.gmail_id}?format=full`)).adjuntos)
  const papeles: Papel[] = [...fuera]
  for (const a of leer) papeles.push(await uno(db, t, token, a))
  await rpc(db, 'conta_banco_respuesta_apuntar', { p_mensaje: t.mensaje_id, p_estado: 'hecho', p_papeles: papeles, p_texto: resumenPapeles(papeles) })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const b = (await req.json().catch(() => ({}))) as { accion?: string }
  if (!CRON || req.headers.get('x-cron-secret') !== CRON || b.accion !== 'repasar') return json({ ok: false, texto: 'Solo el servidor.' }, 401)
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  const t0 = Date.now()
  let hechas = 0, fallidas = 0
  try {
    for (const h of await rpc<Hilo[]>(db, 'conta_banco_hilos_tomar', {})) {
      if (Date.now() - t0 > TOPE_MS / 2) break
      try { await mirarHilo(db, h) } catch (e) { console.error('[conta-banco-respuestas] un hilo no se ha podido mirar:', e instanceof Error ? e.message : String(e)) }
    }
    // De una en una: cada una se marca al cogerla y no se queda ninguna a medias por el tiempo.
    while (Date.now() - t0 < TOPE_MS) {
      const [t] = await rpc<Tomada[]>(db, 'conta_banco_respuestas_tomar', { p_limite: 1 })
      if (!t) break
      try { await correo(db, t); hechas++ } catch (e) {
        fallidas++
        console.error('[conta-banco-respuestas] una respuesta no se ha podido leer:', e instanceof Error ? e.message : String(e))
        await rpc(db, 'conta_banco_respuesta_apuntar', { p_mensaje: t.mensaje_id, p_estado: 'error', p_papeles: null, p_texto: 'Ha contestado con adjuntos y no se han podido leer. Se vuelve a intentar solo; míralo en su correo.' })
      }
    }
  } catch (e) {
    console.error('[conta-banco-respuestas]', e instanceof Error ? e.message : String(e))
    return json({ ok: false, texto: 'El repaso ha fallado.' }, 500)
  }
  return json({ ok: true, hechas, fallidas })
})
