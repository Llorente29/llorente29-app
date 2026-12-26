// supabase/functions/conta-crm-papeles/index.ts
//
// RECL1 · Lo que hace un cliente en el enlace de los papeles que se le han pedido (mis-documentos.html), sin cuenta. verify_jwt = false: lo que vale es la
// llave del enlace, que se comprueba en CADA petición (conta_crm_papeles_entrar: caduca, y deja de valer cuando está todo o se deja de pedir).
//
//   POST { accion, t, … }
//     entrar : qué falta, por su nombre. Ningún documento de los que ya hay.
//     pedir  : { nombre, tipo, bytes } una dirección de un solo uso para subir UN fichero al almacén privado «conta-crm», en la carpeta de esa petición.
//     enviar : { envios: [{ clave, ficheros: [{ ruta, nombre }] }] } se los da al despacho. Se mira que cada uno sea de verdad un PDF o una foto.
//
// No manda nada a nadie. No devuelve ningún documento. En ningún registro va una llave ni el nombre de un fichero.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { nombreSeguro } from '../_shared/portal/portal.ts'
import { BYTES_PAPEL, tipoDe, tipoPorDentro } from '../_shared/renta/papeles.ts'
import { esDeLaCarpeta, leerEnvios, MAX_FICHEROS } from '../_shared/crm/papelesPedidos.ts'

const ALMACEN = 'conta-crm'
/** Lo que cabe en la carpeta de una petición, también lo que se subió y no se llegó a enviar. */
const MAX_CARPETA = 100
const cabeceras = { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cabeceras })
const mal = (frase: string, status = 400) => json(status, { ok: false, frase })
const AHORA_NO = 'Ahora mismo no se puede. Inténtalo de nuevo en unos minutos.'

/** Las frases que escriben nuestras funciones se enseñan; un error técnico, no. */
class Dicho extends Error {}
async function llamar<T>(db: SupabaseClient, f: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(f, args)
  if (!error) return data as T
  if (error.code === '22023') throw new Dicho(error.message)
  console.error('[conta-crm-papeles]', f, error.code)
  throw new Error(f)
}

/** Cómo empieza un fichero y cuánto ocupa, sin bajarlo entero. */
async function mirar(db: SupabaseClient, ruta: string): Promise<{ tipo: string | null; bytes: number } | null> {
  const { data } = await db.storage.from(ALMACEN).createSignedUrl(ruta, 60)
  if (!data) return null
  const r = await fetch(data.signedUrl, { headers: { Range: 'bytes=0-1023' } })
  if (!r.ok || !r.body) { await r.body?.cancel(); return null }
  const lector = r.body.getReader(), trozos: Uint8Array[] = []
  let n = 0
  while (n < 1024) { const { done, value } = await lector.read(); if (done) break; trozos.push(value); n += value.length }
  await lector.cancel()
  const principio = new Uint8Array(n); let i = 0
  for (const x of trozos) { principio.set(x, i); i += x.length }
  const total = Number(r.headers.get('content-range')?.split('/')[1] ?? r.headers.get('content-length'))
  return { tipo: tipoPorDentro(principio), bytes: Number.isInteger(total) && total > 0 ? total : n }
}

async function atender(db: SupabaseClient, b: Record<string, unknown>): Promise<Response> {
  if (typeof b.t !== 'string' || !/^[0-9a-f]{32}$/.test(b.t)) return json(200, { ok: true, estado: 'no_existe' })
  const { carpeta, ...visto } = await llamar<{ estado: string; carpeta?: string; faltan?: { clave: string; nombre: string }[] }>(db, 'conta_crm_papeles_entrar', { p_token: b.t })
  if (visto.estado !== 'dentro' || !carpeta || b.accion === 'entrar') return json(200, { ok: true, ...visto })

  if (b.accion === 'pedir') {
    const nombre = nombreSeguro(typeof b.nombre === 'string' ? b.nombre : ''), tipo = tipoDe(nombre, typeof b.tipo === 'string' ? b.tipo : ''), bytes = Number(b.bytes)
    if (!tipo) return mal('Solo se pueden subir PDF y fotos.')
    if (!Number.isInteger(bytes) || bytes < 1) return mal('Ese fichero está vacío.')
    if (bytes > BYTES_PAPEL) return mal('Ese fichero pasa de 15 MB. Haz una foto con menos calidad o divídelo.')
    const { data: ya, error: e1 } = await db.storage.from(ALMACEN).list(carpeta, { limit: MAX_CARPETA })
    if (e1) { console.error('[conta-crm-papeles] sin lista de la carpeta'); return mal(AHORA_NO, 503) }
    if ((ya ?? []).length >= MAX_CARPETA) return mal('Has subido demasiados ficheros. Mándanos el resto contestando al correo.')
    const ruta = `${carpeta}/${crypto.randomUUID()}-${nombre}`
    const { data, error } = await db.storage.from(ALMACEN).createSignedUploadUrl(ruta)
    if (error || !data) { console.error('[conta-crm-papeles] sin dirección para subir'); return mal(AHORA_NO, 503) }
    return json(200, { ok: true, estado: 'dentro', ruta, subir: data.signedUrl, tipo })
  }

  if (b.accion === 'enviar') {
    const envios = leerEnvios(b.envios)
    if (!envios) return mal('No hay nada que enviar. Vuelve a abrir el enlace.')
    const rutas = envios.flatMap((e) => e.ficheros.map((f) => f.ruta))
    if (rutas.length > MAX_FICHEROS) return mal(`Como mucho, ${MAX_FICHEROS} ficheros de una vez.`)
    if (!rutas.every((r) => esDeLaCarpeta(r, carpeta))) return mal('Ese fichero no es de este enlace. Súbelo otra vez.')
    const llenos = []
    for (const e of envios) {
      const ficheros = []
      for (const f of e.ficheros) {
        const v = await mirar(db, f.ruta)
        if (!v) return mal(`«${f.nombre}» no ha llegado entero. Quítalo y súbelo otra vez.`)
        if (!v.tipo || v.bytes > BYTES_PAPEL) return mal(`«${f.nombre}» no es un PDF ni una foto que se pueda abrir. Quítalo y prueba con otro.`)
        ficheros.push({ ruta: f.ruta, nombre: nombreSeguro(f.nombre), tipo: v.tipo, bytes: v.bytes })
      }
      llenos.push({ clave: e.clave, ficheros })
    }
    return json(200, { ok: true, ...await llamar<Record<string, unknown>>(db, 'conta_crm_papeles_recibir', { p_token: b.t, p_envios: llenos }) })
  }
  return mal('No se sabe qué hacer con eso.')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return mal('Solo POST.', 405)
  try {
    const crudo = await req.text()
    if (crudo.length > 60_000) return mal('Son demasiadas cosas de una vez. Envíalas en dos veces.', 413)
    let b: unknown
    try { b = JSON.parse(crudo) } catch { return mal('No se entiende la petición.') }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return mal('No se entiende la petición.')
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    return await atender(db, b as Record<string, unknown>)
  } catch (e) {
    if (e instanceof Dicho) return mal(e.message)
    console.error('[conta-crm-papeles]', e instanceof Error ? e.name : 'fallo')
    return mal(AHORA_NO, 503)
  }
})
