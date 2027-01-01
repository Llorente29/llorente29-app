// supabase/functions/conta-cyn-correo/index.ts
//
// COR1 · Recoge del buzón contacto@ las notificaciones oficiales que el despacho reenvía a sus clientes y las deja en el buzón de Sumied, con su PDF
// (Julio, 30/12), hasta que esté el alta en la DEHú. Las reglas, en lectura.ts; la base, en la 20261230T2110.
//
//   · Solo x-cron-secret, cada 10 minutos. Mira los correos con PDF de los últimos 30 días que no haya mirado ya y sigue donde quedó.
//   · Del buzón solo LEE (GET): no marca, no mueve, no contesta. NO ENVÍA NADA A NADIE, ni a clientes ni al despacho (la base las guarda calladas).
//   · Lee cada PDF con IA y propone cliente, tipo y plazo; el plazo lo pone siempre una persona.
//
// Credenciales: las del Gmail del CRM (CRM_GMAIL_CLIENT_ID y _SECRET) y ANTHROPIC_API_KEY. En el registro solo van cuentas: ni asuntos, ni nombres, ni NIF.

import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { Buffer } from 'node:buffer'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { AVISO_LIMITE, sinSaldo } from '../_shared/limiteIa.ts'
import { fetchDeAdjunto } from '../_shared/drive/adjunto.ts'
import { abrirMensaje, acceso, FalloCorreo, gmail, type MensajeGmail } from '../conta-crm-correo-gmail/correo.ts'
import { aceptar, conCalma, CONSULTA, esCandidato, ESQUEMA, INSTRUCCIONES, ruta, soloDelTitulo, type Leido } from './lectura.ts'

const env = (k: string) => (Deno.env.get(k) ?? '').trim()
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const CRED = { clientId: env('CRM_GMAIL_CLIENT_ID'), clave: env('CRM_GMAIL_CLIENT_SECRET') }
const MODELO = env('CYN_CORREO_MODELO') || 'claude-sonnet-5-6'
const BUCKET = 'conta-crm'
const TOPE_MS = 110_000
// Lo que puede tardar un correo entero: no se empieza otro con menos.
const MARGEN_MS = 45_000
// Uno mayor no se lee con IA (la memoria de la función): entra con lo que dice el título del correo.
const MAX_PDF = 12 * 1024 * 1024
const PDF_POR_CORREO = 6
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const sha256 = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join('')

/** Lo que no es culpa de este correo (la clave, el saldo, el servicio caído): se para la pasada y no se le gasta un intento. */
class Parada extends Error {}

const esLimite = (e: unknown) => e instanceof FalloCorreo && e.tipo === 'limite'
const google = <T>(f: Parameters<typeof gmail>[0], token: string, que: string, hasta: number): Promise<T> =>
  conCalma(() => gmail<T>(f, token, que), esLimite, () => hasta - MARGEN_MS - Date.now(), (ms) => new Promise((r) => setTimeout(r, ms)))

async function llamar<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw new Error(`${fn} (${error.code ?? '?'})`)
  return data as T
}

async function leerPdf(ia: Anthropic, bytes: Uint8Array, correo: { asunto: string; at: string }, yaEsUna = false): Promise<Leido | null> {
  let r: Anthropic.Message
  try {
    r = await ia.messages.create({
      model: MODELO,
      max_tokens: 2000,
      system: INSTRUCCIONES,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
      messages: [{ role: 'user', content: [
        { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString('base64') } },
        { type: 'text', text: `Asunto del correo con el que se reenvió: ${correo.asunto.slice(0, 300)}` },
      ] }],
    } as Anthropic.MessageCreateParamsNonStreaming, { timeout: 40_000, maxRetries: 1 })
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionError) throw new Error('la IA no ha contestado a tiempo', { cause: e })
    if (e instanceof Anthropic.APIError && (e.status !== 400 || sinSaldo(e.message)) && e.status !== 413) throw new Parada(sinSaldo(e.message) ? AVISO_LIMITE : `La IA no está disponible (${e.status ?? 'sin código'}).`)
    throw e
  }
  const bloque = r.content.find((b) => b.type === 'text')
  if (r.stop_reason === 'refusal' || r.stop_reason === 'max_tokens' || bloque?.type !== 'text') throw new Error('la IA no ha dado una lectura entera')
  const crudo = JSON.parse(bloque.text)
  return aceptar(yaEsUna ? { ...crudo, es_notificacion: true } : crudo, correo)
}

interface Cuenta { mirados: number; no_son: number; traidas: number; sin_cliente: number; repetidas: number; sin_leer: number; quedan: number; repasadas: number }

