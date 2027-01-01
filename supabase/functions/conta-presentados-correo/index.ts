// supabase/functions/conta-presentados-correo/index.ts
//
// T130 · LOS 130 YA PRESENTADOS, DESDE EL CORREO DEL DESPACHO. Cegid no da por su conexión los modelos presentados, pero el despacho manda a cada cliente, cada
// trimestre, un «Resumen de declaraciones» con sus justificantes de Hacienda en PDF. Aquí se leen esos PDF (solo lectura) y cada 130 queda en Sumied tal cual se
// presentó, con su CSV y su PDF. Nada se calcula. No se manda ningún correo ni se llama a Cegid ni a Hacienda.
//
// verify_jwt = false con una sola puerta, x-cron-secret:
//   { accion: 'buscar', buzon, desde }   apunta los correos que hay que mirar (conta_presentados_correo_buscar)
//   { accion: 'repasar' }                mira los que quedan, de uno en uno (_conta_presentados_correo_despertar, cada minuto y solo si hay)
// En ningún registro va un nombre, un NIF, un importe ni el texto de un correo.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { paginasTexto, type PdfJsTexto } from '../_shared/estimacion/justificante130.ts'
import { abrirMensaje, acceso, credenciales, FalloCorreo, gmail, type MensajeGmail } from '../conta-crm-correo-gmail/correo.ts'
import { busquedas, elegirAdjuntos, leerPdf, loMandaElDespacho, paraGuardar, type AdjuntoMin, type Leido } from './correo.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? null
const CRED = credenciales(Deno.env.get('CRM_GMAIL_CLIENT_ID'), Deno.env.get('CRM_GMAIL_CLIENT_SECRET'))
const DOCUMENTOS = 'conta-documentos'
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined

/** La función tiene 2 s de CPU y aquí solo se mide la de los PDF: no se empieza otro correo cuando ya se ha llevado esto. Lo que quede, en la vuelta siguiente. */
const TOPE_CPU_MS = 300
const TOPE_MS = 45_000
/** Páginas de 500 correos por búsqueda. */
const TOPE_PAGINAS = 10

interface Tomado { correo_id: string; account_id: string; buzon_id: string; gmail_id: string }
interface Guardado { csv: string; estado: string; id?: string; ejercicio?: number; trimestre?: number; cuenta?: string; empresa?: string; falta_pdf?: boolean; motivo?: string }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const texto = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200)
const bytesDe = (b: string) => {
  const s = atob(b.replace(/-/g, '+').replace(/_/g, '/')), r = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) r[i] = s.charCodeAt(i)
  return r
}
/** Google no ha contestado (el permiso, su cuota, caído): no es cosa de ese correo, y seguir con los demás daría lo mismo. */
const esDeGoogle = (e: unknown) => e instanceof FalloCorreo && (e.tipo !== 'otro' || ((e as FalloCorreo & { estado?: number }).estado ?? 500) >= 500)
const sha256 = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource))].map((x) => x.toString(16).padStart(2, '0')).join('')

async function rpc<T>(db: SupabaseClient, f: string, a: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(f, a)
  if (error) throw new Error(`${f}: ${error.message}`)
  return data as T
}

async function accesoDe(db: SupabaseClient, buzon: string): Promise<string> {
  if (!CRED) throw new Error('faltan las credenciales de Gmail del CRM')
  const renovacion = await rpc<string | null>(db, 'conta_crm_canal_buzon_secreto', { p_buzon: buzon })
  if (!renovacion) throw new Error('falta el permiso de Google de ese buzón')
  return await acceso(fetch, CRED, renovacion)
}

/** La dirección del buzón: dice de quién valen los correos. */
async function correoDe(db: SupabaseClient, buzon: string): Promise<string> {
  const { data, error } = await db.from('conta_crm_canal_buzon').select('correo').eq('id', buzon).single()
  if (error || !data?.correo) throw new Error('no se sabe la dirección de ese buzón')
  return data.correo as string
}

