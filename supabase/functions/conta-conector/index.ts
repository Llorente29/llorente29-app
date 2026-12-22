// supabase/functions/conta-conector/index.ts
//
// IAN1 (Julio, 21/12) · EL CONECTOR DE SUMIED PARA LA IA DE CADA USUARIO. Solo lee. verify_jwt = false: la IA no trae una sesión
// de Sumied sino una llave nuestra, que se comprueba aquí en cada petición. Las direcciones públicas las pone vercel.json en
// app.sumied.com y <despacho>.sumied.com, con el dominio en ?h=:
//   GET  /.well-known/…           quiénes somos y dónde se pide el permiso (OAuth)
//   POST /conector/registro       el alta automática de la aplicación de IA (solo Claude, ChatGPT y programas del ordenador)
//   POST /conector/llave          el código por la llave, y renovarla
//   POST /conector/soltar         la IA se desconecta
//   POST /mcp                     las preguntas de la IA
//   POST (raíz de la función)     nuestras pantallas, con la sesión de la persona: { accion: estado | encender | cortar | ver | permitir }
//
// Las consultas corren con la sesión de la PERSONA (RLS, permisos y despacho abierto): la función abre una sesión corta suya
// cuando hace falta, la guarda solo en memoria y la cierra. No sale nunca de aquí. A la IA solo le llega el texto.
// En el registro no se escribe ni la pregunta ni la respuesta ni ninguna llave.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { textoCorreo, type MaterialCorreo } from '../_shared/conector/correoCobro.ts'
import { atender, type IdConsulta, type Resultado } from '../_shared/conector/mcp.ts'
import {
  esUuid, hostDeSumied, huellaDe, iaDeLaVuelta, llaveDeLaCabecera, llaveNueva, metadatosDelRecurso, metadatosDelServidor, retoDe, vueltasDelAlta,
} from '../_shared/conector/oauth.ts'
import { textoBusqueda, textoDeuda, textoDeudores, textoError, textoFicha, type Busqueda, type Deudores, type EmpresaQueCobra } from '../_shared/conector/respuestas.ts'
import { cuotasDeLaBase, leerExtrasDesglose, pagadasOtraViaDe, SIN_EXTRAS, type ExtrasDesglose, type LectorBd } from '../_shared/cobros/desgloseCarta.ts'
import { clasificar } from '../_shared/cobros/impagados.ts'
import type { DatosFirma } from '../_shared/crm/firma.ts'
import type { MaterialFicha } from '../_shared/crm/resumenFicha.ts'
import { hoyMadrid } from '../_shared/despacho.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })

const CORS = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, accept, mcp-protocol-version, mcp-session-id',
  'Access-Control-Expose-Headers': 'www-authenticate',
}
const json = (status: number, body: unknown, mas: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...mas } })
const errorOAuth = (status: number, error: string, error_description: string) => json(status, { error, error_description })

// ── La sesión de la persona, en memoria ─────────────────────────────────────────────────────────────────────────────────
const sesiones = new Map<string, { jwt: string; hasta: number }>()
const abriendo = new Map<string, Promise<string>>()

async function abrirSesion(correo: string, persona: string): Promise<string> {
  const { data: enlace, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: correo })
  if (error || !enlace?.properties?.hashed_token) throw new Error(`sesión: ${error?.message ?? 'sin enlace'}`)
  const c = createClient(SUPABASE_URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error: e2 } = await c.auth.verifyOtp({ token_hash: enlace.properties.hashed_token, type: 'magiclink' })
  if (e2 || !data.session || data.user?.id !== persona) throw new Error(`sesión: ${e2?.message ?? 'no es la persona'}`)
  const s = data.session
  // Se cierra ya: no queda una sesión abierta que renovar. La credencial corta sigue valiendo para leer hasta que caduca.
  await c.auth.signOut({ scope: 'local' })
  sesiones.set(persona, { jwt: s.access_token, hasta: Date.now() + (s.expires_in - 300) * 1000 })
  return s.access_token
}

