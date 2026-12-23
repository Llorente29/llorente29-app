// supabase/functions/conta-agentes/index.ts
//
// IAN4 (Julio, 22/12) · LOS AGENTES, DENTRO DE SUMIED. verify_jwt = true: lo llama la pantalla CRM › Agentes con la sesión de quien pregunta.
//   POST { cuenta, agente, charla, pregunta }  →  una línea de JSON por suceso: { tipo: 'paso' | 'fin' | 'error', texto }
//   («fin» trae además `id` y `acciones`: lo que deja preparado para que la persona lo confirme, IAN6)
// Todo se lee CON LA SESIÓN DE LA PERSONA (RLS, permisos y el despacho abierto): el agente no ve nada que ella no vea. Solo lee.
// El servidor pone lo demás: que el despacho los tenga encendidos, el tope de dólares al mes y el rastro con el coste (0800). Las
// cifras y las tablas las hace Sumied (_shared/agentes/listas.ts); la IA elige qué mirar y lo redacta. DNI, NIF, IBAN y NAF, tapados.
// Quién paga, qué modelos y el tope son datos del despacho (conta_crm_agente_ajuste): `clave` es el nombre del secreto con la clave.
import { createClient } from 'npm:@supabase/supabase-js@2'
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0'
import { corsHeaders } from '../_shared/cors.ts'
import { notaDe, tareaDe, TOPE_ACCIONES, type Accion, type PersonaDelEquipo } from '../_shared/agentes/acciones.ts'
import { agenteDe, costeUsd, HERRAMIENTAS, instrucciones, pasoDe, pideInforme, type Modelo } from '../_shared/agentes/agentes.ts'
import { armarTabla, conTablas, esFecha, NOMBRES_LISTA, paraRecordar, PedidoMal, textoParaIA, type Fila, type Pedido, type Tabla } from '../_shared/agentes/listas.ts'
import { consultarSumied, type ClienteBd } from '../_shared/conector/consultar.ts'
import type { IdConsulta } from '../_shared/conector/mcp.ts'
import { esUuid } from '../_shared/conector/oauth.ts'
import { deudoresDe, limpio, textoError, type Deudores } from '../_shared/conector/respuestas.ts'
import { hoyMadrid } from '../_shared/despacho.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })

const VUELTAS = 8
/** Una pregunta no pasa de aquí: la base reserva lo mismo mientras está en curso. */
const TOPE_PREGUNTA_USD = 0.5

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

/** Lo gastado, fuera de la respuesta: si algo falla a mitad, lo gastado hasta ahí queda apuntado igual. */
interface Gasto { entrada: number; salida: number; cache: number; coste: number }
interface Mirada { texto: string; error?: boolean }

/** Una lista entera de la base. Cada una se lee una sola vez por pregunta. */
async function leerLista(bd: ClienteBd, cuenta: string, p: Pedido, leidas: Map<string, Promise<{ filas: Fila[]; cortada: boolean }>>): Promise<{ filas: Fila[]; cortada: boolean }> {
  const una = (nombre: string, lista: string, desde?: string, hasta?: string) => {
    const k = [lista, desde, hasta].join('|')
    const ya = leidas.get(k)
    if (ya) return ya
    const leer = (async () => {
      const { data, error } = await bd.rpc(nombre, { p_cuenta: cuenta, p_lista: lista, p_desde: desde ?? null, p_hasta: hasta ?? null })
      if (error) throw error
      const d = data as { filas: Fila[]; tope: number }
      return { filas: d.filas, cortada: d.filas.length >= d.tope }
    })()
    leidas.set(k, leer)
    return leer
  }
  if (p.lista !== 'deudas') return await una(p.lista === 'facturas' || p.lista === 'recibos' ? 'conta_cobro_agente_lista' : 'conta_crm_agente_lista', p.lista, p.desde, p.hasta)
  const [{ data, error }, clientes] = await Promise.all([bd.rpc('conta_cobro_conector_deudores', { p_cuenta: cuenta, p_persona: null }), una('conta_crm_agente_lista', 'clientes')])
  if (error) throw error
  const de = new Map(clientes.filas.map((c) => [c.cliente_id, c]))
  return { cortada: false, filas: deudoresDe((data as Deudores).empresas).map((d) => ({
    cliente_id: d.party, cliente: d.cliente, debe: d.cent / 100, partidas: d.partidas, desde: d.desde, responsable: de.get(d.party)?.responsable ?? null, lo_llevan: de.get(d.party)?.lo_llevan ?? null,
  })) }
}