async function unCorreo(ia: Anthropic, token: string, cuenta: string, buzon: string, id: string, hasta: number, n: Cuenta): Promise<void> {
  const m = await google<MensajeGmail>(fetch, token, `/messages/${id}?format=full`, hasta)
  const abierto = abrirMensaje(m), asunto = abierto.asunto ?? '', ms = Number(m.internalDate)
  const correo = { asunto, at: new Date(Number.isFinite(ms) && ms > 0 ? ms : Date.now()).toISOString() }
  const pdfs = abierto.adjuntos.filter((a) => /pdf/i.test(a.tipo) || /\.pdf$/i.test(a.nombre)).slice(0, PDF_POR_CORREO)
  const hecho = (resultado: string) => llamar<number>('conta_cyn_correo_mirado', { p_buzon: buzon, p_gmail: id, p_resultado: resultado, p_asunto: asunto, p_enviado: correo.at })
  const texto = `${abierto.texto ?? ''} ${(abierto.html ?? '').replace(/<[^>]+>/g, ' ')}`
  if (!pdfs.length || !esCandidato({ asunto, ficheros: pdfs.map((a) => a.nombre), texto })) { await hecho('no_es'); n.no_son++; return }

  const intento = await hecho('error')
  const docs: { nombre: string; bytes: Uint8Array; huella: string; leido: Leido | null; mal: boolean }[] = []
  for (const a of pdfs) {
    const { bytes } = await google<{ bytes: Uint8Array | null }>(fetchDeAdjunto(fetch), token, `/messages/${id}/attachments/${encodeURIComponent(a.id)}`, hasta)
    if (!bytes) throw new Error('un adjunto ha llegado vacío')
    const huella = await sha256(bytes)
    const { data: ya, error } = await db.from('conta_cyn_notificacion').select('id').eq('account_id', cuenta).eq('origen', 'correo').eq('origen_ref', `correo:${huella}`).limit(1)
    if (error) throw new Error(`leer las ya apuntadas (${error.code ?? '?'})`)
    if (ya?.length) { n.repetidas++; continue }
    let leido: Leido | null = null, mal = bytes.length > MAX_PDF
    if (!mal) try { leido = await leerPdf(ia, bytes, correo) } catch (e) { if (e instanceof Parada) throw e; mal = true }
    docs.push({ nombre: a.nombre, bytes, huella, leido, mal })
  }
  if (!docs.length) { await hecho('repetida'); return }
  // Uno que no se deja leer: se vuelve a intentar; a la tercera entra con lo que dice el título, y si el título no dice nada, queda a la vista en la pantalla.
  if (docs.some((d) => d.mal)) {
    if (intento < 3) { n.sin_leer++; return }
    if (!docs.some((d) => d.leido)) { const d = docs.find((x) => x.mal)!; d.leido = soloDelTitulo(correo); if (!d.leido) { n.sin_leer++; return } }
  }
  const suyas = docs.filter((d) => d.leido)
  if (!suyas.length) { await hecho('no_es'); n.no_son++; return }
  let resultado = 'repetida'
  for (const [i, d] of suyas.entries()) {
    // Los demás PDF del correo (la carta de pago, un anexo) cuelgan de la primera.
    const juntos = i === 0 ? [d, ...docs.filter((x) => !x.leido)] : [d]
    const archivos = juntos.map((x, k) => ({ ruta: ruta(cuenta, d.huella, k + 1, x.nombre), nombre: x.nombre, tipo_mime: 'application/pdf', bytes: x.bytes.length }))
    for (const [k, x] of juntos.entries()) {
      const { error } = await db.storage.from(BUCKET).upload(archivos[k].ruta, x.bytes, { contentType: 'application/pdf', upsert: true })
      if (error) throw new Error('no se ha podido guardar un documento')
    }
    const r = await llamar<{ resultado: string; con_cliente?: boolean }>('conta_cyn_correo_apuntar', {
      p_cuenta: cuenta, p_buzon: buzon, p_huella: d.huella, p_archivos: archivos,
      p_dato: { ...d.leido, leido: !d.mal, correo_asunto: asunto, correo_at: correo.at, recibido: !(m.labelIds ?? []).includes('SENT') },
    })
    if (r.resultado === 'traida') { resultado = 'traida'; n.traidas++; if (!r.con_cliente) n.sin_cliente++ } else {
      if (r.resultado === 'no_es') { n.no_son++; if (resultado !== 'traida') resultado = 'no_es' } else n.repetidas++
      await db.storage.from(BUCKET).remove(archivos.map((x) => x.ruta))
    }
  }
  await hecho(resultado)
}

