// supabase/functions/conta-identificacion/index.ts
//
// Lo que hace un cliente nuevo en el enlace de su alta (identificarme.html): decir quién es y subir su documento, sin cuenta. verify_jwt = false:
// lo que vale es la llave del enlace, que se comprueba en CADA petición (conta_alta_entrar: caduca, y se cierra al enviarlo).
//
//   POST { accion, t, … }
//     entrar : de qué despacho es y qué documentos hay subidos. Nunca devuelve lo que el cliente escribió.
//     pedir  : { que, nombre, tipo, bytes } una dirección de un solo uso para subir UN documento al almacén privado «conta-identificacion».
//     hecho  : { papel } ya ha llegado: se mira que sea de verdad un PDF o una foto; si no lo es, se borra.
//     quitar : { papel } uno subido por error, mientras el despacho no lo haya abierto.
//     enviar : { datos, iban, acepta } se lo da al despacho. Si el despacho le pidió algo más, basta con { respuesta }.
//
// No manda nada a nadie ni devuelve ningún documento. En ningún registro va una llave, un nombre ni un dato de identidad.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { esQuePapel, leerIdentificacion, loQueFalta } from '../_shared/identificacion/datos.ts'
import { nombreSeguro } from '../_shared/portal/portal.ts'
import { BYTES_PAPEL, tipoDe, tipoPorDentro } from '../_shared/renta/papeles.ts'

const ALMACEN = 'conta-identificacion'
const cabeceras = { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cabeceras })
const mal = (frase: string, status = 400) => json(status, { ok: false, frase })
const esId = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x)
const hoyMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
const AHORA_NO = 'Ahora mismo no se puede. Inténtalo de nuevo en unos minutos.'

/** Las frases que escriben nuestras funciones se enseñan; un error técnico, no. */
class Dicho extends Error {}
async function llamar<T>(db: SupabaseClient, f: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(f, args)
  if (!error) return data as T
  if (['22023', '53400', 'P0002'].includes(error.code)) throw new Dicho(error.message)
  console.error('[conta-identificacion]', f, error.code)
  throw new Error(f)
}

async function borrar(db: SupabaseClient, ruta: string) {
  const { error } = await db.storage.from(ALMACEN).remove([ruta])
  if (error) console.error('[conta-identificacion] no se ha podido borrar')
}

interface Dentro { estado: string; alta?: string; ya_envio?: boolean; pide_cuenta?: boolean; papeles?: { que: string }[] }

async function atender(db: SupabaseClient, b: Record<string, unknown>, req: Request): Promise<Response> {
  if (typeof b.t !== 'string' || !/^[0-9a-f]{32}$/.test(b.t)) return json(200, { ok: true, estado: 'no_existe' })
  const { alta, ...visto } = await llamar<Dentro>(db, 'conta_alta_entrar', { p_token: b.t })
  if (b.accion === 'entrar' || visto.estado !== 'dentro' || !alta) return json(200, { ok: true, ...visto })

  if (b.accion === 'pedir') {
    const nombre = nombreSeguro(typeof b.nombre === 'string' ? b.nombre : ''), tipo = tipoDe(nombre, typeof b.tipo === 'string' ? b.tipo : ''), bytes = Number(b.bytes)
    if (!esQuePapel(b.que)) return mal('No se sabe de qué es ese documento. Vuelve a abrir el enlace.')
    if (!tipo) return mal('Solo se pueden subir PDF y fotos.')
    if (!Number.isInteger(bytes) || bytes < 1) return mal('Ese fichero está vacío.')
    if (bytes > BYTES_PAPEL) return mal('Ese fichero pasa de 15 MB. Haz una foto con menos calidad o divídelo.')
    const sitio = await llamar<{ id: string; ruta: string }>(db, 'conta_alta_papel_pedir', { p_alta: alta, p_que: b.que, p_nombre: nombre, p_tipo: tipo, p_bytes: bytes })
    const { data, error } = await db.storage.from(ALMACEN).createSignedUploadUrl(sitio.ruta)
    if (error || !data) { console.error('[conta-identificacion] sin dirección para subir'); return mal(AHORA_NO, 503) }
    return json(200, { ok: true, estado: 'dentro', papel: sitio.id, subir: data.signedUrl, tipo })
  }

  if (b.accion === 'enviar') {
    const respuesta = visto.ya_envio && typeof b.respuesta === 'string' ? b.respuesta.trim().slice(0, 1000) : ''
    const d = respuesta ? { respuesta } : leerIdentificacion(b.datos), falta = 'respuesta' in d ? null : loQueFalta(d, visto.papeles ?? [], hoyMadrid())
    if (falta) return mal(falta.frase)
    const iban = visto.pide_cuenta && typeof b.iban === 'string' && b.iban.trim() ? b.iban.slice(0, 60) : null
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || null
    const q = await llamar<Record<string, unknown>>(db, 'conta_alta_enviar', { p_alta: alta, p_datos: d, p_iban: iban, p_acepta_recibos: b.acepta === true, p_ip: ip, p_navegador: req.headers.get('user-agent') })
    return json(200, { ok: true, ...q })
  }

  if (!esId(b.papel)) return mal('Falta decir qué documento es.')
  if (b.accion === 'hecho') {
    const p = await llamar<{ id: string; ruta: string; subido: boolean } | null>(db, 'conta_alta_papel_de', { p_alta: alta, p_papel: b.papel })
    if (!p) return mal('Ese documento ya no está. Súbelo otra vez.')
    if (p.subido) return json(200, { ok: true, estado: 'dentro' })
    const { data, error } = await db.storage.from(ALMACEN).download(p.ruta)
    if (error || !data) return mal('El documento no ha llegado entero. Súbelo otra vez.')
    const dentro = new Uint8Array(await data.arrayBuffer()), tipo = tipoPorDentro(dentro)
    if (!tipo || dentro.length > BYTES_PAPEL) {
      await llamar(db, 'conta_alta_papel_quitar', { p_alta: alta, p_papel: p.id }); await borrar(db, p.ruta)
      return mal('Ese fichero no es un PDF ni una foto que se pueda abrir. Prueba con otro.')
    }
    await llamar(db, 'conta_alta_papel_subido', { p_alta: alta, p_papel: p.id, p_tipo: tipo, p_bytes: dentro.length })
    return json(200, { ok: true, estado: 'dentro' })
  }
  if (b.accion === 'quitar') {
    const ruta = await llamar<string | null>(db, 'conta_alta_papel_quitar', { p_alta: alta, p_papel: b.papel })
    if (ruta) await borrar(db, ruta)
    return json(200, { ok: true, estado: 'dentro' })
  }
  return mal('No se sabe qué hacer con eso.')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return mal('Solo POST.', 405)
  try {
    const crudo = await req.text()
    if (crudo.length > 30_000) return mal('Lo que has escrito es demasiado largo.', 413)
    let b: unknown
    try { b = JSON.parse(crudo) } catch { return mal('No se entiende la petición.') }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return mal('No se entiende la petición.')
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    return await atender(db, b as Record<string, unknown>, req)
  } catch (e) {
    if (e instanceof Dicho) return mal(e.message)
    console.error('[conta-identificacion]', e instanceof Error ? e.name : 'fallo')
    return mal(AHORA_NO, 503)
  }
})