async function comoLaPersona(correo: string, persona: string): Promise<SupabaseClient> {
  const guardada = sesiones.get(persona)
  let jwt = guardada && guardada.hasta > Date.now() ? guardada.jwt : null
  if (!jwt) {
    // Dos preguntas a la vez abren UNA sesión: el segundo enlace dejaría sin valor el primero.
    let p = abriendo.get(persona)
    if (!p) { p = abrirSesion(correo, persona).finally(() => abriendo.delete(persona)); abriendo.set(persona, p) }
    jwt = await p
  }
  return createClient(SUPABASE_URL, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } })
}

// ── Las cinco consultas ──────────────────────────────────────────────────────────────────────────────────────────────────
interface Quien { permiso: string; cuenta: string; persona: string; correo: string | null; despacho: string; porque_no: string | null }

/** Los conceptos de los recibos y cómo se pagó. Si a la persona no se le deja leerlos, las cifras salen igual, sin ese detalle. */
async function detalleDe(bd: SupabaseClient, e: EmpresaQueCobra, party: string): Promise<ExtrasDesglose> {
  try {
    const { cuotas, sinCuota } = cuotasDeLaBase(e.cuotas, e.cobros_sin_cuota)
    return await leerExtrasDesglose(bd as unknown as LectorBd, e.company_id, party, pagadasOtraViaDe(clasificar(cuotas, sinCuota, e.hoy), party))
  } catch (x) {
    console.warn('[conta-conector] sin detalle de los recibos:', x instanceof Error ? x.message : String(x))
    return SIN_EXTRAS
  }
}

async function consultar(q: Quien, consulta: IdConsulta, valor: string): Promise<Resultado & { filas?: number }> {
  const bd = await comoLaPersona(q.correo!, q.persona)
  const hoy = hoyMadrid()
  if (consulta === 'buscar_cliente') {
    const { data, error } = await bd.rpc('conta_crm_conector_buscar', { p_cuenta: q.cuenta, p_texto: valor })
    if (error) return { texto: textoError(error, q.despacho), error: true }
    return { texto: textoBusqueda(data as Busqueda, valor), filas: (data as Busqueda).clientes.length }
  }
  if (consulta === 'ver_ficha') {
    const { data, error } = await bd.rpc('conta_crm_conector_ficha', { p_cuenta: q.cuenta, p_party: valor })
    if (error) return { texto: textoError(error, q.despacho), error: true }
    return { texto: textoFicha(data as MaterialFicha, hoy), filas: (data as MaterialFicha).filas.length }
  }
  if (consulta === 'ver_quien_debe') {
    const { data, error } = await bd.rpc('conta_cobro_conector_deudores', { p_cuenta: q.cuenta, p_persona: valor || null })
    if (error) return { texto: textoError(error, q.despacho), error: true }
    return { texto: textoDeudores(data as Deudores, valor, hoy), filas: (data as Deudores).empresas.reduce((n, e) => n + e.cuotas.length, 0) }
  }
  if (consulta === 'correo_cobro_pendiente') {
    const [{ data, error }, firma] = await Promise.all([
      bd.rpc('conta_cobro_conector_correo', { p_cuenta: q.cuenta, p_party: valor }),
      bd.rpc('conta_crm_canal_firma_leer', { p_cuenta: q.cuenta }),
    ])
    if (error) return { texto: textoError(error, q.despacho), error: true }
    // Sin permiso para leer la firma, el correo sale igual y dice que falta.
    if (firma.error) console.warn('[conta-conector] sin firma:', firma.error.message)
    const m = data as MaterialCorreo
    const extras = new Map(await Promise.all(m.empresas.map(async (e) => [e.company_id, await detalleDe(bd, e, valor)] as const)))
    return { texto: textoCorreo(m, valor, extras, (firma.data ?? null) as DatosFirma | null, hoy), filas: m.empresas.length }
  }
  const { data, error } = await bd.rpc('conta_cobro_conector_deuda', { p_cuenta: q.cuenta, p_party: valor })
  if (error) return { texto: textoError(error, q.despacho), error: true }
  const { cliente, empresas } = data as { cliente: string; empresas: EmpresaQueCobra[] }
  const conExtras = await Promise.all(empresas.map(async (e) => ({ e, extras: await detalleDe(bd, e, valor) })))
  return { texto: textoDeuda(cliente, valor, conExtras, hoy), filas: empresas.reduce((n, e) => n + e.cuotas.length, 0) }
}