/** LEC1 · Las que siguen sin cliente: se vuelve a leer su PDF, ya guardado, para saber de quién son. Solo pone el cliente si nadie lo ha puesto. Un fallo se apunta y se reintenta. */
async function repasar(ia: Anthropic, cuenta: string, hasta: number): Promise<number> {
  let puestos = 0
  for (const x of await llamar<{ id: string; ruta: string; asunto: string; correo_at: string }[]>('conta_cyn_correo_sin_cliente', { p_cuenta: cuenta })) {
    if (Date.now() > hasta - MARGEN_MS) break
    let leido: Leido | null
    try {
      const { data, error } = await db.storage.from(BUCKET).download(x.ruta)
      if (error) throw new Error('no se ha podido abrir un documento guardado')
      const bytes = new Uint8Array(await data.arrayBuffer())
      if (bytes.length > MAX_PDF) throw new Error('el documento es demasiado grande')
      leido = await leerPdf(ia, bytes, { asunto: x.asunto, at: x.correo_at }, true)
    } catch (e) {
      if (e instanceof Parada) throw e
      const motivo = e instanceof SyntaxError ? 'lectura ilegible' : e instanceof Error ? e.message.slice(0, 160) : 'sin motivo'
      console.error(`[conta-cyn-correo] una carta sin cliente no se ha podido repasar: ${motivo}`)
      await llamar('conta_cyn_correo_repaso_fallo', { p_notificacion: x.id, p_fallo: motivo })
      continue
    }
    if (await llamar<boolean>('conta_cyn_correo_poner_cliente', { p_notificacion: x.id, p_nif: leido?.nif ?? null, p_nombre: leido?.nombre ?? null })) puestos++
  }
  return puestos
}

async function pasada(cuenta: string, buzon: string, hasta: number, n: Cuenta): Promise<void> {
  const ren = await llamar<string | null>('conta_crm_canal_buzon_secreto', { p_buzon: buzon })
  if (!ren) throw new Parada('contacto@ ha perdido el permiso de Google: vuelve a conectarlo en el CRM.')
  const token = await acceso(fetch, CRED, ren), ids: string[] = []
  for (let pagina = '', v = 0; v < 10; v++) {
    const l = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>(fetch, token,
      `/messages?${new URLSearchParams({ q: CONSULTA, maxResults: '500', ...(pagina ? { pageToken: pagina } : {}) })}`)
    ids.push(...(l.messages ?? []).map((x) => x.id))
    if (!l.nextPageToken) break
    pagina = l.nextPageToken
  }
  const ya = new Set(ids.length ? await llamar<string[]>('conta_cyn_correo_mirados', { p_buzon: buzon, p_ids: ids }) : [])
  const cola = ids.filter((id) => !ya.has(id)), ia = new Anthropic({ apiKey: env('ANTHROPIC_API_KEY') })
  let parada: Error | null = null
  const uno = async () => {
    while (cola.length && !parada && Date.now() < hasta - MARGEN_MS) {
      const id = cola.shift()!
      try { await unCorreo(ia, token, cuenta, buzon, id, hasta, n); n.mirados++ } catch (e) {
        if (e instanceof Parada || (e instanceof FalloCorreo && e.tipo !== 'otro')) {
          parada = e as Error
          await db.from('conta_cyn_correo_mirado').delete().eq('buzon_id', buzon).eq('gmail_id', id).eq('resultado', 'error')
          return
        }
        n.sin_leer++
        console.error(`[conta-cyn-correo] un correo no se ha podido recoger: ${e instanceof Error && !(e instanceof SyntaxError) ? e.message.slice(0, 120) : 'lectura ilegible'}`)
      }
    }
  }
  await Promise.all([uno(), uno()])
  n.quedan += cola.length
  // LEC4 · Sin IA (aunque esté parada): las que ya tienen leído un NIF con ficha.
  n.repasadas += await llamar<number>('conta_cyn_correo_casar', { p_cuenta: cuenta })
  if (parada) throw parada
  n.repasadas += await repasar(ia, cuenta, hasta)
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return json({ error: 'no autorizado' }, 401)
  if (!env('ANTHROPIC_API_KEY') || !CRED.clientId || !CRED.clave) return json({ apagada: true, falta: 'credenciales' }, 503)
  const hasta = Date.now() + TOPE_MS, n: Cuenta = { mirados: 0, no_son: 0, traidas: 0, sin_cliente: 0, repetidas: 0, sin_leer: 0, quedan: 0, repasadas: 0 }
  let mal = false
  try {
    for (const b of await llamar<{ account_id: string; buzon_id: string }[]>('conta_cyn_correo_toca', {})) {
      if (Date.now() > hasta - MARGEN_MS) break
      if (!(await cuentaPuedeSalir(db, b.account_id))) continue
      let fallo: string | null = null
      try { await pasada(b.account_id, b.buzon_id, hasta, n) } catch (e) {
        mal = !esLimite(e)
        fallo = esLimite(e) ? 'Google pide ir más despacio: sigue en la próxima pasada.' : e instanceof Parada ? e.message : e instanceof FalloCorreo ? 'Google no ha dejado leer contacto@.' : 'La última pasada no ha terminado bien.'
        console.error(`[conta-cyn-correo] ${fallo}${e instanceof FalloCorreo ? ` (${e.tipo})` : ''}`)
      }
      await llamar('conta_cyn_correo_pasada', { p_buzon: b.buzon_id, p_fallo: fallo })
    }
  } catch (e) {
    console.error(`[conta-cyn-correo] ${e instanceof Error ? e.message : 'error'}`)
    return json({ error: 'No se ha podido hacer la recogida.' }, 500)
  }
  console.log(`[conta-cyn-correo] ${JSON.stringify(n)}`)
  return json(n, mal ? 502 : 200)
})