/** El cliente de una acción, leído con la sesión de la persona: si no lo puede ver, no hay acción. */
async function clienteDe(bd: ClienteBd, cuenta: string, id: string): Promise<{ id: string; nombre: string }> {
  const { data, error } = await (bd as unknown as ReturnType<typeof createClient>).from('party').select('id, name').eq('account_id', cuenta).eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new PedidoMal('Ese cliente no está en Sumied. Búscalo con buscar_cliente.')
  return { id, nombre: String((data as { name: unknown }).name ?? '').trim() }
}

const esError = (e: unknown): e is { code?: string; message: string } => typeof e === 'object' && e !== null && 'message' in e

async function contestar(p: { bd: ClienteBd; cuenta: string; despacho: string; agente: string; nombre?: string; clave: string; modelo: Modelo; pregunta: string; persona: string | null; yo: string; historia: { pregunta: string; respuesta: string }[]; uso: Gasto }, decir: (texto: string) => void) {
  const agente = agenteDe(p.agente)!, uso = p.uso
  const modelo = p.modelo
  const ia = new Anthropic({ apiKey: p.clave })
  const tablas = new Map<string, Tabla>()
  const leidas: Parameters<typeof leerLista>[3] = new Map()
  const consultas: Record<string, unknown>[] = []
  const acciones: Accion[] = []

  async function usar(nombre: string, args: Record<string, unknown>): Promise<Mirada> {
    consultas.push({ herramienta: nombre, ...args })
    try {
      if (nombre === 'consultar_lista') {
        const pedido = args as unknown as Pedido
        if (!NOMBRES_LISTA.includes(pedido.lista)) return { texto: `Esa lista no existe. Hay: ${NOMBRES_LISTA.join(', ')}.`, error: true }
        for (const f of [pedido.desde, pedido.hasta]) if (f && !esFecha(f)) return { texto: `«${f}» no es una fecha AAAA-MM-DD.`, error: true }
        const { filas, cortada } = await leerLista(p.bd, p.cuenta, { ...pedido, desde: pedido.desde || undefined, hasta: pedido.hasta || undefined }, leidas)
        const tabla = armarTabla(pedido, filas)
        const id = `T${tablas.size + 1}`
        tablas.set(id, tabla)
        return { texto: textoParaIA(tabla, id, cortada) }
      }
      if (nombre === 'proponer_tarea' || nombre === 'proponer_nota') {
        if (acciones.length >= TOPE_ACCIONES) return { texto: `Ya hay ${TOPE_ACCIONES} preparadas, que es el tope por respuesta. Di cuáles faltan.`, error: true }
        const id = String(args.cliente_id ?? '').trim()
        if (id && !esUuid(id)) return { texto: 'Ese id de cliente no vale. Búscalo antes con buscar_cliente.', error: true }
        const cliente = id ? await clienteDe(p.bd, p.cuenta, id) : null
        let a: Accion
        if (nombre === 'proponer_nota') a = notaDe(args, cliente)
        else {
          const { data, error } = await p.bd.rpc('conta_crm_canal_personas', { p_cuenta: p.cuenta })
          if (error) throw error
          a = tareaDe(args, cliente, data as PersonaDelEquipo[], p.yo)
        }
        // Las llamadas van a la vez: se vuelve a mirar el tope justo antes de apuntarla.
        if (acciones.length >= TOPE_ACCIONES) return { texto: `Ya hay ${TOPE_ACCIONES} preparadas, que es el tope por respuesta. Di cuáles faltan.`, error: true }
        acciones.push(a)
        return { texto: `Preparada, sin crear todavía${a.tipo === 'tarea' ? `: para ${a.responsable}${a.vence ? `, vence el ${a.vence}` : ', sin fecha'}` : ''}. La persona la confirma en la pantalla.` }
      }
      const valor = String(args[nombre === 'buscar_cliente' ? 'nombre' : 'cliente_id'] ?? '').trim()
      if (nombre !== 'buscar_cliente' && !esUuid(valor)) return { texto: 'Ese id de cliente no vale. Búscalo antes con buscar_cliente.', error: true }
      return await consultarSumied(p.bd, p, nombre as IdConsulta, valor)
    } catch (e) {
      if (e instanceof PedidoMal) return { texto: e.message, error: true }
      console.error('[conta-agentes]', nombre, esError(e) ? e.message : String(e))
      return { texto: textoError(esError(e) ? e : {}, p.despacho), error: true }
    }
  }

  const mensajes: Anthropic.MessageParam[] = p.historia.flatMap((h) => [{ role: 'user' as const, content: h.pregunta }, { role: 'assistant' as const, content: paraRecordar(h.respuesta) }])
  mensajes.push({ role: 'user', content: `${p.pregunta}\n\n(Hoy es ${hoyMadrid()}. Pregunta ${limpio(p.persona) || 'una persona del despacho'}, de ${limpio(p.despacho)}.)` })

  const fin = (bien: boolean, texto: string) => ({ bien, texto, consultas, acciones: bien ? acciones : [] })
  for (let vuelta = 1; ; vuelta++) {
    const r = await ia.messages.stream({
      model: modelo, max_tokens: 8000, system: instrucciones(agente, p.nombre), tools: HERRAMIENTAS as unknown as Anthropic.Tool[], messages: mensajes,
      output_config: { effort: 'medium' }, cache_control: { type: 'ephemeral' },
    } as Anthropic.MessageStreamParams).finalMessage()
    const u = { entrada: r.usage.input_tokens, salida: r.usage.output_tokens, cacheLeida: r.usage.cache_read_input_tokens ?? 0, cacheEscrita: r.usage.cache_creation_input_tokens ?? 0 }
    uso.entrada += u.entrada + u.cacheEscrita; uso.salida += u.salida; uso.cache += u.cacheLeida; uso.coste += costeUsd(modelo, u)
    const texto = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n\n')
    if (r.stop_reason === 'refusal') return fin(false, 'La IA no ha querido contestar a esto. Prueba a preguntarlo de otra forma.')
    if (r.stop_reason === 'max_tokens') return fin(false, 'La respuesta era demasiado larga y se ha cortado. Pide una parte más pequeña.')
    if (r.stop_reason !== 'tool_use') return texto.trim() ? fin(true, conTablas(texto, tablas)) : fin(false, 'El agente se ha quedado sin respuesta. Vuelve a probar.')
    if (vuelta > VUELTAS || uso.coste >= TOPE_PREGUNTA_USD) return fin(false, 'Esta pregunta necesita mirar demasiadas cosas a la vez. Pregunta por partes.')
    mensajes.push({ role: 'assistant', content: r.content })
    const pedidas = r.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use')
    for (const b of pedidas) decir(pasoDe(b.name, (b.input ?? {}) as Record<string, unknown>))
    const vistas = await Promise.all(pedidas.map(async (b): Promise<Anthropic.ToolResultBlockParam> => {
      const m = await usar(b.name, (b.input ?? {}) as Record<string, unknown>)
      return { type: 'tool_result', tool_use_id: b.id, content: m.texto, is_error: m.error === true }
    }))
    mensajes.push({ role: 'user', content: vuelta === VUELTAS ? [...vistas, { type: 'text', text: 'No puedes mirar nada más. Contesta con lo que tienes y di qué ha quedado sin mirar.' }] : vistas })
  }
}

