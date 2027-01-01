// supabase/functions/conta-crm-mensaje-grupo/index.ts
//
// MSJ1 · A qué grupo va cada mensaje sin contestar: espera respuesta, documentos, gracias, organismo o aviso. verify_jwt = false: SOLO
// la llama el servidor (el reloj conta-crm-grupos, conta_crm_grupo_minuto) con x-cron-secret. POST { accion: 'repasar' }.
// Cada mensaje se lee UNA vez: se reclama, se pide entero a Gmail (no se guarda), se mira si se sabe sin IA y, si no, se pregunta a la
// misma IA que ya usa el CRM. Solo se guarda el grupo y un motivo corto. No contesta, no crea tareas, no asigna y no marca nada como leído.
// Mientras un mensaje no tenga grupo, o si algo falla, su conversación cuenta como «espera respuesta».
import { createClient } from 'npm:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0'
import { corsHeaders } from '../_shared/cors.ts'
import { sinSaldo } from '../_shared/limiteIa.ts'
import { decidir, ESQUEMA, instrucciones, material, porRegla, SIN_CABECERAS, textoDeHtml, type Entrada } from '../_shared/crm/grupoMensaje.ts'
import { abrirMensaje, acceso, credenciales, FalloCorreo, gmail, type MensajeGmail } from '../conta-crm-correo-gmail/correo.ts'

const CRON = Deno.env.get('CRON_SECRET') ?? null
const CLAVE_IA = Deno.env.get('ANTHROPIC_API_KEY') ?? null
const CRED = credenciales(Deno.env.get('CRM_GMAIL_CLIENT_ID'), Deno.env.get('CRM_GMAIL_CLIENT_SECRET'))
const MODELO = Deno.env.get('CRM_GRUPO_MODELO') || 'claude-haiku-5-5'
const LOTE = 12, A_LA_VEZ = 6, PLAZO_MS = 55_000, TOPE_VUELTA = 60
// La función se corta a los 150 s: lo que tarda un lote (dos tandas de Gmail + IA) cabe siempre después del plazo.
const aGoogle: typeof fetch = (u, i) => fetch(u, { ...i, signal: AbortSignal.timeout(12_000) })

