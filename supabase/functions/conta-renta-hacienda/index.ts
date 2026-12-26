// supabase/functions/conta-renta-hacienda/index.ts
//
// REN22 y REN24 (25/12) · Lo que Renta habla con Hacienda: traer los datos fiscales de una renta abierta, y presentarla. No avisa a nadie.
//
//   · { cuenta }        ¿está lista?  → { lista, entorno, ejercicios, presenta }
//   · { declaracion }   los datos fiscales de sus declarantes → { lista, personas: [{ id, papel, ok, fichero | motivo, mensaje }] }
//   · { presentar, xml }  presenta ESA renta con ese fichero (presentar.ts) → { estado, mensaje, csv?, errores? }. No se puede deshacer.
//
// La persona sale de su sesión y tiene que llevar Renta en ese despacho; el NIF sale de la ficha del cliente, nunca de lo que llega.
//
// APAGADA mientras no estén sus secretos, que pone Julio: RENTA_CLAVE_PEM y RENTA_CERT_PEM (el certificado del despacho, al que apodera el cliente),
// RENTA_CUENTA (el único despacho que lo puede usar) y RENTA_ENTORNO («real», o «doble» para el entorno de pruebas, que no llama a nadie ni pide
// certificado). Presentar pide además RENTA_PRESENTA = «si», y solo con el entorno «real». La clave no sale de aquí y no va a la base; en el registro no se escriben ni NIF ni datos.
import forge from 'npm:node-forge@1.3.1'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { LlamadaFallida } from '../_shared/certificados/mtls.ts'
import { firmanteDelPem } from '../_shared/certificados/leerP12.ts'
import { HaciendaAeat } from '../_shared/hacienda/puerta.ts'
import { presentar, type Envio } from './presentar.ts'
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

/** Lo que ha dicho la base con sus palabras; lo demás es un fallo nuestro. */
class Dicho extends Error {}
const laPrimera = (data: unknown, error: { message: string } | null) => { if (error) throw error.message.startsWith('RENTA') ? new Dicho(error.message.replace(/^RENTA · /, '')) : new Error('base'); return data }

async function presentarla(quien: string, declaracion: string, r: { cuenta: string; ejercicio: number; personas: { papel: string; nif: string | null }[] }, xml: string) {
  const material = { cert: env('RENTA_CERT_PEM'), key: env('RENTA_CLAVE_PEM') }
  const huella = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(xml)))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const hacienda = new HaciendaAeat('produccion', { crearCliente: (m) => Deno.createHttpClient({ cert: m.cert, key: m.key }), pedir: (url, init) => fetch(url, init as RequestInit) },
    (url) => fetch(url, { signal: AbortSignal.timeout(20_000) }))
  return await presentar(xml, { nif: r.personas.find((p) => p.papel === 'declarante')?.nif ?? null, ejercicio: r.ejercicio }, {
    hacienda, material, firmante: firmanteDelPem(forge, material.cert),
    abrir: async (f) => { const x = await srv.rpc('conta_renta_envio_abrir', { p_declaracion: declaracion, p_quien: quien, p_resultado_cents: f.resultadoCents, p_modalidad: f.modalidad, p_huella: huella }); return laPrimera(x.data, x.error) as Envio },
    cerrar: async (envio, estado, csv, errores) => { const x = await srv.rpc('conta_renta_envio_cerrar', { p_envio: envio, p_estado: estado, p_csv: csv, p_errores: errores }); laPrimera(null, x.error) },
    guardarPdf: async (envio, csv, pdf) => {
      const ruta = `${r.cuenta}/${declaracion}/justificante-${csv}.pdf`, x = await srv.storage.from('conta-renta').upload(ruta, pdf, { contentType: 'application/pdf' })
      if (x.error) throw new Error('almacén')
      laPrimera(null, (await srv.from('conta_renta_envio').update({ ruta_pdf: ruta }).eq('id', envio)).error)
    },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  try {
    const { cuenta, declaracion: pedida, presentar: aPresentar, xml } = await req.json().catch(() => ({})) as { cuenta?: string; declaracion?: string; presentar?: string; xml?: string }
    const declaracion = aPresentar ?? pedida
    const suya = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    if (!declaracion) {
      const { data: puede, error } = await suya.rpc('conta_renta_puedo', { p_cuenta: cuenta })
      if (error || puede !== true) return json({ error: 'No llevas Renta en este despacho.' }, 403)
      const entorno = await entornoDe(cuenta!)
      return json({ lista: !!entorno, entorno, ejercicios: EJERCICIOS, presenta: entorno === 'real' && env('RENTA_PRESENTA') === 'si' })
    }
    const { data, error } = await suya.rpc('conta_renta_fiscal_pedir', { p_declaracion: declaracion })
    if (error) return json({ error: error.message }, 403)
    const r = data as { cuenta: string; ejercicio: number; personas: { id: string; papel: string; nif: string | null }[] }
    const entorno = await entornoDe(r.cuenta)
    if (aPresentar) {
      if (entorno !== 'real' || env('RENTA_PRESENTA') !== 'si') return json({ estado: 'no_enviada', mensaje: 'Todavía no se presenta desde Sumied. No se ha enviado nada.' })
      const { data: u } = await suya.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, ''))
      if (!u.user || typeof xml !== 'string') return json({ estado: 'no_enviada', mensaje: 'Falta el fichero de la renta. No se ha enviado nada.' })
      try {
        const x = await presentarla(u.user.id, declaracion, r, xml)
        console.log(`[conta-renta-hacienda] presentar: ${x.estado}`)
        return json(x)
      } catch (e) { if (e instanceof Dicho) return json({ estado: 'no_enviada', mensaje: `${e.message} No se ha enviado nada.` }); throw e }
    }
    if (!entorno) return json({ lista: false })
    const personas = await Promise.all(r.personas.map(async ({ id, papel, nif }) =>
      ({ id, papel, ...(nif ? await traer(entorno, nif, r.ejercicio) : { ok: false, motivo: 'no_identificado', mensaje: 'No tiene un NIF válido en su ficha.' }) })))
    console.log(`[conta-renta-hacienda] ${entorno}: ${personas.map((p) => (p.ok ? 'ok' : (p as { motivo: string }).motivo)).join(', ')}`)
    return json({ lista: true, entorno, personas })
  } catch (e) {
    console.error(`[conta-renta-hacienda] ${e instanceof Error ? e.name : 'error'}`)
    return json({ error: 'No se ha podido hablar con Hacienda. Si la estabas presentando, vuelve a pulsar en unos minutos: se comprueba antes de mandar otra.' }, 500)
  }
})
