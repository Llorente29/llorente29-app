// supabase/functions/conta-cegid-clientes-noche/index.ts
//
// F3e (12/12) · LA LISTA DE CLIENTES DE ERP10 (API DiezREC), CADA NOCHE. SOLO LEE ERP10: nunca escribe nada allí.
// La despierta pg_cron (conta_cegid_clientes_despertar, 04:40 de Madrid, después de la lectura de GoCardless) con el
// secreto del servidor (x-cron-secret = CRON_SECRET), una llamada por empresa: { company_id }.
//
// Lee el listado de clientes página a página (/api/Customers, 200 por página) y lo guarda en conta_cegid_cliente sin
// borrar nada y sin tocar los conceptos fijos (plan.ts). Hasta hoy esta copia solo se leía a mano: la de QBO era del 03/12
// y tres clientes que ya existían en ERP10 salían «sin código de cliente» en «Facturar el mes».
//
// Contesta 200 con { ok, leidos, nuevos, frase } o { error } en palabras (regla 8). En el registro, nada de lo leído.
// verify_jwt = false (config.toml): no la llama ninguna persona, solo el servidor con su secreto.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { conexion } from '../_shared/diezConexion.ts'
import { FalloDiezRec } from '../_shared/diezRec.ts'
import { fraseClientes, planClientes } from './plan.ts'

type Fila = Record<string, unknown>
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const TOPE_PAGINAS = 100

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  const secreto = Deno.env.get('CRON_SECRET') ?? ''
  if (!secreto || req.headers.get('x-cron-secret') !== secreto) return json({ error: 'Esto lo lanza el servidor cada noche.' }, 403)
  let b: Fila = {}
  try { b = await req.json() } catch { /* vacío */ }
  const companyId = typeof b.company_id === 'string' && /^[0-9a-f-]{36}$/i.test(b.company_id) ? b.company_id : ''
  if (!companyId) return json({ error: 'Falta la empresa (company_id).' }, 400)

  const srv = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: co } = await srv.from('company').select('id, account_id').eq('id', companyId).maybeSingle()
  if (!co) return json({ error: 'La empresa no existe.' }, 404)
  const cuenta = String((co as Fila).account_id)
  if (!(await cuentaPuedeSalir(srv, cuenta))) return json({ ok: true, leidos: 0, nuevos: 0, frase: 'Cuenta de demostración: no se entra en ERP10.' })
  const c = await conexion(srv, cuenta, companyId)
  if ('error' in c) return json({ error: c.error }, c.status)

  try {
    // Lo que ya hay (regla 9: cuenta y empresa), para contar los nuevos.
    const antes = new Set<number>()
    for (let i = 0; ; i += 1000) {
      const { data, error } = await srv.from('conta_cegid_cliente').select('codigo').eq('account_id', cuenta).eq('company_id', companyId).order('codigo').range(i, i + 999)
      if (error) return json({ error: `No se ha podido leer la copia de clientes de ERP10: ${error.message}` }, 500)
      const xs = (data ?? []) as Fila[]
      for (const x of xs) antes.add(Number(x.codigo))
      if (xs.length < 1000) break
    }
    // La lista entera de ERP10, antes de guardar nada: si falla a medias, no se guarda nada a medias.
    const paginas: Fila[][] = []
    for (let p = 0; ; p++) {
      if (p >= TOPE_PAGINAS) return json({ error: `ERP10 tiene más de ${TOPE_PAGINAS} páginas de clientes: se para sin guardar.` }, 502)
      const pag = await c.cliente.pagina('clientes', p)
      paginas.push(pag.filas)
      if (pag.ultima) break
    }
    const plan = planClientes(paginas, antes, { company_id: companyId, account_id: cuenta, leido_at: new Date().toISOString() })
    for (let i = 0; i < plan.filas.length; i += 500) {
      const { error } = await srv.from('conta_cegid_cliente').upsert(plan.filas.slice(i, i + 500), { onConflict: 'company_id,codigo' })
      if (error) return json({ error: `No se ha podido guardar la lista de clientes de ERP10: ${error.message}` }, 500)
    }
    const frase = fraseClientes(plan)
    console.log(JSON.stringify({ f3e: 'clientes_erp10', empresa: companyId, leidos: plan.leidos, nuevos: plan.nuevos.length }))
    return json({ ok: true, leidos: plan.leidos, nuevos: plan.nuevos.length, frase })
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e)
    console.error(JSON.stringify({ f3e: 'clientes_erp10_no', empresa: companyId, error: m }))
    return json({ error: `No se han podido leer los clientes de ERP10: ${m}` }, e instanceof FalloDiezRec ? 502 : 500)
  }
})
