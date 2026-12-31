// supabase/functions/conta-cyn-respuesta/index.ts
//
// REQ1 · Lee entera cada notificación y prepara el borrador de su contestación con lo que hay en los libros del cliente (Julio, 30/12). Las reglas, en
// escribir.ts; la base, en la 20261230T2230 (qué toca, el expediente y dónde se guarda).
//
//   · Solo x-cron-secret: la despierta el cron cada 10 minutos, o la base cuando una persona lo pide. Hace trabajos hasta que se acaba el tiempo.
//   · NO ENVÍA NI PRESENTA NADA. El borrador se queda en Sumied, para que lo revise una persona. En el registro solo van cuentas.
//
// Credencial: ANTHROPIC_API_KEY. El modelo, CYN_LECTURA_MODELO y CYN_BORRADOR_MODELO.

import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0'
import { Buffer } from 'node:buffer'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { AVISO_LIMITE, sinSaldo } from '../_shared/limiteIa.ts'
import { aceptarBorrador, aceptarLectura, ESQUEMA_BORRADOR, ESQUEMA_LECTURA, INSTRUCCIONES_BORRADOR, INSTRUCCIONES_LECTURA, resumenDelExpediente, VERSION_LECTURA, type Expediente } from './escribir.ts'

const env = (k: string) => (Deno.env.get(k) ?? '').trim()
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const LEE = env('CYN_LECTURA_MODELO') || 'claude-sonnet-5-6', ESCRIBE = env('CYN_BORRADOR_MODELO') || 'claude-opus-5-6'
const TOPE_MS = 140_000
// Un trabajo cabe entero en lo que queda, o no se empieza.
const POR_TRABAJO_MS = 95_000
const MAX_BYTES = 12 * 1024 * 1024
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

interface Trabajo {
  que: 'leer' | 'escribir'; notificacion_id: string; cuenta: string; organismo: string; tipo: string; asunto: string; referencia: string | null; cliente: string | null; nif: string | null
  plazo_hasta: string | null; lectura: unknown; expediente: Expediente | null; documentos: { ruta: string; bytes: number | null }[]
}
/** La IA no está (clave, saldo, saturada): se para y no se le gasta el intento a este documento. */
class Parada extends Error {}

async function llamar<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw new Error(`${fn} (${error.code ?? '?'})`)
  return data as T
}

async function preguntar(ia: Anthropic, model: string, max_tokens: number, system: string, schema: unknown, content: unknown[]): Promise<unknown> {
  let r: Anthropic.Message
  try {
    r = await ia.messages.create({ model, max_tokens, system, output_config: { effort: 'medium', format: { type: 'json_schema', schema } }, messages: [{ role: 'user', content }] } as Anthropic.MessageCreateParamsNonStreaming,
      { timeout: 85_000, maxRetries: 0 })
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionError) throw new Error('La IA no ha contestado a tiempo.', { cause: e })
    if (e instanceof Anthropic.APIError && e.status !== 413 && (e.status !== 400 || sinSaldo(e.message))) throw new Parada(sinSaldo(e.message) ? AVISO_LIMITE : 'La IA no está disponible ahora.')
    // Qué no le ha gustado: el mensaje de la API habla del molde o del formato, nunca del documento.
    if (e instanceof Anthropic.APIError) console.error(`[conta-cyn-respuesta] IA ${e.status}: ${e.message.replace(/\s+/g, ' ').slice(0, 200)}`)
    throw new Error('La IA no ha podido con este documento.', { cause: e })
  }
  const b = r.content.find((x) => x.type === 'text')
  if (r.stop_reason === 'refusal' || r.stop_reason === 'max_tokens' || b?.type !== 'text') throw new Error('La respuesta de la IA no ha llegado entera.')
  return JSON.parse(b.text)
}