interface Pendiente {
  mensaje_id: string; canal: string; cliente: boolean; de: string | null; asunto: string | null; texto: string | null; adjuntos: boolean | null
  tipo: string; buzon_id: string | null; gmail_id: string | null; nuestro: string | null
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const AUTOMATICO = /(no-?reply|do-?not-?reply|mailer-daemon|postmaster|notificaciones|notifications?|alertas?|newsletters?|boletin)[^@]*@/i

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { ok: false, texto: 'Usa POST.' })
  if (!CRON || req.headers.get('x-cron-secret') !== CRON) return json(401, { ok: false, texto: 'Solo el servidor.' })
  if (!CLAVE_IA) return json(503, { ok: false, texto: 'Falta la clave de Anthropic en este entorno.' })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const ia = new Anthropic({ apiKey: CLAVE_IA, maxRetries: 0, timeout: 25_000 })
  const inicio = Date.now()
  const cuenta = { regla: 0, ia: 0, fallos: 0 }
  let parar: string | null = null

  const permisos = new Map<string, Promise<string>>()
  const permiso = (buzon: string) => {
    let p = permisos.get(buzon)
    if (!p) {
      p = (async () => {
        if (!CRED) throw new FalloCorreo('otro', 'Falta la app de Google del CRM.')
        const { data, error } = await db.rpc('conta_crm_canal_buzon_secreto', { p_buzon: buzon })
        if (error || typeof data !== 'string' || !data) throw new FalloCorreo('otro', 'No se ha podido leer el permiso de Google.')
        return await acceso(aGoogle, CRED, data)
      })()
      permisos.set(buzon, p)
    }
    return p
  }

  /** El mensaje entero, de Gmail. Si ya no está allí, lo que Sumied guardó: el principio. */
  const abrir = async (m: Pendiente): Promise<Entrada> => {
    const e: Entrada = {
      canal: m.canal, cliente: m.cliente, de: m.de ?? '', asunto: m.asunto ?? '', texto: m.texto ?? '', cortado: m.canal === 'correo',
      adjuntos: m.adjuntos ? ['(sin nombre)'] : [], nuestro: m.nuestro, cabeceras: SIN_CABECERAS,
    }
    if (m.canal !== 'correo') return m.tipo === 'texto' ? e : { ...e, texto: m.texto || `[${m.tipo}]`, adjuntos: [m.tipo] }
    if (!m.buzon_id || !m.gmail_id) return e
    let full: MensajeGmail
    try { full = await gmail<MensajeGmail>(aGoogle, await permiso(m.buzon_id), `/messages/${m.gmail_id}?format=full`) } catch (x) {
      if (x instanceof FalloCorreo && (x as FalloCorreo & { estado?: number }).estado === 404) return e
      throw x
    }
    const c = abrirMensaje(full)
    const h = (n: string) => full.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value?.trim() ?? ''
    const texto = c.texto?.trim() ? c.texto : c.html ? textoDeHtml(c.html) : ''
    return {
      ...e, texto, cortado: false, adjuntos: c.adjuntos.filter((a) => !a.enLinea).map((a) => a.nombre),
      cabeceras: {
        autoSubmitted: h('auto-submitted') || (h('x-autoreply') ? 'auto-replied' : ''), precedence: h('precedence'), listUnsubscribe: !!h('list-unsubscribe'),
        categoriaMasiva: (full.labelIds ?? []).some((l) => l === 'CATEGORY_PROMOTIONS' || l === 'CATEGORY_UPDATES' || l === 'CATEGORY_FORUMS' || l === 'CATEGORY_SOCIAL'),
        remitenteAutomatico: AUTOMATICO.test(e.de),
      },
    }
  }

  const guardar = async (m: Pendiente, p: Record<string, unknown>) => {
    const { error } = await db.rpc('conta_crm_grupo_guardar', { p_mensaje: m.mensaje_id, p_datos: p })
    if (error) throw new Error(`No se pudo guardar: ${error.message}`)
  }
  const fallo = async (m: Pendiente, texto: string, gasta = true) => {
    cuenta.fallos++
    const { error } = await db.rpc('conta_crm_grupo_fallo', { p_mensaje: m.mensaje_id, p_error: texto, p_gasta: gasta })
    if (error) console.error('[conta-crm-mensaje-grupo] fallo sin guardar', error.message)
  }

  const uno = async (m: Pendiente) => {
    if (parar) { await fallo(m, parar, false); return }
    let leido = false
    try {
      const e = await abrir(m)
      const r = porRegla(e)
      if (r) { await guardar(m, { ...r, por: 'regla' }); cuenta.regla++; return }
      const x = await ia.messages.create({
        model: MODELO, max_tokens: 2000, system: instrucciones(),
        output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
        messages: [{ role: 'user', content: material(e) }],
      } as Anthropic.MessageCreateParamsNonStreaming)
      leido = true
      if (x.stop_reason !== 'end_turn') { await fallo(m, `La IA no ha terminado (${x.stop_reason}).`); return }
      const bloque = x.content.find((b) => b.type === 'text')
      let crudo: unknown = null
      try { crudo = bloque?.type === 'text' ? JSON.parse(bloque.text) : null } catch { /* se queda en null */ }
      const d = decidir(crudo, e)
      if (!d) { await fallo(m, 'La IA no ha contestado lo que se le pide.'); return }
      await guardar(m, { ...d, por: 'ia', modelo: x.model, tokens_entrada: x.usage.input_tokens, tokens_salida: x.usage.output_tokens })
      cuenta.ia++
    } catch (e) {
      const texto = e instanceof Error ? e.message : String(e)
      // Sin saldo, clave mala o demasiadas a la vez: no es culpa del mensaje. Se para y se sigue otro rato.
      const nuestro = e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.RateLimitError || sinSaldo(texto)
      const deGoogle = e instanceof FalloCorreo && /quota|rate limit/i.test(texto)
      if (nuestro) parar = e instanceof Anthropic.APIError ? `La IA no está disponible (${e.status ?? 'sin código'}).` : 'La IA no está disponible.'
      // Gmail, la red o la IA caídos no gastan el intento: solo lo gasta un mensaje que se ha podido abrir y que la IA rechaza.
      const rechazado = !leido && e instanceof Anthropic.APIError && !!e.status && e.status < 500
      if (deGoogle) parar = 'Gmail no deja pedir más por ahora.'
      await fallo(m, e instanceof Anthropic.APIError ? `La IA ha fallado (${e.status ?? 'sin código'}).` : texto.slice(0, 300), !nuestro && rechazado)
    }
  }

  // 60 por vuelta: Gmail limita lo que se pide por minuto y ese límite es el mismo con el que se recoge y se envía el correo (01/01: 131 rechazados).
  while (!parar && cuenta.regla + cuenta.ia + cuenta.fallos < TOPE_VUELTA && Date.now() - inicio < PLAZO_MS) {
    const { data, error } = await db.rpc('conta_crm_grupo_reclamar', { p_lote: LOTE })
    if (error) return json(500, { ok: false, texto: `No se pudo leer lo pendiente: ${error.message}`, ...cuenta })
    const lote = (data ?? []) as Pendiente[]
    if (!lote.length) break
    for (let i = 0; i < lote.length; i += A_LA_VEZ) await Promise.all(lote.slice(i, i + A_LA_VEZ).map(uno))
  }
  console.log('[conta-crm-mensaje-grupo]', JSON.stringify({ ...cuenta, parar }))
  return json(200, { ok: !parar, ...cuenta, ...(parar ? { texto: parar } : {}) })
})
