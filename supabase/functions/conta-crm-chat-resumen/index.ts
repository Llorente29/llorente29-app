// supabase/functions/conta-crm-chat-resumen/index.ts
//
// CRM22 · Resumen con IA del chat interno. verify_jwt = true: lo llama la pantalla con la sesión de quien pide.
//   POST { cuenta, modo: 'reciente'|'semana'|'hilo'|'pendiente', chat?, raiz?, desde? }
// Todo se lee y se guarda CON LA SESIÓN de quien pide (conta_crm_chat_resumen_material y _guardar): solo entra lo de
// los chats donde está, y el tope del día lo pone la base. Sin mensajes no se llama a la IA.
// El modelo: CRM_RESUMEN_MODELO o, si no, Claude Haiku 5.5 (Julio, 14/12: «no hace falta Opus»). La clave:
// ANTHROPIC_API_KEY (la de Sumied). Lo que contesta, en salida estructurada y comprobado (_shared/crm/resumenChat.ts).
import { createClient } from 'npm:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0'
import { corsHeaders } from '../_shared/cors.ts'
import {
  ESQUEMA, instrucciones, limpiarResultado, resultadoVacio, textoDeMensajes, type Material, type ModoResumen,
} from '../_shared/crm/resumenChat.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const CLAVE_IA = Deno.env.get('ANTHROPIC_API_KEY') ?? null
const MODELO = Deno.env.get('CRM_RESUMEN_MODELO') || 'claude-haiku-5-5'
const MODOS: ModoResumen[] = ['reciente', 'semana', 'hilo', 'pendiente']
const UUID = /^[0-9a-f-]{36}$/i

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { ok: false, texto: 'Usa POST.' })
  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { ok: false, texto: 'Sin sesión.' })
  let p: { cuenta?: string; modo?: string; chat?: string | null; raiz?: string | null; desde?: string | null }
  try { p = await req.json() } catch { return json(400, { ok: false, texto: 'La petición no se entiende.' }) }
  const modo = p.modo as ModoResumen
  if (!p.cuenta || !UUID.test(p.cuenta) || !MODOS.includes(modo)) return json(400, { ok: false, texto: 'Falta la cuenta o el modo.' })
  const chat = p.chat && UUID.test(p.chat) ? p.chat : null
  const raiz = p.raiz && UUID.test(p.raiz) ? p.raiz : null
  const desde = p.desde && !Number.isNaN(Date.parse(p.desde)) ? p.desde : null

  const db = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } })
  const { data: mat, error: e1 } = await db.rpc('conta_crm_chat_resumen_material',
    { p_cuenta: p.cuenta, p_modo: modo, p_chat: chat, p_raiz: raiz, p_desde: desde })
  if (e1) return json(e1.code === '42501' ? 403 : 400, { ok: false, texto: e1.message })
  const material = mat as Material

  const guardar = async (resultado: unknown, usados: number, modelo: string | null, te: number | null, ts: number | null) => {
    const { data, error } = await db.rpc('conta_crm_chat_resumen_guardar', {
      p_cuenta: p.cuenta, p_modo: modo, p_chat: material.chat_id ?? chat, p_raiz: raiz, p_resultado: resultado,
      p_mensajes: usados, p_modelo: modelo, p_tokens_entrada: te, p_tokens_salida: ts,
    })
    if (error) throw new Error(`No se pudo guardar el resumen: ${error.message}`)
    return data as string
  }

  try {
    if (!material.mensajes?.length) {
      const r = resultadoVacio(modo)
      return json(200, { ok: true, id: null, resultado: r, mensajes: 0, creado_at: new Date().toISOString() })
    }
    if (!CLAVE_IA) return json(503, { ok: false, texto: 'El resumen con IA no está configurado en este entorno (falta la clave de Anthropic).' })
    const { texto, usados, recortados } = textoDeMensajes(material)
    const ia = new Anthropic({ apiKey: CLAVE_IA })
    const respuesta = await ia.messages.create({
      model: MODELO,
      max_tokens: 4000,
      system: instrucciones(modo, material.yo),
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
      messages: [{ role: 'user', content: `Mensajes (${usados}${recortados ? `, sin los ${recortados} más antiguos` : ''}):\n${texto}` }],
    } as Anthropic.MessageCreateParamsNonStreaming)
    if (respuesta.stop_reason === 'refusal') return json(422, { ok: false, texto: 'La IA no ha querido resumir estos mensajes. Prueba con otro rango.' })
    if (respuesta.stop_reason === 'max_tokens') return json(502, { ok: false, texto: 'El resumen ha salido demasiado largo. Prueba con un rango más corto.' })
    const bloque = respuesta.content.find((b) => b.type === 'text')
    let crudo: unknown = null
    try { crudo = bloque && bloque.type === 'text' ? JSON.parse(bloque.text) : null } catch { crudo = null }
    if (!crudo) return json(502, { ok: false, texto: 'La IA no ha devuelto un resumen que se pueda leer. Vuelve a probar.' })
    const resultado = limpiarResultado(crudo, material)
    const id = await guardar(resultado, usados, respuesta.model, respuesta.usage.input_tokens, respuesta.usage.output_tokens)
    return json(200, { ok: true, id, resultado, mensajes: usados, recortados, creado_at: new Date().toISOString() })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(429, { ok: false, texto: 'La IA está saturada ahora mismo. Vuelve a probar en un minuto.' })
    if (e instanceof Anthropic.AuthenticationError) return json(503, { ok: false, texto: 'La clave de Anthropic de Sumied no es válida. Avisa a quien administra Sumied.' })
    if (e instanceof Anthropic.APIError) return json(502, { ok: false, texto: `La IA ha fallado (${e.status ?? 'sin código'}). Vuelve a probar.` })
    console.error('[conta-crm-chat-resumen]', e instanceof Error ? e.message : String(e))
    return json(500, { ok: false, texto: e instanceof Error ? e.message : String(e) })
  }
})