async function buscar(db: SupabaseClient, buzon: string, desde: string) {
  const token = await accesoDe(db, buzon), correo = await correoDe(db, buzon)
  const ids = new Set<string>()
  let cortada = false
  for (const q of busquedas(desde, correo)) {
    let pagina: string | undefined
    for (let n = 0; ; n++) {
      if (n === TOPE_PAGINAS) { cortada = true; break }
      const r = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>(fetch, token, `/messages?${new URLSearchParams({ q, maxResults: '500', ...(pagina ? { pageToken: pagina } : {}) })}`)
      for (const m of r.messages ?? []) ids.add(m.id)
      pagina = r.nextPageToken
      if (!pagina) break
    }
  }
  const nuevos = await rpc<number>(db, 'conta_presentados_correo_apuntar', { p_buzon: buzon, p_ids: [...ids] })
  if (cortada) console.error('[conta-presentados-correo] hay más correos de los que caben en una búsqueda: repítela desde una fecha posterior')
  return { encontrados: ids.size, nuevos, cortada }
}

/** El PDF solo con las páginas de ese 130: en el resumen van también el 303 y los demás. */
async function soloEse(pdf: Uint8Array, l: Leido, total: number): Promise<Uint8Array> {
  if (l.paginas.length === total) return pdf
  const { PDFDocument } = await import('npm:pdf-lib@1.17.1')
  const de = await PDFDocument.load(pdf, { updateMetadata: false }), a = await PDFDocument.create()
  for (const p of await a.copyPages(de, l.paginas)) a.addPage(p)
  return await a.save()
}

/** Un correo entero. Devuelve los milisegundos que se ha llevado leer y partir PDF. */
async function uno(db: SupabaseClient, t: Tomado, token: string, correo: string): Promise<number> {
  let cpu = 0
  const { getDocumentProxy } = await import('npm:unpdf@1.8.1')
  const pdfjs: PdfJsTexto = { getDocument: ({ data }) => ({ promise: getDocumentProxy(data, { verbosity: 0, useSystemFonts: false, disableFontFace: true }) as unknown as ReturnType<PdfJsTexto['getDocument']>['promise'], destroy: () => Promise.resolve() }) }
  const mensaje = abrirMensaje(await gmail<MensajeGmail>(fetch, token, `/messages/${t.gmail_id}?format=full`))
  if (!loMandaElDespacho(mensaje.de, correo)) {
    await rpc(db, 'conta_presentados_correo_cerrar', { p_correo: t.correo_id, p_estado: 'sin_130', p_motivo: 'No lo manda el despacho.' })
    return cpu
  }
  const elegidos = elegirAdjuntos(mensaje.adjuntos)
  const vistos = new Set<string>(), malos: string[] = [], estados: string[] = []

  const mirar = async (a: AdjuntoMin) => {
    const r = await gmail<{ data?: string }>(fetch, token, `/messages/${t.gmail_id}/attachments/${encodeURIComponent(a.id)}`)
    if (!r.data) throw new Error('Gmail no ha dado un adjunto')
    let t0 = performance.now()
    const pdf = bytesDe(r.data)
    cpu += performance.now() - t0
    if (new TextDecoder('latin1').decode(pdf.subarray(0, 1024)).indexOf('%PDF') < 0) return
    t0 = performance.now()
    let paginas
    try { paginas = await paginasTexto(pdfjs, pdf.slice().buffer) } catch { malos.push('Un PDF no se puede abrir.'); return } finally { cpu += performance.now() - t0 }
    const l = leerPdf(paginas)
    malos.push(...l.malos)
    const nuevos = l.leidos.filter((x) => x.j.csv === null || !vistos.has(x.j.csv))
    if (!nuevos.length) return
    for (const x of nuevos) if (x.j.csv) vistos.add(x.j.csv)
    const hechos = await rpc<Guardado[]>(db, 'conta_presentados_correo_guardar', { p_correo: t.correo_id, p_docs: nuevos.map((x) => paraGuardar(x.j)) })
    for (const h of hechos) {
      estados.push(h.estado)
      if (h.estado === 'mal') malos.push(h.motivo ?? 'Un justificante no cuadra.')
      const de = nuevos.find((x) => x.j.csv === h.csv)
      if (!h.falta_pdf || !h.id || !de) continue
      t0 = performance.now()
      const suyo = await soloEse(pdf, de, paginas.length)
      cpu += performance.now() - t0
      const huella = await sha256(suyo)
      const ruta = `${h.cuenta}/modelos/${h.empresa}/130-${h.ejercicio}-${h.trimestre}-${huella}.pdf`
      const { error } = await db.storage.from(DOCUMENTOS).upload(ruta, new Blob([suyo as BlobPart], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: true })
      if (error) throw new Error(`guardar el PDF: ${error.message}`)
      await rpc(db, 'conta_presentados_correo_documento', { p_id: h.id, p_ruta: ruta, p_sha256: huella, p_bytes: suyo.length })
    }
  }

  for (const a of elegidos.primero) await mirar(a)
  if (!vistos.size) for (const a of elegidos.despues) await mirar(a)
  await rpc(db, 'conta_presentados_correo_cerrar', { p_correo: t.correo_id, p_estado: estados.length || malos.length ? 'hecho' : 'sin_130', p_motivo: malos.length ? [...new Set(malos)].join(' ') : null })
  return cpu
}