function enPalabras(e: unknown): string {
  if (e instanceof Anthropic.RateLimitError) return 'La IA está saturada ahora mismo. Vuelve a probar en un minuto.'
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'La clave de la IA no vale. Avisa a quien administra Sumied.'
  if (e instanceof Anthropic.APIError && /credit balance|billing/i.test(e.message)) return 'La cuenta de la IA se ha quedado sin saldo. Avisa a quien administra Sumied.'
  return 'El agente no ha podido contestar ahora mismo. Vuelve a probar en un minuto.'
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { texto: 'Usa POST.' })
  const auth = req.headers.get('Authorization')
  const jwt = /^Bearer (.+)$/i.exec(auth ?? '')?.[1]
  const { data: u } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } }
  if (!u.user) return json(401, { texto: 'Entra en Sumied para seguir.' })
  let p: { cuenta?: unknown; agente?: unknown; charla?: unknown; pregunta?: unknown }
  try { p = await req.json() } catch { return json(400, { texto: 'La petición no se entiende.' }) }
  const agente = agenteDe(p?.agente)
  const pregunta = typeof p?.pregunta === 'string' ? p.pregunta.trim() : ''
  if (!esUuid(p?.cuenta) || !esUuid(p.charla) || !agente) return json(400, { texto: 'La petición no se entiende.' })
  if (!pregunta || pregunta.length > 4000) return json(400, { texto: pregunta ? 'La pregunta es demasiado larga: como mucho, 4.000 letras.' : 'Escribe la pregunta.' })

  const { data: abierto, error: e0 } = await admin.rpc('conta_conector_cuenta', { p_user: u.user.id })
  if (e0) { console.error('[conta-agentes] cuenta:', e0.message); return json(503, { texto: enPalabras(null) }) }
  const despacho = abierto as { id: string; nombre: string } | null
  if (despacho?.id !== p.cuenta) return json(409, { texto: 'Has cambiado de despacho. Vuelve a cargar esta página.' })
  const { data: empezada, error } = await admin.rpc('conta_crm_agente_empezar', { p_user: u.user.id, p_cuenta: despacho.id, p_agente: agente.id, p_charla: p.charla, p_pregunta: pregunta })
  if (error) {
    if (error.code === '42501' || error.code === '54000') return json(error.code === '54000' ? 429 : 403, { texto: error.message })
    console.error('[conta-agentes] empezar:', error.message)
    return json(503, { texto: enPalabras(null) })
  }
  const { id, historia, persona, ...ajuste } = empezada as {
    id: string; historia: { pregunta: string; respuesta: string }[]; persona: string | null; clave: string; modelo_preguntas: Modelo; modelo_informes: Modelo
  }
  const modelo = pideInforme(pregunta) ? ajuste.modelo_informes : ajuste.modelo_preguntas
  const bd = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: auth! } } })

  const letras = new TextEncoder()
  const uso: Gasto = { entrada: 0, salida: 0, cache: 0, coste: 0 }
  const cuerpo = new ReadableStream<Uint8Array>({
    start(c) {
      const trabajo = responder(c)
      // Si la persona cierra la página, la pregunta acaba igual y su coste queda apuntado.
      ;(globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(trabajo)
    },
  })
  async function responder(c: ReadableStreamDefaultController<Uint8Array>) {
    const mandar = (tipo: 'paso' | 'fin' | 'error', texto: string, mas: object = {}) => { try { c.enqueue(letras.encode(`${JSON.stringify({ tipo, texto, ...mas })}\n`)) } catch { /* ya no escucha nadie */ } }
    let r: Awaited<ReturnType<typeof contestar>> | null = null
    let texto: string
    try {
      const clave = Deno.env.get(ajuste.clave)
      if (!clave) throw new Error(`falta el secreto ${ajuste.clave}`)
      mandar('paso', 'Pensando…')
      // El nombre que le ha puesto el despacho (IAN5). Si no se puede leer, contesta con el suyo.
      const { data: cara } = await admin.from('conta_crm_agente_cara').select('nombre').eq('account_id', despacho!.id).eq('agente', agente!.id).maybeSingle()
      r = await contestar({ bd: bd as unknown as ClienteBd, cuenta: despacho!.id, despacho: despacho!.nombre, agente: agente!.id, nombre: (cara as { nombre: string | null } | null)?.nombre ?? undefined, clave, modelo, pregunta, persona, yo: u.user!.id, historia, uso }, (t) => mandar('paso', t))
      texto = r.texto
    } catch (e) {
      console.error('[conta-agentes]', e instanceof Error ? e.message : String(e))
      texto = enPalabras(e)
    }
    const { error: e2 } = await admin.rpc('conta_crm_agente_terminar', { p_id: id, p_datos: {
      bien: r?.bien === true, respuesta: texto, consultas: r?.consultas ?? [], modelo,
      entrada: uso.entrada, salida: uso.salida, cache: uso.cache, coste: Math.round(uso.coste * 1e6) / 1e6,
    } })
    if (e2) console.error('[conta-agentes] terminar:', e2.message)
    // Sin guardarlas no se podrían confirmar: entonces no se enseñan, y se dice.
    let acciones: Accion[] = r?.acciones ?? []
    if (acciones.length) {
      const { error: e3 } = await admin.from('conta_crm_agente_pregunta').update({ acciones }).eq('id', id)
      if (e3) { console.error('[conta-agentes] acciones:', e3.message); acciones = []; texto += '\n\n**Lo que he preparado no se ha podido guardar.** Vuelve a pedírmelo.' }
    }
    mandar(r?.bien ? 'fin' : 'error', texto, { id, acciones })
    try { c.close() } catch { /* ya estaba cerrada */ }
  }
  return new Response(cuerpo, { headers: { ...corsHeaders, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } })
})
