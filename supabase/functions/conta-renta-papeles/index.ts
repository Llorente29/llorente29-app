// supabase/functions/conta-renta-papeles/index.ts
//
// REN14 · Lo que hace un cliente en el enlace de su renta (mi-renta.html), sin cuenta. verify_jwt = false: lo que vale es la llave del enlace y los
// cuatro últimos caracteres de su DNI, que se comprueban en CADA petición (conta_renta_enlace_entrar: caduca, se anula y se bloquea a los cinco fallos).
//
//   POST { accion, t, clave, … }
//     entrar  : qué ha contestado y qué papeles hay. Sin clave, solo el nombre del despacho.
//     guardar : { respuestas } lo escrito hasta ahora.      enviar : { respuestas } se lo da al despacho.
//     pedir   : { pregunta, nombre, tipo, bytes } una dirección de un solo uso para subir UN papel al almacén privado «conta-renta».
//     hecho   : { papel } ya ha llegado: se mira que sea de verdad un PDF o una foto; si no lo es, se borra.
//     quitar  : { papel } uno subido por error, mientras el despacho no lo haya abierto.
//     aprobar : { visto } REN16 · da el visto bueno al resultado y al precio que tiene delante.      duda : { visto, duda } lo que quiere preguntar antes.
//
// No manda nada a nadie. No devuelve ningún papel: el cliente ve los nombres de lo que ha subido, no puede volver a abrirlos. En ningún registro va
// una llave, una clave ni lo contestado.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { nombreSeguro } from '../_shared/portal/portal.ts'
import { BYTES_PAPEL, esClavePapel, leerRespuestas, loQueFalta, tipoDe, tipoPorDentro } from '../_shared/renta/papeles.ts'

const ALMACEN = 'conta-renta'
const cabeceras = { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cabeceras })
const mal = (frase: string, status = 400) => json(status, { ok: false, frase })
const esId = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x)
const AHORA_NO = 'Ahora mismo no se puede. Inténtalo de nuevo en unos minutos.'

/** Las frases que escriben nuestras funciones se enseñan; un error técnico, no. */
class Dicho extends Error {}
async function llamar<T>(db: SupabaseClient, f: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(f, args)
  if (!error) return data as T
  if (['22023', '53400', 'P0002'].includes(error.code)) throw new Dicho(error.message)
  console.error('[conta-renta-papeles]', f, error.code)
  throw new Error(f)
}

async function borrar(db: SupabaseClient, rutas: string[]) {
  if (!rutas.length) return
  const { error } = await db.storage.from(ALMACEN).remove(rutas)
  if (error) console.error('[conta-renta-papeles] no se ha podido borrar', rutas.length)
}

