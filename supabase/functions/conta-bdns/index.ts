// supabase/functions/conta-bdns/index.ts
//
// SUB1 · Lee cada madrugada las convocatorias que publica la Base de Datos Nacional de Subvenciones y las guarda en conta_cyn_bdns. Es una web pública y sin
// clave: solo se pide la lista por fechas y el detalle por su número. NO SALE NINGÚN DATO DE NINGÚN CLIENTE NI DEL DESPACHO, y no se manda nada a nadie: el
// cruce con los clientes se hace después, dentro de la base.
//
// Solo el cron (x-cron-secret). Cada pasada trabaja hasta que se acaba su tiempo y la siguiente sigue por donde quedó. De dos en dos y sin insistir: la web
// corta a quien pregunta demasiado deprisa.
// verify_jwt = false: la llave del cron se comprueba aquí.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { leerDetalle, leerLista, tramos, urlDetalle, urlLista, type FilaIndice } from './leer.ts'

const env = (k: string) => (Deno.env.get(k) ?? '').trim()
const srv = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
const TOPE_MS = 110_000
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** La web pide parar (429) o no está (5xx): se acaba la pasada, y no se le apunta el fallo a esa convocatoria. */
class Parar extends Error {}

async function pedir(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) })
  if (r.status === 429 || r.status >= 500) { await r.body?.cancel(); throw new Parar(`la BDNS contesta ${r.status}`) }
  if (!r.ok) { await r.body?.cancel(); throw new Error(`la BDNS contesta ${r.status}`) }
  return await r.json()
}
async function llamar<T>(nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await srv.rpc(nombre, args)
  if (error) throw new Error(`${nombre}: ${error.code ?? '?'}`)
  return data as T
}

async function pasada(): Promise<Record<string, unknown>> {
  const t0 = Date.now(), queda = () => Date.now() - t0 < TOPE_MS, n = { nuevas: 0, leidas: 0, fuera: 0, fallos: 0, parada: '' }
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' })
  try {
    // 1 · La lista: los tramos van en orden, y uno a medias se repite en la pasada siguiente. La primera vez son 45 días: se le deja la mitad del tiempo.
    for (const [a, b] of tramos(await llamar<string>('conta_cyn_bdns_desde'), hoy)) {
      const filas: FilaIndice[] = []
      for (let p = 0, sigue = true; sigue; p++) {
        if (Date.now() - t0 > TOPE_MS / 2) break
        const l = leerLista(await pedir(urlLista(a, b, p)))
        filas.push(...l.filas); sigue = !l.ultima && p < 100
      }
      if (filas.length) n.nuevas += await llamar<number>('conta_cyn_bdns_indice', { p_filas: filas })
      if (Date.now() - t0 > TOPE_MS / 2) break
    }
    // 2 · El detalle.
    const cola = (await llamar<{ numero: string }[]>('conta_cyn_bdns_toca', { p_tope: 1500 })).map((x) => x.numero)
    const uno = async () => {
      for (let numero = cola.shift(); numero && !n.parada && queda(); numero = cola.shift()) {
        let datos: Record<string, unknown> | null = null, fallo: string | null = null
        try { datos = leerDetalle(await pedir(urlDetalle(numero))) } catch (e) {
          if (e instanceof Parar) { n.parada ||= e.message; return }
          fallo = e instanceof Error ? e.message.slice(0, 200) : 'fallo'
        }
        await llamar('conta_cyn_bdns_apuntar', { p_numero: numero, p_datos: datos, p_fallo: fallo })
        if (fallo) n.fallos++; else if (datos?.fuera_por) n.fuera++; else n.leidas++
      }
    }
    await Promise.all([uno(), uno()])
  } catch (e) { if (e instanceof Parar) n.parada = e.message; else throw e }
  return n
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return json({ error: 'no autorizado' }, 401)
  try {
    const r = await pasada()
    console.log(`[conta-bdns] ${JSON.stringify(r)}`)
    // Si todo lo leído falla, la web ha cambiado: se dice en alto.
    const mal = (r.fallos as number) > 5 && !r.leidas && !r.fuera
    if (mal) console.error('[conta-bdns] ningún detalle se entiende: la BDNS ha cambiado de forma')
    return json(r, r.parada || mal ? 502 : 200)
  } catch (e) {
    console.error(`[conta-bdns] ${e instanceof Error ? e.message : 'error'}`)
    return json({ error: 'No se ha podido leer la BDNS.' }, 500)
  }
})