async function ejecutar(q: Quien, consulta: IdConsulta, valor: string): Promise<Resultado> {
  if (q.porque_no) return { texto: q.porque_no, error: true }
  if (!q.correo) return { texto: 'Tu usuario de Sumied no tiene correo de entrada. Habla con el administrador de tu despacho.', error: true }
  const deUnCliente = consulta !== 'buscar_cliente' && consulta !== 'ver_quien_debe'
  if (deUnCliente && !esUuid(valor)) return { texto: 'Ese id de cliente no vale. Búscalo antes con buscar_cliente.', error: true }
  const { data: peticion, error } = await admin.rpc('conta_conector_apuntar', { p_permiso: q.permiso, p_consulta: consulta, p_party: deUnCliente ? valor : null })
  if (error) { console.error('[conta-conector] apuntar:', error.message); return { texto: textoError(error, q.despacho), error: true } }
  if (peticion === null) return { texto: 'Has llegado al tope de preguntas de hoy a Sumied. Mañana se pone a cero.', error: true }
  let r: Resultado & { filas?: number }
  try { r = await consultar(q, consulta, valor) } catch (e) {
    console.error('[conta-conector]', consulta, e instanceof Error ? e.message : String(e))
    r = { texto: textoError({}, q.despacho), error: true }
  }
  const { error: e2 } = await admin.rpc('conta_conector_resultado', { p_peticion: peticion, p_ok: !r.error, p_filas: r.filas ?? 0 })
  if (e2) console.error('[conta-conector] resultado:', e2.message)
  return r
}

async function mcp(req: Request, base: string): Promise<Response> {
  const pedirPermiso = () => json(401, { error: 'invalid_token' }, { 'WWW-Authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"` })
  const llave = llaveDeLaCabecera(req.headers.get('Authorization'))
  if (!llave) return pedirPermiso()
  const { data, error } = await admin.rpc('conta_conector_entrar', { p_huella: await huellaDe(llave) })
  if (error) { console.error('[conta-conector] entrar:', error.message); return json(503, { error: 'temporarily_unavailable' }) }
  if (!data) return pedirPermiso()
  // Sin canal abierto ni sesión guardada: cada pregunta, su respuesta.
  if (req.method !== 'POST') return json(405, { error: 'Usa POST.' }, { Allow: 'POST' })
  let cuerpo: unknown
  try { cuerpo = await req.json() } catch { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'El mensaje no se entiende.' } }) }
  const lote = Array.isArray(cuerpo)
  const mensajes = lote ? cuerpo as unknown[] : [cuerpo]
  if (!mensajes.length || mensajes.length > 10) return json(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Demasiados mensajes juntos.' } })
  const respuestas = []
  for (const m of mensajes) { const r = await atender(m, (c, v) => ejecutar(data as Quien, c, v)); if (r) respuestas.push(r) }
  if (!respuestas.length) return new Response(null, { status: 202, headers: CORS })
  return json(200, lote ? respuestas : respuestas[0])
}

// ── OAuth ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function registro(req: Request): Promise<Response> {
  let p: { redirect_uris?: unknown }
  try { p = await req.json() } catch { return errorOAuth(400, 'invalid_client_metadata', 'El alta no se entiende.') }
  const v = vueltasDelAlta(p?.redirect_uris)
  if (!v) return errorOAuth(400, 'invalid_redirect_uri', 'Por ahora Sumied se conecta con Claude y con ChatGPT.')
  const { data, error } = await admin.rpc('conta_conector_registrar', { p_nombre: v.nombre, p_vueltas: v.vueltas })
  if (error) return errorOAuth(error.code === '54000' ? 429 : 500, 'invalid_client_metadata', error.code === '54000' ? error.message : 'No se ha podido dar de alta.')
  return json(201, {
    client_id: data, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: v.nombre, redirect_uris: v.vueltas,
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: 'leer',
  })
}