async function atender(db: SupabaseClient, b: Record<string, unknown>): Promise<Response> {
  if (typeof b.t !== 'string' || !/^[0-9a-f]{32}$/.test(b.t)) return json(200, { ok: true, estado: 'no_existe' })
  const { enlace, ...visto } = await llamar<{ estado: string; enlace?: string; ejercicio?: number }>(db, 'conta_renta_enlace_entrar', { p_token: b.t, p_clave: typeof b.clave === 'string' ? b.clave.slice(0, 20) : null })
  // REN24 · Ya presentada: su justificante, con una dirección que dura diez minutos.
  if (visto.estado === 'presentada') {
    const { ruta, ...lo } = visto as typeof visto & { ruta?: string | null }
    const { data } = ruta ? await db.storage.from(ALMACEN).createSignedUrl(ruta, 600, { download: `justificante-renta-${visto.ejercicio}.pdf` }) : { data: null }
    return json(200, { ok: true, ...lo, justificante: data?.signedUrl ?? null })
  }
  if (visto.estado !== 'dentro' || !enlace ) return json(200, { ok: true, ...visto })
  // REN16 · El resultado y el precio, si el despacho ya se los enseña.
  if (b.accion === 'entrar') return json(200, { ok: true, ...visto, visto: await llamar(db, 'conta_renta_enlace_visto', { p_enlace: enlace }) })

  if (b.accion === 'aprobar' || b.accion === 'duda') {
    const duda = b.accion === 'duda' ? (typeof b.duda === 'string' ? b.duda.trim() : '') : null
    if (!esId(b.visto)) return mal('Vuelve a abrir el enlace: falta saber qué estás aprobando.')
    if (duda === '') return mal('Escribe tu duda.')
    return json(200, { ok: true, estado: 'dentro', visto: await llamar(db, 'conta_renta_enlace_contestar', { p_enlace: enlace, p_visto: b.visto, p_duda: duda }) })
  }

  if (b.accion === 'guardar' || b.accion === 'enviar') {
    const r = leerRespuestas(b.respuestas), enviar = b.accion === 'enviar', falta = enviar ? loQueFalta(r, visto.ejercicio!) : null
    if (falta) return mal(falta.frase)
    const q = await llamar<{ enviado_at: string | null; perdidos?: string[] }>(db, 'conta_renta_enlace_guardar', { p_enlace: enlace, p_respuestas: r, p_enviar: enviar })
    await borrar(db, q.perdidos ?? [])
    return json(200, { ok: true, estado: 'dentro', enviado_at: q.enviado_at })
  }

  if (b.accion === 'pedir') {
    const nombre = nombreSeguro(typeof b.nombre === 'string' ? b.nombre : ''), tipo = tipoDe(nombre, typeof b.tipo === 'string' ? b.tipo : ''), bytes = Number(b.bytes)
    if (!esClavePapel(b.pregunta)) return mal('No se sabe de qué es ese documento. Vuelve a abrir el enlace.')
    if (!tipo) return mal('Solo se pueden subir PDF y fotos.')
    if (!Number.isInteger(bytes) || bytes < 1) return mal('Ese fichero está vacío.')
    if (bytes > BYTES_PAPEL) return mal('Ese fichero pasa de 15 MB. Haz una foto con menos calidad o divídelo.')
    const sitio = await llamar<{ id: string; ruta: string }>(db, 'conta_renta_papel_pedir', { p_enlace: enlace, p_pregunta: b.pregunta, p_nombre: nombre, p_tipo: tipo, p_bytes: bytes })
    const { data, error } = await db.storage.from(ALMACEN).createSignedUploadUrl(sitio.ruta)
    if (error || !data) { console.error('[conta-renta-papeles] sin dirección para subir'); return mal(AHORA_NO, 503) }
    return json(200, { ok: true, estado: 'dentro', papel: sitio.id, subir: data.signedUrl, tipo })
  }

  if (!esId(b.papel)) return mal('Falta decir qué documento es.')
  if (b.accion === 'hecho') {
    const p = await llamar<{ id: string; ruta: string; subido: boolean } | null>(db, 'conta_renta_papel_de', { p_enlace: enlace, p_papel: b.papel })
    if (!p) return mal('Ese documento ya no está. Súbelo otra vez.')
    if (p.subido) return json(200, { ok: true, estado: 'dentro' })
    const { data, error } = await db.storage.from(ALMACEN).download(p.ruta)
    if (error || !data) return mal('El documento no ha llegado entero. Súbelo otra vez.')
    const dentro = new Uint8Array(await data.arrayBuffer()), tipo = tipoPorDentro(dentro)
    if (!tipo || dentro.length > BYTES_PAPEL) {
      await llamar(db, 'conta_renta_papel_quitar', { p_enlace: enlace, p_papel: p.id }); await borrar(db, [p.ruta])
      return mal('Ese fichero no es un PDF ni una foto que se pueda abrir. Prueba con otro.')
    }
    await llamar(db, 'conta_renta_papel_subido', { p_enlace: enlace, p_papel: p.id, p_tipo: tipo, p_bytes: dentro.length })
    return json(200, { ok: true, estado: 'dentro' })
  }
  if (b.accion === 'quitar') {
    const ruta = await llamar<string | null>(db, 'conta_renta_papel_quitar', { p_enlace: enlace, p_papel: b.papel })
    if (ruta) await borrar(db, [ruta])
    return json(200, { ok: true, estado: 'dentro' })
  }
  return mal('No se sabe qué hacer con eso.')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return mal('Solo POST.', 405)
  try {
    const crudo = await req.text()
    if (crudo.length > 60_000) return mal('Lo que has escrito es demasiado largo.', 413)
    let b: unknown
    try { b = JSON.parse(crudo) } catch { return mal('No se entiende la petición.') }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return mal('No se entiende la petición.')
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    return await atender(db, b as Record<string, unknown>)
  } catch (e) {
    if (e instanceof Dicho) return mal(e.message)
    console.error('[conta-renta-papeles]', e instanceof Error ? e.name : 'fallo')
    return mal(AHORA_NO, 503)
  }
})
