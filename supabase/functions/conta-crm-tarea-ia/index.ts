// supabase/functions/conta-crm-tarea-ia/index.ts
//
// CRMI1 · La IA en las tareas. verify_jwt = true: la llama la pantalla con la sesión de quien pulsa.
//   POST { cuenta, que: 'pasos' | 'resumen', tarea }   ·   POST { cuenta, que: 'dictado', texto }
// Se lee CON LA SESIÓN de quien pide (conta_crm_tarea_ia_material, SECURITY INVOKER: solo lo que esa persona ve) y se apunta
// con ella (conta_crm_tarea_ia_guardar). El tope del día lo pone la base. Devuelve una PROPUESTA: aquí no se crea ni se
// cambia ninguna tarea, y nada sale a un cliente. De un dictado se apunta cuántas tareas salieron, nunca lo dictado.
// El modelo: CRM_TAREA_IA_MODELO o, si no, Claude Haiku 5.5 (como los demás resúmenes del CRM). La clave: ANTHROPIC_API_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0'
import { corsHeaders } from '../_shared/cors.ts'
import { ESQUEMAS, instrucciones, limpiarDictado, limpiarPasos, limpiarResumen, QUES, textoParaIA, type MaterialTarea, type QueIa } from '../_shared/crm/tareaIa.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const CLAVE_IA = Deno.env.get('ANTHROPIC_API_KEY') ?? null
const MODELO = Deno.env.get('CRM_TAREA_IA_MODELO') || 'claude-haiku-5-5'
const UUID = /^[0-9a-f-]{36}$/i

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { ok: false, texto: 'Usa POST.' })
  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { ok: false, texto: 'Sin sesión.' })
  let p: { cuenta?: string; que?: string; tarea?: string; texto?: string }
  try { p = await req.json() } catch { return json(400, { ok: false, texto: 'La petición no se entiende.' }) }
  const que = p.que as QueIa
  if (!p.cuenta || !UUID.test(p.cuenta) || !QUES.includes(que)) return json(400, { ok: false, texto: 'Falta la cuenta o qué hacer.' })
  const tarea = que === 'dictado' ? null : p.tarea && UUID.test(p.tarea) ? p.tarea : null
  if (que !== 'dictado' && !tarea) return json(400, { ok: false, texto: 'Falta la tarea.' })
  const dictado = que === 'dictado' ? String(p.texto ?? '').trim() : ''
  if (que === 'dictado' && dictado.length < 5) return json(400, { ok: false, texto: 'Cuenta primero qué hay que hacer.' })
  if (dictado.length > 4000) return json(400, { ok: false, texto: 'Es demasiado largo: hasta 4.000 letras de una vez.' })

  const db = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } })
  const { data: mat, error: e1 } = await db.rpc('conta_crm_tarea_ia_material', { p_cuenta: p.cuenta, p_que: que, p_tarea: tarea })
  if (e1) return json(e1.code === '42501' ? 403 : e1.code === '54000' ? 429 : 400, { ok: false, texto: e1.message })
  const m = mat as MaterialTarea
  if (que === 'resumen' && !m.mensajes.length) return json(400, { ok: false, texto: 'Todavía no hay mensajes que resumir en esta tarea.' })
  if (!CLAVE_IA) return json(503, { ok: false, texto: 'La IA no está configurada en este entorno (falta la clave de Anthropic).' })

  try {
    const ia = new Anthropic({ apiKey: CLAVE_IA })
    const respuesta = await ia.messages.create({
      model: MODELO,
      max_tokens: 3000,
      system: instrucciones(que),
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMAS[que] } },
      messages: [{ role: 'user', content: textoParaIA(que, m, dictado) }],
    } as Anthropic.MessageCreateParamsNonStreaming)
    if (respuesta.stop_reason === 'refusal') return json(422, { ok: false, texto: 'La IA no ha querido contestar a esto. No se ha cambiado nada.' })
    if (respuesta.stop_reason === 'max_tokens') return json(502, { ok: false, texto: 'La respuesta ha salido demasiado larga y se ha cortado. Prueba con menos texto.' })
    const bloque = respuesta.content.find((b) => b.type === 'text')
    let crudo: unknown = null
    try { crudo = bloque && bloque.type === 'text' ? JSON.parse(bloque.text) : null } catch { crudo = null }
    if (!crudo) return json(502, { ok: false, texto: 'La IA no ha contestado algo que se pueda leer. Vuelve a probar.' })
    const propuesta = que === 'pasos' ? limpiarPasos(crudo, m) : que === 'resumen' ? limpiarResumen(crudo, m) : { tareas: limpiarDictado(crudo, m, dictado) }
    const u = respuesta.usage
    const { error } = await db.rpc('conta_crm_tarea_ia_guardar', {
      p_cuenta: p.cuenta, p_tarea: tarea, p_que: que, p_mensajes: m.mensajes.length, p_modelo: respuesta.model, p_tokens_entrada: u.input_tokens, p_tokens_salida: u.output_tokens,
      p_resultado: que === 'resumen' ? propuesta : { cuantas: que === 'pasos' ? (propuesta as { pasos: string[] }).pasos.length : (propuesta as { tareas: unknown[] }).tareas.length },
    })
    if (error) throw new Error(`No se pudo apuntar: ${error.message}`)
    return json(200, { ok: true, propuesta, mensajes: m.mensajes.length, creado_at: new Date().toISOString() })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(429, { ok: false, texto: 'La IA está saturada ahora mismo. Vuelve a probar en un minuto.' })
    if (e instanceof Anthropic.AuthenticationError) return json(503, { ok: false, texto: 'La clave de Anthropic de Sumied no es válida. Avisa a quien administra Sumied.' })
    if (e instanceof Anthropic.APIError) return json(502, { ok: false, texto: `La IA ha fallado (${e.status ?? 'sin código'}). Vuelve a probar.` })
    console.error('[conta-crm-tarea-ia]', e instanceof Error ? e.message : String(e))
    return json(500, { ok: false, texto: e instanceof Error ? e.message : String(e) })
  }
})
