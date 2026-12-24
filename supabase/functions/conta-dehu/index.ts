// supabase/functions/conta-dehu/index.ts
//
// DEH1 · Recoge de la DEHú lo pendiente de los clientes que han firmado su autorización y lo apunta en el buzón, SIN ABRIR nada (lema.ts).
//
//   · El cron de madrugada (x-cron-secret): sigue con los que tocan hoy hasta que se acaba el tiempo; la pasada siguiente coge el resto.
//   · Una persona que administra los ajustes ({ cuenta, probar: party_id | null }): dice cómo está la conexión y, con un cliente, pregunta por él y
//     contesta cuántas tiene pendientes. No apunta nada.
//
// APAGADA mientras no estén sus secretos: DEHU_CLAVE_PEM y DEHU_CERT_PEM (quien recoge), DEHU_CUENTA (el único despacho que los puede usar: con la
// llave de uno no se pregunta por los clientes de otro) y DEHU_ENTORNO («real»; si no, pruebas). En pruebas el cron no hace nada: no se mezclan
// envíos inventados con los de verdad. La clave no sale de aquí, no va a la base y no se escribe en ningún registro; los NIF y los asuntos, tampoco.
// verify_jwt = false: la llave del cron o la sesión de la persona se comprueban aquí.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { abrirLlave, DIRECCION, FalloDehu, localizar, type Entorno, type Llave } from './lema.ts'

const env = (k: string) => (Deno.env.get(k) ?? '').trim()
const srv = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const ENTORNO: Entorno = env('DEHU_ENTORNO') === 'real' ? 'real' : 'pruebas'
const TOPE_MS = 110_000
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const conLlave = () => !!(env('DEHU_CLAVE_PEM') && env('DEHU_CERT_PEM') && env('DEHU_CUENTA'))

/** Un error 500 trae dentro el porqué (un Fault): se lee igual. La DEHú pide «Expect: 100-continue» y el tamaño, que lo pone fetch al ser un texto. */
async function preguntar(xml: string): Promise<string> {
  const r = await fetch(DIRECCION[ENTORNO], { method: 'POST', headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: '""', Expect: '100-continue' }, body: xml, signal: AbortSignal.timeout(20_000) })
  const t = await r.text()
  if (!r.ok && r.status !== 500) throw new FalloDehu(String(r.status), `La DEHú no responde bien (${r.status})`, true)
  return t
}
const dicho = (e: unknown) => e instanceof FalloDehu ? e.message : e instanceof DOMException && e.name === 'TimeoutError' ? 'La DEHú no ha contestado a tiempo' : 'No se ha podido preguntar a la DEHú'

async function recoger(): Promise<Record<string, unknown>> {
  if (!conLlave() || ENTORNO !== 'real') return { apagada: true }
  const cuenta = env('DEHU_CUENTA')
  if (!(await cuentaPuedeSalir(srv, cuenta))) return { apagada: true, demo: true }
  const t0 = Date.now(), llave: Llave = await abrirLlave(env('DEHU_CLAVE_PEM'), env('DEHU_CERT_PEM'))
  const { data, error } = await srv.rpc('conta_cyn_dehu_toca', { p_cuenta: cuenta })
  if (error) throw new Error(`no se ha podido leer a quién toca (${error.code ?? '?'})`)
  const cola = [...(data as { party_id: string; nif: string }[])], n = { consultados: 0, nuevas: 0, fallos: 0, parada: '' }
  const uno = async () => {
    for (let c = cola.shift(); c && !n.parada && Date.now() - t0 < TOPE_MS; c = cola.shift()) {
      let envios: unknown[] = [], fallo: string | null = null
      try { envios = await localizar(c.nif, preguntar, llave) } catch (e) {
        // Lo que es de todos (certificado, cupo) para la pasada y no se le apunta a este cliente: se le vuelve a preguntar.
        if (e instanceof FalloDehu && e.parar) { n.parada = e.codigo || 'sin código'; return }
        fallo = dicho(e)
      }
      const r = await srv.rpc('conta_cyn_dehu_apuntar', { p_cuenta: cuenta, p_party: c.party_id, p_envios: envios, p_fallo: fallo })
      if (r.error) throw new Error(`no se ha podido apuntar (${r.error.code ?? '?'})`)
      n.consultados++; n.nuevas += r.data as number; if (fallo) n.fallos++
    }
  }
  await Promise.all([uno(), uno(), uno()])
  return { ...n }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  try {
    if (req.headers.has('x-cron-secret')) {
      if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return json({ error: 'no autorizado' }, 401)
      const r = await recoger()
      console.log(`[conta-dehu] ${JSON.stringify(r)}`)
      if (r.parada) console.error(`[conta-dehu] parada por la DEHú: ${r.parada}`)
      return json(r, r.parada ? 502 : 200)
    }
    const { cuenta, probar } = await req.json().catch(() => ({})) as { cuenta?: string; probar?: string | null }
    const suya = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    const { data: admin, error } = await suya.rpc('conta_cyn_dehu_puede', { p_cuenta: cuenta })
    if (error || admin !== true) return json({ error: 'Lo prueba quien administra los ajustes del despacho.' }, 403)
    if (!conLlave() || env('DEHU_CUENTA') !== cuenta || !(await cuentaPuedeSalir(srv, cuenta))) return json({ lista: false })
    if (!probar) return json({ lista: true, entorno: ENTORNO })
    const { data: p } = await srv.from('party').select('tax_id').eq('id', probar).eq('account_id', cuenta).maybeSingle()
    const nif = String(p?.tax_id ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^ES(?=[A-Z0-9]{9}$)/, '')
    if (!/^[A-Z0-9]{9}$/.test(nif)) return json({ error: 'Ese cliente no tiene un NIF válido en su ficha.' }, 400)
    try {
      const envios = await localizar(nif, preguntar, await abrirLlave(env('DEHU_CLAVE_PEM'), env('DEHU_CERT_PEM')))
      return json({ lista: true, entorno: ENTORNO, pendientes: envios.length })
    } catch (e) { return json({ lista: true, entorno: ENTORNO, error: dicho(e) }) }
  } catch (e) {
    console.error(`[conta-dehu] ${e instanceof Error ? e.message : 'error'}`)
    return json({ error: 'No se ha podido hacer la consulta.' }, 500)
  }
})
