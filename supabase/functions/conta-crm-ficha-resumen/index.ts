// supabase/functions/conta-crm-ficha-resumen/index.ts
//
// FD17 · «Resumen IA» de la ficha del cliente. verify_jwt = true: lo llama la ficha con la sesión de quien pulsa «Resumir».
//   POST { cuenta, cliente }
// Todo se lee y se guarda CON LA SESIÓN de quien pide: conta_crm_ficha_resumen_material (SECURITY INVOKER: la RLS de cada
// tabla, solo ESE cliente y solo esa cuenta; los campos «sensible», fuera) y conta_crm_ficha_resumen_guardar. El tope del
// día lo pone la base. Con solo el nombre no se llama a la IA.
// Antes de mandar nada, DNI, NIE, NIF, IBAN y NAF se cambian por marcadores (_shared/crm/resumenFicha.ts). Lo que contesta
// la IA (salida estructurada) se comprueba: cada frase con sus fuentes, y cada cifra sacada de esas fuentes; si no, fuera.
// El modelo: CRM_RESUMEN_MODELO o, si no, Claude Haiku 5.5 (como el resumen del chat, CRM22). La clave: ANTHROPIC_API_KEY
// (la de Sumied). Las instrucciones van fijas y con caché; el material, detrás.
import { createClient } from 'npm:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0'
import { corsHeaders } from '../_shared/cors.ts'
import {
  costeDolares, ESQUEMA, hayQueResumir, INSTRUCCIONES, limpiarResultado, materialTapado, resultadoVacio, textoParaIA, type MaterialFicha,
} from '../_shared/crm/resumenFicha.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const CLAVE_IA = Deno.env.get('ANTHROPIC_API_KEY') ?? null
const MODELO = Deno.env.get('CRM_RESUMEN_MODELO') || 'claude-haiku-5-5'
const UUID = /^[0-9a-f-]{36}$/i

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { ok: false, texto: 'Usa POST.' })
  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { ok: false, texto: 'Sin sesión.' })
  let p: { cuenta?: string; cliente?: string }
  try { p = await req.json() } catch { return json(400, { ok: false, texto: 'La petición no se entiende.' }) }
  if (!p.cuenta || !UUID.test(p.cuenta) || !p.cliente || !UUID.test(p.cliente)) return json(400, { ok: false, texto: 'Falta la cuenta o el cliente.' })

  const db = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } })
  const { data: mat, error: e1 } = await db.rpc('conta_crm_ficha_resumen_material', { p_cuenta: p.cuenta, p_party: p.cliente })
  if (e1) return json(e1.code === '42501' ? 403 : e1.code === '54000' ? 429 : 400, { ok: false, texto: e1.message })
  const { material, huella } = mat as { material: MaterialFicha; huella: string }
  const guardado = materialTapado(material)

  const guardar = async (resultado: unknown, modelo: string | null, te: number | null, ts: number | null, tc: number | null) => {
    const { data, error } = await db.rpc('conta_crm_ficha_resumen_guardar', {
      p_cuenta: p.cuenta, p_party: p.cliente, p_resultado: resultado, p_huella: huella, p_material: guardado,
      p_modelo: modelo, p_tokens_entrada: te, p_tokens_salida: ts, p_tokens_cache: tc,
    })
    if (error) throw new Error(`No se pudo guardar el resumen: ${error.message}`)
    return data as string
  }

  try {
    if (!hayQueResumir(material)) {
      const resultado = resultadoVacio()
      const id = await guardar(resultado, null, null, null, null)
      return json(200, { ok: true, id, resultado, huella, material: guardado, creado_at: new Date().toISOString(), coste: 0 })
    }
    if (!CLAVE_IA) return json(503, { ok: false, texto: 'El resumen con IA no está configurado en este entorno (falta la clave de Anthropic).' })
    const ia = new Anthropic({ apiKey: CLAVE_IA })
    const respuesta = await ia.messages.create({
      model: MODELO,
      max_tokens: 2000,
      system: [{ type: 'text', text: INSTRUCCIONES, cache_control: { type: 'ephemeral' } }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
      messages: [{ role: 'user', content: `Filas de la ficha:\n${textoParaIA(material)}` }],
    } as Anthropic.MessageCreateParamsNonStreaming)
    if (respuesta.stop_reason === 'refusal') return json(422, { ok: false, texto: 'La IA no ha querido resumir esta ficha. No se ha guardado nada.' })
    if (respuesta.stop_reason === 'max_tokens') return json(502, { ok: false, texto: 'El resumen ha salido demasiado largo y se ha cortado. No se ha guardado nada: vuelve a probar.' })
    const bloque = respuesta.content.find((b) => b.type === 'text')
    let crudo: unknown = null
    try { crudo = bloque && bloque.type === 'text' ? JSON.parse(bloque.text) : null } catch { crudo = null }
    if (!crudo) return json(502, { ok: false, texto: 'La IA no ha devuelto un resumen que se pueda leer. No se ha guardado nada: vuelve a probar.' })
    const resultado = limpiarResultado(crudo, material)
    const u = respuesta.usage
    const cacheLeida = u.cache_read_input_tokens ?? 0
    const cacheEscrita = u.cache_creation_input_tokens ?? 0
    const coste = costeDolares({ entrada: u.input_tokens, salida: u.output_tokens, cacheLeida, cacheEscrita })
    const id = await guardar({ ...resultado, coste_usd: Math.round(coste * 1e6) / 1e6 }, respuesta.model, u.input_tokens + cacheEscrita, u.output_tokens, cacheLeida)
    console.log('[conta-crm-ficha-resumen]', JSON.stringify({ filas: material.filas.length, entrada: u.input_tokens, cacheLeida, cacheEscrita, salida: u.output_tokens, coste }))
    return json(200, { ok: true, id, resultado, huella, material: guardado, creado_at: new Date().toISOString(), coste })
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(429, { ok: false, texto: 'La IA está saturada ahora mismo. Vuelve a probar en un minuto.' })
    if (e instanceof Anthropic.AuthenticationError) return json(503, { ok: false, texto: 'La clave de Anthropic de Sumied no es válida. Avisa a quien administra Sumied.' })
    if (e instanceof Anthropic.APIError) return json(502, { ok: false, texto: `La IA ha fallado (${e.status ?? 'sin código'}). Vuelve a probar.` })
    console.error('[conta-crm-ficha-resumen]', e instanceof Error ? e.message : String(e))
    return json(500, { ok: false, texto: e instanceof Error ? e.message : String(e) })
  }
})