async function llaves(req: Request): Promise<Response> {
  const f = new URLSearchParams(await req.text())
  const cliente = f.get('client_id')
  if (!esUuid(cliente)) return errorOAuth(400, 'invalid_client', 'Falta la aplicación.')
  const acceso = llaveNueva(); const refresco = llaveNueva()
  const nuevas = { p_acceso: await huellaDe(acceso), p_refresco: await huellaDe(refresco) }
  let vale: { data: unknown; error: { message: string } | null }
  if (f.get('grant_type') === 'authorization_code') {
    const reto = await retoDe(f.get('code_verifier') ?? '')
    if (!reto) return errorOAuth(400, 'invalid_grant', 'Falta la comprobación (PKCE).')
    vale = await admin.rpc('conta_conector_canjear', { p_cliente: cliente, p_huella: await huellaDe(f.get('code') ?? ''), p_vuelta: f.get('redirect_uri') ?? '', p_reto: reto, ...nuevas })
  } else if (f.get('grant_type') === 'refresh_token') {
    vale = await admin.rpc('conta_conector_renovar', { p_cliente: cliente, p_huella: await huellaDe(f.get('refresh_token') ?? ''), ...nuevas })
  } else return errorOAuth(400, 'unsupported_grant_type', 'Eso no se puede pedir.')
  if (vale.error) { console.error('[conta-conector] llaves:', vale.error.message); return errorOAuth(503, 'temporarily_unavailable', 'Vuelve a probar en un minuto.') }
  if (vale.data !== true) return errorOAuth(400, 'invalid_grant', 'Ese permiso ya no vale. Vuelve a conectar Sumied.')
  return json(200, { access_token: acceso, token_type: 'Bearer', expires_in: 3600, refresh_token: refresco, scope: 'leer' })
}

async function soltar(req: Request): Promise<Response> {
  const t = new URLSearchParams(await req.text()).get('token')
  if (t) {
    const { error } = await admin.rpc('conta_conector_soltar', { p_huella: await huellaDe(t) })
    if (error) { console.error('[conta-conector] soltar:', error.message); return errorOAuth(503, 'temporarily_unavailable', 'Vuelve a probar en un minuto.') }
  }
  return json(200, {})
}

