// supabase/functions/conta-renta-hacienda/index.ts
//
// REN22 (25/12) · Trae de Hacienda los datos fiscales de una renta abierta, para no pedírselos al cliente. SOLO LEE: no presenta nada ni avisa a nadie.
//
//   · { cuenta }        ¿está lista?  → { lista, entorno, ejercicios }
//   · { declaracion }   los datos fiscales de sus declarantes → { lista, personas: [{ id, papel, ok, fichero | motivo, mensaje }] }
//
// La persona sale de su sesión y tiene que llevar Renta en ese despacho; el NIF sale de la ficha del cliente, nunca de lo que llega.
//
// APAGADA mientras no estén sus secretos, que pone Julio: RENTA_CLAVE_PEM y RENTA_CERT_PEM (el certificado del despacho, al que apodera el cliente),
// RENTA_CUENTA (el único despacho que lo puede usar) y RENTA_ENTORNO («real», o «doble» para el entorno de pruebas, que no llama a nadie ni pide
// certificado). La clave no sale de aquí y no va a la base; en el registro no se escriben ni NIF ni datos.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { LlamadaFallida } from '../_shared/certificados/mtls.ts'
import { EJERCICIOS, fiscalesDePrueba, pedirFiscales, type Fiscales } from './hacienda.ts'

const env = (k: string) => (Deno.env.get(k) ?? '').trim()
const srv = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const PRODUCCION = env('SUPABASE_URL').includes('xzmpnchlguibclvxyynt')
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** Los datos inventados, nunca en producción: se confundirían con los de verdad. */
async function entornoDe(cuenta: string): Promise<'real' | 'doble' | null> {
  if (env('RENTA_ENTORNO') === 'doble') return PRODUCCION ? null : 'doble'
  if (env('RENTA_ENTORNO') !== 'real' || !env('RENTA_CLAVE_PEM') || !env('RENTA_CERT_PEM') || env('RENTA_CUENTA') !== cuenta) return null
  return (await cuentaPuedeSalir(srv, cuenta)) ? 'real' : null
}

async function traer(entorno: 'real' | 'doble', nif: string, ejercicio: number): Promise<Fiscales> {
  if (entorno === 'doble') return fiscalesDePrueba({ nif, ejercicio })
  try {
    return await pedirFiscales({ cert: env('RENTA_CERT_PEM'), key: env('RENTA_CLAVE_PEM') }, { nif, ejercicio }, {
      crearCliente: (m) => Deno.createHttpClient({ cert: m.cert, key: m.key }), pedir: (url, init) => fetch(url, init as RequestInit),
    })
  } catch (e) {
    if (e instanceof LlamadaFallida) return { ok: false, motivo: 'no_disponible', mensaje: e.motivo === 'certificado' ? 'No se puede usar el certificado del despacho.' : 'Hacienda no contesta. Prueba más tarde.' }
    throw e
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  try {
    const { cuenta, declaracion } = await req.json().catch(() => ({})) as { cuenta?: string; declaracion?: string }
    const suya = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    if (!declaracion) {
      const { data: puede, error } = await suya.rpc('conta_renta_puedo', { p_cuenta: cuenta })
      if (error || puede !== true) return json({ error: 'No llevas Renta en este despacho.' }, 403)
      const entorno = await entornoDe(cuenta!)
      return json({ lista: !!entorno, entorno, ejercicios: EJERCICIOS })
    }
    const { data, error } = await suya.rpc('conta_renta_fiscal_pedir', { p_declaracion: declaracion })
    if (error) return json({ error: error.message }, 403)
    const r = data as { cuenta: string; ejercicio: number; personas: { id: string; papel: string; nif: string | null }[] }
    const entorno = await entornoDe(r.cuenta)
    if (!entorno) return json({ lista: false })
    const personas = await Promise.all(r.personas.map(async ({ id, papel, nif }) =>
      ({ id, papel, ...(nif ? await traer(entorno, nif, r.ejercicio) : { ok: false, motivo: 'no_identificado', mensaje: 'No tiene un NIF válido en su ficha.' }) })))
    console.log(`[conta-renta-hacienda] ${entorno}: ${personas.map((p) => (p.ok ? 'ok' : (p as { motivo: string }).motivo)).join(', ')}`)
    return json({ lista: true, entorno, personas })
  } catch (e) {
    console.error(`[conta-renta-hacienda] ${e instanceof Error ? e.name : 'error'}`)
    return json({ error: 'No se han podido traer los datos de Hacienda.' }, 500)
  }
})