/** Los que quedan, de uno en uno, hasta el tope de CPU o de tiempo. */
async function repasar(db: SupabaseClient): Promise<{ hechos: number; fallidos: number }> {
  const t0 = Date.now(), tokens = new Map<string, { token: string; correo: string }>()
  let hechos = 0, fallidos = 0, cpu = 0
  while (cpu < TOPE_CPU_MS && Date.now() - t0 < TOPE_MS) {
    const [t] = await rpc<Tomado[]>(db, 'conta_presentados_correo_tomar', {})
    if (!t) break
    try {
      if (!(await cuentaPuedeSalir(db, t.account_id))) throw new Error('cuenta de demostración')
      if (!tokens.has(t.buzon_id)) tokens.set(t.buzon_id, { token: await accesoDe(db, t.buzon_id), correo: await correoDe(db, t.buzon_id) })
      const b0 = tokens.get(t.buzon_id)!
      cpu += await uno(db, t, b0.token, b0.correo)
      hechos++
    } catch (e) {
      fallidos++
      console.error('[conta-presentados-correo] un correo no se ha podido mirar:', texto(e))
      await rpc(db, 'conta_presentados_correo_cerrar', { p_correo: t.correo_id, p_estado: esDeGoogle(e) ? 'devuelto' : 'pendiente', p_motivo: texto(e) })
      if (esDeGoogle(e)) break
    }
  }
  return { hechos, fallidos }
}

Deno.serve(async (req) => {
  const b = (await req.json().catch(() => ({}))) as { accion?: string; buzon?: string; desde?: string }
  if (!CRON || req.headers.get('x-cron-secret') !== CRON) return json({ ok: false, texto: 'Solo el servidor.' }, 401)
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  try {
    if (b.accion === 'buscar') {
      if (!b.buzon || !/^\d{4}-\d{2}-\d{2}$/.test(b.desde ?? '')) return json({ ok: false, texto: 'Falta el buzón o la fecha.' }, 400)
      const r = await buscar(db, b.buzon, b.desde!)
      console.log(`[conta-presentados-correo] encontrados ${r.encontrados}, nuevos ${r.nuevos}`)
      return json({ ok: true, ...r })
    }
    if (b.accion !== 'repasar') return json({ ok: false, texto: 'No sé qué hacer.' }, 400)
    // Se contesta ya y se sigue leyendo después: la base manda sus llamadas en tandas y espera a la más lenta, así que tardar aquí
    // retrasaría las de todo lo demás (los avisos de pedidos también van por ahí).
    const vuelta = repasar(db).then((r) => { if (r.fallidos) console.error(`[conta-presentados-correo] hechos ${r.hechos}, fallidos ${r.fallidos}`) })
      .catch((e) => console.error('[conta-presentados-correo]', texto(e)))
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(vuelta)
    else await vuelta
    return json({ ok: true }, 202)
  } catch (e) {
    console.error('[conta-presentados-correo]', texto(e))
    return json({ ok: false, texto: 'La pasada ha fallado.' }, 500)
  }
})