async function pdfs(t: Trabajo): Promise<unknown[]> {
  const fuera: unknown[] = []
  let bytes = 0
  for (const d of t.documentos.slice(0, 4)) {
    if (bytes && bytes + (d.bytes ?? 0) > MAX_BYTES) continue
    const { data, error } = await db.storage.from('conta-crm').download(d.ruta)
    if (error || !data) throw new Error('No se ha podido abrir el documento.')
    const b = await data.arrayBuffer()
    if (bytes + b.byteLength > MAX_BYTES) { if (!bytes) throw new Error('El documento es demasiado grande para leerlo.'); continue }
    bytes += b.byteLength
    fuera.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: Buffer.from(b).toString('base64') } })
  }
  if (!fuera.length) throw new Error('No tiene ningún PDF que leer.')
  return fuera
}

async function hacer(ia: Anthropic, t: Trabajo): Promise<void> {
  const documentos = await pdfs(t)
  if (t.que === 'leer') {
    const crudo = await preguntar(ia, LEE, 6000, INSTRUCCIONES_LECTURA, ESQUEMA_LECTURA, [...documentos, { type: 'text', text: 'Lee la notificación entera.' }])
    await llamar('conta_cyn_lectura_guardar', { p_notificacion: t.notificacion_id, p_datos: aceptarLectura(crudo) })
    return
  }
  const datos = { organismo: t.organismo, tipo: t.tipo, asunto: t.asunto, referencia: t.referencia, cliente: t.cliente, nif: t.nif, plazo_hasta: t.plazo_hasta, lectura: t.lectura, libros: resumenDelExpediente(t.expediente) }
  const b = aceptarBorrador(await preguntar(ia, ESCRIBE, 8000, INSTRUCCIONES_BORRADOR, ESQUEMA_BORRADOR,
    [...documentos, { type: 'text', text: `Escribe el borrador de la contestación. Los datos:\n${JSON.stringify(datos)}` }]))
  if (!b) throw new Error('El borrador ha llegado vacío.')
  await llamar('conta_cyn_respuesta_guardar', { p_notificacion: t.notificacion_id, p_borrador: b.borrador, p_faltan: b.faltan })
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return json({ error: 'no autorizado' }, 401)
  if (!env('ANTHROPIC_API_KEY')) return json({ apagada: true }, 503)
  const ia = new Anthropic({ apiKey: env('ANTHROPIC_API_KEY') }), hasta = Date.now() + TOPE_MS, n = { leidas: 0, borradores: 0, fallos: 0, parada: false }
  const uno = async () => {
    while (!n.parada && Date.now() < hasta - POR_TRABAJO_MS) {
      const t = await llamar<Trabajo | null>('conta_cyn_respuesta_toca')
      if (!t) return
      const guardar = t.que === 'leer' ? 'conta_cyn_lectura_guardar' : 'conta_cyn_respuesta_guardar'
      const nada = t.que === 'leer' ? { p_datos: null } : { p_borrador: null, p_faltan: null }
      try {
        if (!(await cuentaPuedeSalir(db, t.cuenta))) throw new Error('En la demo no se lee con IA.')
        await hacer(ia, t)
        if (t.que === 'leer') n.leidas++; else n.borradores++
      } catch (e) {
        const parada = e instanceof Parada
        if (parada) n.parada = true; else n.fallos++
        await llamar(guardar, { p_notificacion: t.notificacion_id, ...nada, p_fallo: e instanceof Error && !(e instanceof SyntaxError) ? e.message : 'La respuesta de la IA no se entiende.', p_soltar: parada })
      }
    }
  }
  try { await llamar('conta_cyn_lectura_repescar', { p_version: VERSION_LECTURA }); await Promise.all([uno(), uno()]) } catch (e) {
    console.error(`[conta-cyn-respuesta] ${e instanceof Error ? e.message : 'error'}`)
    return json({ error: 'No se ha podido hacer.' }, 500)
  }
  // Queda cola y esta pasada ha avanzado: sigue ahora con otra, sin esperar al cron. Si no avanza, no se encadena.
  if (!n.parada && n.leidas + n.borradores > 0) await llamar('conta_cyn_respuesta_repasar').catch(() => console.error('[conta-cyn-respuesta] no se ha encadenado'))
  console.log(`[conta-cyn-respuesta] ${JSON.stringify(n)}`)
  return json(n, n.parada ? 502 : 200)
})
