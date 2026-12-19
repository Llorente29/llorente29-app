// supabase/functions/conta-crm-correo/index.ts
//
// TAV1 · Reparte los correos internos de tareas (resumen de la mañana y aviso al vencer un paso o una tarea).
// verify_jwt = false, con una sola puerta: { accion: 'repasar' } con x-cron-secret (lo despierta la base al poner correos en la
// cola, conta_crm_correo_ciclo, cada 5 minutos). Reclama la cola (conta_crm_correo_reclamar: el correo de la persona se lee en la
// base, nunca del cuerpo de la petición), manda cada uno por Resend y apunta cómo fue (conta_crm_correo_resultado).
// Solo a personas de Sumied (perfil activo de esa cuenta). Una cuenta de demo no manda nada (puerta).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { cuentaPuedeSalir, EN_LA_DEMO } from '../_shared/puerta.ts'

const FROM = 'Sumied <no-reply@folvy.app>'
const RESEND = 'https://api.resend.com/emails'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** El texto plano de la base, en HTML sencillo: líneas «•» como lista, mayúsculas con «:» como título. */
export function aHtml(texto: string): string {
  const out: string[] = []
  let lista = false
  for (const l of texto.split('\n')) {
    if (l.startsWith('• ')) {
      if (!lista) { out.push('<ul style="padding-left:18px;margin:4px 0">'); lista = true }
      out.push(`<li style="margin:3px 0">${esc(l.slice(2))}</li>`)
      continue
    }
    if (lista) { out.push('</ul>'); lista = false }
    if (!l.trim()) continue
    const titulo = /^[A-ZÁÉÍÓÚÑ0-9 ()]+( \([a-zá-ú]+\))?:$/.test(l)
    out.push(titulo ? `<p style="margin:14px 0 2px;font-weight:600;color:${l.startsWith('EN ROJO') ? '#dc2626' : '#111'}">${esc(l)}</p>` : `<p style="margin:4px 0">${esc(l)}</p>`)
  }
  if (lista) out.push('</ul>')
  return `<div style="font-family:system-ui,sans-serif;font-size:14px;color:#222;max-width:560px">${out.join('')}</div>`
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Solo POST.' })
  const cron = Deno.env.get('CRON_SECRET')
  if (!cron || req.headers.get('x-cron-secret') !== cron) return json(401, { error: 'No autorizado.' })
  const cuerpo = await req.json().catch(() => ({}))
  if (cuerpo?.accion !== 'repasar') return json(400, { error: 'Acción desconocida.' })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const clave = Deno.env.get('RESEND_API_KEY')
  if (!clave) return json(500, { error: 'Falta RESEND_API_KEY.' })

  const { data, error } = await db.rpc('conta_crm_correo_reclamar', { p_lote: 40 })
  if (error) return json(500, { error: 'No se pudo reclamar la cola.' })
  const filas = (data ?? []) as { id: number; account_id: string; para: string; asunto: string; texto: string }[]
  let enviados = 0, fallidos = 0, demo = 0
  for (const f of filas) {
    try {
      if (!(await cuentaPuedeSalir(db, f.account_id))) {
        await db.rpc('conta_crm_correo_resultado', { p_id: f.id, p_ok: true, p_error: EN_LA_DEMO })
        demo++
        continue
      }
      const r = await fetch(RESEND, {
        method: 'POST',
        headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: FROM, to: [f.para], subject: f.asunto, text: f.texto, html: aHtml(f.texto) }),
      })
      if (!r.ok) throw new Error(`Resend ${r.status}`)
      await db.rpc('conta_crm_correo_resultado', { p_id: f.id, p_ok: true })
      enviados++
    } catch (e) {
      fallidos++
      await db.rpc('conta_crm_correo_resultado', { p_id: f.id, p_ok: false, p_error: e instanceof Error ? e.message : 'error' })
    }
  }
  return json(200, { reclamados: filas.length, enviados, fallidos, demo })
})
