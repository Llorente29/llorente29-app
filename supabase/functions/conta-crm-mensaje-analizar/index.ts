// supabase/functions/conta-crm-mensaje-analizar/index.ts
//
// TAUTO · Tareas que se crean solas. verify_jwt = false: SOLO la llama el servidor (el reloj conta-crm-analisis cada 5
// minutos, conta_crm_analisis_minuto) con x-cron-secret. POST { accion: 'analizar' | 'activar' }. «activar» es el primer
// toque tras desplegarla: enciende el análisis en la base (sin clave de Anthropic contesta 503 y no lo enciende).
// Reclama lotes de la cola (conta_crm_analisis_reclamar), pregunta a la IA por cada grupo y guarda lo que valida
// (conta_crm_analisis_guardar, que vuelve a validar y crea o une las tareas con el responsable de FD10). Un fallo de la
// IA en un grupo no para el lote: ese grupo vuelve a la cola (conta_crm_analisis_fallo; al tercero, error escrito).
// Nada se envía a clientes. El texto del cliente es dato no fiable (ver _shared/crm/analisisMensaje.ts).
// El modelo: CRM_ANALISIS_MODELO o, si no, el mismo Haiku que el resumen del chat (conta-crm-chat-resumen).
import { createClient } from 'npm:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0'
import { corsHeaders } from '../_shared/cors.ts'
import { ESQUEMA, instrucciones, textoDelGrupo, validarTareas, type Grupo } from '../_shared/crm/analisisMensaje.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? null
const CLAVE_IA = Deno.env.get('ANTHROPIC_API_KEY') ?? null
const MODELO = Deno.env.get('CRM_ANALISIS_MODELO') || 'claude-haiku-5-5'
const LOTE = 20
const VUELTAS = 5          // como mucho 5 lotes por llamada (100 grupos)
const PLAZO_MS = 110_000   // y sin pasar de ~2 minutos

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const hoyMadrid = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { ok: false, texto: 'Usa POST.' })
  if (!CRON || req.headers.get('x-cron-secret') !== CRON) return json(401, { ok: false, texto: 'Solo el servidor.' })
  if (!CLAVE_IA) return json(503, { ok: false, texto: 'Falta la clave de Anthropic en este entorno: la cola espera.' })

  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  let accion = 'analizar'
  try { accion = ((await req.json()) as { accion?: string }).accion ?? 'analizar' } catch { /* sin cuerpo: analizar */ }
  if (accion === 'activar') {
    // El primer toque del reloj tras desplegar: que la base empiece a encolar desde ahora (sin retroactivo).
    const { data, error } = await db.rpc('conta_crm_analisis_activar')
    if (error) return json(500, { ok: false, texto: `No se pudo encender: ${error.message}` })
    return json(200, { ok: true, texto: data })
  }
  if (accion !== 'analizar') return json(400, { ok: false, texto: 'Acción desconocida.' })
  const ia = new Anthropic({ apiKey: CLAVE_IA })
  const inicio = Date.now()
  const cuenta = { grupos: 0, creadas: 0, unidas: 0, tumbas: 0, descartadas: 0, fallos: 0 }

  const fallo = async (ids: string[], texto: string) => {
    cuenta.fallos++
    const { error } = await db.rpc('conta_crm_analisis_fallo', { p_ids: ids, p_error: texto })
    if (error) console.error('[conta-crm-mensaje-analizar] fallo sin guardar', error.message)
  }

  for (let v = 0; v < VUELTAS && Date.now() - inicio < PLAZO_MS; v++) {
    const { data, error } = await db.rpc('conta_crm_analisis_reclamar', { p_lote: LOTE })
    if (error) return json(500, { ok: false, texto: `No se pudo leer la cola: ${error.message}`, ...cuenta })
    const grupos = (data ?? []) as Grupo[]
    if (!grupos.length) break
    for (const g of grupos) {
      cuenta.grupos++
      const hoy = hoyMadrid()
      try {
        const { texto } = textoDelGrupo(g)
        const r = await ia.messages.create({
          model: MODELO,
          max_tokens: 1500,
          system: instrucciones(hoy),
          output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
          messages: [{ role: 'user', content: texto }],
        } as Anthropic.MessageCreateParamsNonStreaming)
        if (r.stop_reason === 'refusal') { await fallo(g.ids, 'La IA no ha querido analizar el mensaje.'); continue }
        if (r.stop_reason === 'max_tokens') { await fallo(g.ids, 'La respuesta de la IA salió cortada.'); continue }
        const bloque = r.content.find((b) => b.type === 'text')
        let crudo: unknown = null
        try { crudo = bloque && bloque.type === 'text' ? JSON.parse(bloque.text) : null } catch { crudo = null }
        if (!crudo) { await fallo(g.ids, 'La IA no devolvió un JSON legible.'); continue }
        const { validas, descartes } = validarTareas(crudo, hoy)
        const { data: res, error: e2 } = await db.rpc('conta_crm_analisis_guardar', {
          p_ids: g.ids, p_resultado: { tareas: validas, crudo }, p_descartes: descartes,
          p_modelo: r.model, p_tokens_entrada: r.usage.input_tokens, p_tokens_salida: r.usage.output_tokens,
        })
        if (e2) { await fallo(g.ids, `No se pudo guardar: ${e2.message}`); continue }
        const x = res as { creadas: number; unidas: number; tumbas: number; descartadas: number }
        cuenta.creadas += x.creadas; cuenta.unidas += x.unidas; cuenta.tumbas += x.tumbas; cuenta.descartadas += x.descartadas
      } catch (e) {
        const texto = e instanceof Anthropic.APIError ? `La IA ha fallado (${e.status ?? 'sin código'}).` : (e instanceof Error ? e.message : String(e))
        await fallo(g.ids, texto)
        // La clave no vale: no tiene sentido seguir quemando intentos del resto.
        if (e instanceof Anthropic.AuthenticationError) return json(503, { ok: false, texto: 'La clave de Anthropic no es válida.', ...cuenta })
      }
    }
  }
  console.log('[conta-crm-mensaje-analizar]', JSON.stringify(cuenta))
  return json(200, { ok: true, ...cuenta })
})