// ── Nuestras pantallas, con la sesión de la persona ─────────────────────────────────────────────────────────────────────
async function pantalla(req: Request): Promise<Response> {
  const jwt = /^Bearer (.+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1]
  const { data: u } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } }
  if (!u.user) return json(401, { ok: false, texto: 'Entra en Sumied para seguir.' })
  let p: { accion?: string; cuenta?: string; activo?: boolean; permiso?: string; cliente?: string; vuelta?: string; reto?: string }
  try { p = await req.json() } catch { return json(400, { ok: false, texto: 'La petición no se entiende.' }) }
  const persona = u.user.id
  const fallo = (e: { code?: string; message: string }) => {
    if (['42501', '22023', 'P0002'].includes(e.code ?? '')) return json(e.code === '42501' ? 403 : 400, { ok: false, texto: e.message })
    console.error('[conta-conector] pantalla:', p.accion, e.message)
    return json(500, { ok: false, texto: 'Sumied no ha podido hacerlo. Vuelve a probar en un minuto.' })
  }

  if (p.accion === 'ver' || p.accion === 'permitir') {
    // El permiso se da en el despacho que la persona tiene abierto, y tiene que ser el que ha visto en la pantalla.
    const { data: cuenta, error } = await admin.rpc('conta_conector_cuenta', { p_user: persona })
    if (error) return fallo(error)
    const despacho = cuenta as { id: string; nombre: string } | null
    if (!despacho) return json(403, { ok: false, texto: 'Tu usuario no tiene ningún despacho en Sumied.' })
    const vuelta = p.vuelta ?? ''
    const nombre = iaDeLaVuelta(vuelta)
    if (!esUuid(p.cliente) || !nombre) return json(400, { ok: false, texto: 'La petición de la IA no vale. Vuelve a empezar desde ella.' })
    const { data: app, error: e2 } = await admin.rpc('conta_conector_app', { p_cliente: p.cliente })
    if (e2) return fallo(e2)
    if (!app || !(app as { vueltas: string[] }).vueltas.includes(vuelta)) return json(400, { ok: false, texto: 'Sumied no conoce a esa aplicación. Quita el conector de tu IA y vuelve a añadirlo.' })
    if (p.accion === 'ver') {
      const { data: no, error: e3 } = await admin.rpc('conta_conector_porque_no', { p_user: persona, p_cuenta: despacho.id })
      if (e3) return fallo(e3)
      return json(200, { ok: true, ia: nombre, despacho, porque_no: no ?? null })
    }
    if (p.cuenta !== despacho.id) return json(409, { ok: false, texto: `Has cambiado de despacho: ahora tienes abierto «${despacho.nombre}». Vuelve a cargar esta página.` })
    const codigo = llaveNueva()
    const { error: e4 } = await admin.rpc('conta_conector_autorizar', { p_user: persona, p_cuenta: despacho.id, p_cliente: p.cliente, p_vuelta: vuelta, p_reto: p.reto ?? '', p_huella: await huellaDe(codigo) })
    if (e4) return fallo(e4)
    return json(200, { ok: true, codigo })
  }

  if (!esUuid(p.cuenta)) return json(400, { ok: false, texto: 'Falta el despacho.' })
  if (p.accion === 'encender' && typeof p.activo === 'boolean') {
    const { data, error } = await admin.rpc('conta_conector_encender', { p_user: persona, p_cuenta: p.cuenta, p_activo: p.activo })
    return error ? fallo(error) : json(200, { ok: true, cortadas: data })
  }
  if (p.accion === 'cortar' && esUuid(p.permiso)) {
    const { data, error } = await admin.rpc('conta_conector_cortar', { p_user: persona, p_cuenta: p.cuenta, p_permiso: p.permiso })
    if (error) return fallo(error)
    return data ? json(200, { ok: true }) : json(404, { ok: false, texto: 'Esa conexión ya estaba cortada.' })
  }
  if (p.accion === 'estado') {
    const { data, error } = await admin.rpc('conta_conector_estado', { p_user: persona, p_cuenta: p.cuenta })
    return error ? fallo(error) : json(200, { ok: true, estado: data })
  }
  return json(400, { ok: false, texto: 'La petición no se entiende.' })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const url = new URL(req.url)
  const ruta = url.pathname.replace(/^(\/functions\/v1)?\/conta-conector/, '').replace(/\/+$/, '') || '/'
  const base = `https://${hostDeSumied(url.searchParams.get('h')) ?? 'app.sumied.com'}`
  try {
    if (ruta === '/mcp') return await mcp(req, base)
    if (req.method === 'GET' && ruta === '/recurso') return json(200, metadatosDelRecurso(base))
    if (req.method === 'GET' && ruta === '/servidor') return json(200, metadatosDelServidor(base))
    if (req.method !== 'POST') return json(404, { error: 'not_found' })
    if (ruta === '/') return await pantalla(req)
    if (ruta === '/registro') return await registro(req)
    if (ruta === '/llave') return await llaves(req)
    if (ruta === '/soltar') return await soltar(req)
    return json(404, { error: 'not_found' })
  } catch (e) {
    console.error('[conta-conector]', ruta, e instanceof Error ? e.message : String(e))
    return json(500, { error: 'server_error' })
  }
})
