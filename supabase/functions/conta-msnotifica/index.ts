// supabase/functions/conta-msnotifica/index.ts
//
// MSN1 · Lo que manda MsNotifica al recoger una notificación electrónica: un POST con un JSON y un ZIP en base64 con los documentos.
// verify_jwt = false: llama MsNotifica, sin sesión. La puerta es la clave de la dirección (?k=…), que Sumied crea para cada despacho y
// de la que solo guarda la huella; sin una clave viva, 401 y no se guarda nada. MsNotifica no dice si firma sus envíos: cuando se
// sepa, se comprueba también la firma.
//
// Se contesta 200 SOLO cuando el envío está guardado y su notificación en el buzón. Si algo falla, 500: MsNotifica lo repite cada hora, hasta
// cinco veces. Un envío repetido no crea otra notificación (la huella del mensaje es única por cuenta).
// En ningún registro va la clave, un NIF ni el contenido de una notificación.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { unzipSync } from 'npm:fflate@0.8.2'
import { identidad, leerEnvio, nombreVisible, rutaDocumento, tipoMime } from './envio.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const BUCKET = 'conta-crm'
const MAX_CUERPO = 40 * 1024 * 1024
/** El tope del bucket. */
const MAX_DOCUMENTO = 25 * 1024 * 1024
/** Descomprimido, entre todos: más no cabe en la memoria de la función. */
const MAX_TOTAL = 80 * 1024 * 1024

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
async function sha256(b: Uint8Array): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** Los documentos de un ZIP. Uno que no se puede abrir, o que no cabe, no para el envío: se guarda el ZIP y se dice en la notificación. */
function abrir(zipB64: string, avisos: string[]): { nombre: string; bytes: Uint8Array }[] {
  let zip: Uint8Array
  try { zip = deB64(zipB64) } catch { avisos.push('Los documentos han llegado dañados: descárgalos en MsNotifica.'); return [] }
  try {
    let total = 0
    const z = unzipSync(zip, { filter: (f) => {
      if (f.name.endsWith('/')) return false
      total += f.originalSize
      if (total > MAX_TOTAL) throw new Error('demasiado grande')
      return true
    } })
    return Object.entries(z).map(([ruta, bytes]) => ({ nombre: nombreVisible(ruta), bytes }))
  } catch {
    avisos.push('No se ha podido abrir el ZIP de documentos: va adjunto tal como llegó.')
    return [{ nombre: 'documentos.zip', bytes: zip }]
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'usa POST' })
  const clave = new URL(req.url).searchParams.get('k') ?? ''
  if (!/^[0-9a-f]{64}$/.test(clave)) return json(401, { error: 'No.' })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  const { data: dir, error: eDir } = await db.from('conta_msnotifica_direccion').select('account_id')
    .eq('clave_huella', await sha256(new TextEncoder().encode(clave))).is('anulada_at', null).maybeSingle()
  if (eDir) { console.error('[conta-msnotifica] no se ha podido comprobar la clave:', eDir.code ?? ''); return json(500, { error: 'No se ha podido comprobar la dirección.' }) }
  if (!dir) return json(401, { error: 'No.' })
  const cuenta = dir.account_id as string

  if (Number(req.headers.get('content-length') ?? 0) > MAX_CUERPO) return json(413, { error: 'El envío pasa de 40 MB.' })
  const bruto = new Uint8Array(await req.arrayBuffer())
  if (bruto.length > MAX_CUERPO) return json(413, { error: 'El envío pasa de 40 MB.' })
  let datos: unknown
  try { datos = JSON.parse(new TextDecoder().decode(bruto)) } catch { return json(400, { error: 'No es JSON.' }) }

  const envio = leerEnvio(datos)
  const quien = identidad(envio.cuerpo)
  const huella = await sha256(quien === null ? bruto : new TextEncoder().encode(quien))
  const avisos: string[] = []
  const documentos = envio.zips.flatMap((z) => abrir(z, avisos))
  for (const s of envio.sueltos) {
    try { documentos.push({ nombre: s.nombre, bytes: deB64(s.base64) }) } catch { avisos.push('El documento ha llegado dañado: descárgalo en MsNotifica.') }
  }
  const archivos: { ruta: string; nombre: string; tipo_mime: string; bytes: number }[] = []
  for (const d of documentos) {
    if (d.bytes.length > MAX_DOCUMENTO) { avisos.push(`«${d.nombre}» pasa de 25 MB y no se ha guardado: descárgalo en MsNotifica.`); continue }
    const ruta = rutaDocumento(cuenta, huella, archivos.length + 1, d.nombre)
    const tipo = tipoMime(d.nombre)
    const { error } = await db.storage.from(BUCKET).upload(ruta, d.bytes, { contentType: tipo, upsert: true })
    if (error) { console.error('[conta-msnotifica] no se ha podido guardar un documento:', error.message); return json(500, { error: 'No se han podido guardar los documentos.' }) }
    archivos.push({ ruta, nombre: d.nombre, tipo_mime: tipo, bytes: d.bytes.length })
  }

  const { data, error } = await db.rpc('conta_msnotifica_apuntar', {
    p_cuenta: cuenta, p_huella: huella, p_cuerpo: envio.cuerpo, p_nifs: envio.nifs, p_archivos: archivos, p_avisos: avisos,
  })
  if (error) { console.error('[conta-msnotifica] no se ha podido apuntar:', error.code ?? ''); return json(500, { error: 'No se ha podido apuntar la notificación.' }) }
  const r = data as { resultado: string; party_id?: string | null }
  console.log(`[conta-msnotifica] ${r.resultado} · ${archivos.length} documentos${r.resultado === 'creada' && !r.party_id ? ' · sin cliente' : ''}`)
  return json(200, { ok: true, repetida: r.resultado === 'repetida' })
})
