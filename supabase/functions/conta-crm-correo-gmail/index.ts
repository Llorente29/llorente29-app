// supabase/functions/conta-crm-correo-gmail/index.ts
//
// CW2/CW4 · CRM · Los Gmail conectados al CRM: el personal de cada persona y los compartidos de la cuenta (CW4).
// verify_jwt = false: Google vuelve aquí sin sesión, y el repaso llega con x-cron-secret; conectar y desconectar
// comprueban la sesión de la persona.
//
//   · POST { accion: 'conectar', cuenta, origen, compartido?, buzon? } (con sesión): la página de Google (leer y
//     enviar). Sin `compartido`, el Gmail de la persona; con él, uno compartido de la cuenta (solo un administrador
//     del CRM; `buzon` para reconectar uno que ya existe). La vuelta es ESTA función; al terminar, el navegador vuelve
//     a `origen` (un dominio de Sumied) + /conta/crm?correo=…
//   · GET ?code&state: Google vuelve. El permiso que dura, al Vault; el buzón, «conectada», con su dirección.
//   · POST { accion: 'borrador', cuenta, buzon, para, cc?, asunto, texto, html?, empresa? } (BOR1; con x-cron-secret o un
//     administrador del CRM): deja un BORRADOR en ese buzón compartido. No envía. Con `empresa`, su logo en «cid:logo».
//     El permiso se pide con { accion: 'conectar', buzon, borradores: true }.
//   · POST { accion: 'desconectar', cuenta, buzon? } (con sesión): se le dice a Google y se borra del Vault. Con
//     `buzon`, uno compartido (un administrador).
//   · POST { accion: 'repasar' } con x-cron-secret (el repaso de cada minuto y conta_crm_mandar_mensaje): lee lo
//     nuevo de cada buzón (historyId; la primera vez, 30 días), lo apunta (solo lo de contactos con ficha) y manda lo
//     que espera en la cola del correo.
//   · POST { accion: 'leer', cuenta, mensaje } y { accion: 'adjunto', cuenta, mensaje, adjunto } (con sesión, CW6):
//     el correo entero (html, texto, adjuntos) o un adjunto, pedidos a Gmail al abrirlo. No se guardan en Sumied.
//     Solo si quien lo pide puede ver ese mensaje (su RLS).
//   · POST { accion: 'reglas_propuestas', cuenta, buzon } (un administrador, CW6): de las etiquetas de un buzón
//     compartido, a qué dirección del despacho va cada una, con la persona de Sumied que tiene ese correo.
//
// Credenciales: CRM_GMAIL_CLIENT_ID y CRM_GMAIL_CLIENT_SECRET (la app «Sumied» del proyecto de Google Cloud).
// En ningún registro va un permiso ni el texto de un correo. Una cuenta de demostración no manda nada.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { MARCAS } from '../_shared/marcas.ts'
import { cuentaPuedeSalir, EN_LA_DEMO } from '../_shared/puerta.ts'
import { revocar } from '../_shared/gmail/gmail.ts'
import {
  abrirMensaje, acceso, base64url, CABECERAS, cambiarCodigo, correoEntero, credenciales, direcciones, FALTA_ALTA_CRM, FalloCorreo,
  ATASCO, gmail, idsNuevos, leerMensaje, MENSAJES_POR_VUELTA, SEGUNDOS_DE_TURNO, siguientePunto, MINUTOS_AUTORIZAR, otraCuenta, paginaDeGoogle, proponerReglas, proximoIntento, sePuedeRepetir, type MensajeCrm,
  type MensajeGmail, type Muestra,
} from './correo.ts'
import { correoDelBorrador, crearBorrador, htmlDeTexto, leerPeticion } from './borrador.ts'
import { logoDeLaFirma, type LogoAviso } from '../_shared/cobros/avisoCorreo.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? null
const CRED = credenciales(Deno.env.get('CRM_GMAIL_CLIENT_ID'), Deno.env.get('CRM_GMAIL_CLIENT_SECRET'))
/** La vuelta de Google: esta misma función (se da de alta tal cual en Google Cloud). */
const VUELTA = `${SUPABASE_URL}/functions/v1/conta-crm-correo-gmail`
const DOMINIOS = new Set([...Object.values(MARCAS).flatMap((m) => m.dominios), ...(Deno.env.get('GOOGLE_DOMINIOS') ?? '').split(',').map((x) => x.trim()).filter(Boolean)])

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const mal = (texto: string, status = 200) => json({ ok: false, texto }, status)

async function sha256(s: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('')
}
function aleatorio(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('')
}
function origenValido(origen: unknown): string | null {
  try {
    const u = new URL(String(origen))
    return u.protocol === 'https:' && DOMINIOS.has(u.host) ? `https://${u.host}` : null
  } catch { return null }
}
function aSumied(origen: string | null, resultado: string, texto?: string): Response {
  if (!origen) return new Response(texto ?? resultado, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  const q = new URLSearchParams({ correo: resultado, ...(texto ? { texto } : {}) })
  return new Response(null, { status: 302, headers: { Location: `${origen}/conta/crm?${q.toString()}` } })
}

interface Buzon {
  id: string; account_id: string; user_id: string; correo: string | null; estado: string; history_id: string | null
  estado_oauth_at: string | null; vuelta: string | null; compartido: boolean | null
  /** Hasta qué segundo (época) está leído lo que pasa de una vuelta, y con qué historyId se acabará: solo mientras se pone al día sin historyId. */
  sincro_cursor: number | null; sincro_hasta: string | null; sincro_error: string | null; conectado_at: string | null
}
const COLUMNAS = 'id, account_id, user_id, correo, estado, history_id, estado_oauth_at, vuelta, compartido, sincro_cursor, sincro_hasta, sincro_error, conectado_at'

async function esAdmin(db: SupabaseClient, cuenta: string, yo: string): Promise<boolean> {
  const { data } = await db.rpc('conta_crm_canal_es_admin', { p_cuenta: cuenta, p_user: yo })
  return data === true
}

// ── Conectar y desconectar (con la sesión de la persona) ───────────────────────────────────────────────────────────

async function conPersona(req: Request, db: SupabaseClient, b: Record<string, unknown>): Promise<Response> {
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
  const { data: u } = await sb.auth.getUser()
  const yo = u?.user?.id
  if (!yo) return mal('Entra en Sumied para conectar tu correo.', 401)
  const cuenta = String(b.cuenta ?? '')
  const { data: perfil } = await db.from('user_profiles').select('user_id').eq('account_id', cuenta).eq('user_id', yo).eq('active', true).maybeSingle()
  if (!perfil) return mal('Esa cuenta no es la tuya.', 403)

  // CW6 · Abrir un correo y bajar un adjunto: lo pide quien puede ver ese mensaje (su RLS), a Gmail, sin guardarlo.
  if (b.accion === 'leer' || b.accion === 'adjunto') return await abrir(sb, db, cuenta, b)

  const compartido = b.compartido === true || typeof b.buzon === 'string' || b.accion === 'borrador'
  if (compartido && !(await esAdmin(db, cuenta, yo))) {
    return mal('Los buzones compartidos del despacho los conecta y desconecta un administrador del CRM.', 403)
  }

  if (b.accion === 'conectar') {
    if (!CRED) return mal(FALTA_ALTA_CRM)
    const origen = origenValido(b.origen)
    if (!origen) return mal('Entra por la dirección de Sumied (app.sumied.com) para conectar el correo.')
    const state = aleatorio()
    const marca = { estado_oauth_huella: await sha256(state), estado_oauth_at: new Date().toISOString(), vuelta: origen }
    // El buzón que se conecta: el personal de la persona (uno por persona), un compartido que ya existe (reconectar)
    // o uno compartido nuevo (si resulta ser uno que la cuenta ya tenía, al volver se queda el de antes).
    let previo: { id: string; correo: string | null } | null = null
    if (typeof b.buzon === 'string') {
      const { data } = await db.from('conta_crm_canal_buzon').select('id, correo').eq('id', b.buzon).eq('account_id', cuenta).eq('compartido', true).maybeSingle()
      if (!data) return mal('Ese buzón compartido no es de esta cuenta.')
      previo = data
    } else if (!compartido) {
      const { data } = await db.from('conta_crm_canal_buzon').select('id, correo').eq('account_id', cuenta).eq('user_id', yo).not('compartido', 'is', true).maybeSingle()
      previo = data
    }
    const { error } = previo
      ? await db.from('conta_crm_canal_buzon').update(marca).eq('id', previo.id)
      : await db.from('conta_crm_canal_buzon').insert({ account_id: cuenta, user_id: yo, compartido, ...(compartido ? { desconocidos: 'clasificar' } : {}), ...marca })
    if (error) return mal(`No se ha podido empezar: ${error.message}`)
    const pista = compartido ? previo?.correo ?? null : u?.user?.email ?? null
    return json({
      ok: true, url: paginaDeGoogle(CRED, VUELTA, state, pista, compartido && b.borradores === true),
      texto: compartido ? 'Vas a Google: entra con la cuenta del buzón compartido y acepta ver y enviar correo.'
        : 'Vas a Google: entra con tu cuenta del despacho y acepta ver y enviar correo.',
    })
  }

  if (b.accion === 'borrador') return await borrador(db, cuenta, b)

  if (b.accion === 'desconectar') {
    const q = db.from('conta_crm_canal_buzon').select('id').eq('account_id', cuenta)
    const { data: bz } = typeof b.buzon === 'string' ? await q.eq('id', b.buzon).eq('compartido', true).maybeSingle()
      : await q.eq('user_id', yo).not('compartido', 'is', true).maybeSingle()
    if (!bz) return json({ ok: true, texto: compartido ? 'Ese buzón no estaba conectado al CRM.' : 'Tu correo no estaba conectado al CRM.' })
    const { data: renovacion, error: falloSecreto } = await db.rpc('conta_crm_canal_buzon_secreto', { p_buzon: bz.id })
    if (falloSecreto) return mal(`No se ha podido leer el permiso de Google: ${falloSecreto.message}`, 500)
    const avisado = typeof renovacion === 'string' && renovacion ? await revocar(fetch, renovacion) : true
    const { error } = await db.rpc('conta_crm_canal_buzon_quitar', { p_buzon: bz.id, p_estado: 'sin_conectar', p_motivo: null })
    if (error) return mal(`No se ha podido desconectar: ${error.message}`)
    const cual = compartido ? 'ese buzón' : 'tu correo'
    return json({ ok: true, texto: avisado ? `Desconectado: el CRM ya no lee ni envía desde ${cual}.` : 'Desconectado en Sumied. Google no ha contestado; si quieres, quita también a Sumied en la cuenta de Google › Seguridad.' })
  }
  if (b.accion === 'reglas_propuestas' && typeof b.buzon === 'string') return await reglasPropuestas(db, cuenta, b.buzon)
  return mal('No sé hacer eso.', 400)
}

// ── CW6 · Abrir un correo (cuerpo y adjuntos, de Gmail, sin guardarlos) ────────────────────────────────────────────

/** Tamaño máximo de un adjunto que se baja por aquí; lo más grande, desde Gmail. */
const MAX_ADJUNTO = 20 * 1024 * 1024
/** Imágenes en línea (logos, firmas) que se meten en el correo al abrirlo: cuántas y de qué tamaño como mucho. */
const MAX_EN_LINEA = 8, MAX_EN_LINEA_BYTES = 400 * 1024

async function abrir(sb: SupabaseClient, db: SupabaseClient, cuenta: string, b: Record<string, unknown>): Promise<Response> {
  // Con la sesión de la persona: si no puede ver el mensaje (RLS), no existe para ella.
  const { data: m } = await sb.from('conta_crm_canal_mensaje').select('id, account_id, buzon_id, gmail_id, proveedor_id')
    .eq('id', String(b.mensaje ?? '')).eq('account_id', cuenta).maybeSingle()
  if (!m) return mal('Ese correo no está en tu CRM.')
  if (!m.buzon_id) return mal('Este mensaje no es de un correo conectado (WhatsApp o escrito a mano): no hay nada más que abrir.')
  let token: string
  try { token = await accesoDe(db, { id: m.buzon_id }) } catch (e) {
    return mal(e instanceof Error ? `No se puede abrir en Gmail: ${e.message}` : 'No se puede abrir en Gmail.')
  }
  try {
    let gid = m.gmail_id as string | null
    if (!gid && m.proveedor_id && !String(m.proveedor_id).startsWith('gmail:')) {
      const q = new URLSearchParams({ q: `rfc822msgid:${m.proveedor_id}`, maxResults: '1', includeSpamTrash: 'true' })
      gid = (await gmail<{ messages?: { id: string }[] }>(fetch, token, `/messages?${q}`)).messages?.[0]?.id ?? null
    } else if (!gid && m.proveedor_id) gid = String(m.proveedor_id).split(':').pop() ?? null
    if (!gid) return mal('Gmail ya no tiene este correo (se borró del buzón).')

    if (b.accion === 'adjunto') {
      const id = String(b.adjunto ?? '')
      const r = await gmail<{ data?: string; size?: number }>(fetch, token, `/messages/${gid}/attachments/${encodeURIComponent(id)}`)
      if (!r.data) return mal('Gmail no ha dado ese adjunto.')
      if ((r.size ?? 0) > MAX_ADJUNTO) return mal('El adjunto es muy grande para abrirlo aquí: ábrelo en Gmail.')
      return json({ ok: true, datos: r.data })
    }

    const full = await gmail<MensajeGmail>(fetch, token, `/messages/${gid}?format=full`)
    const c = abrirMensaje(full)
    // Las imágenes en línea (cid:) se meten en el html como data:, para que el correo se vea como en Gmail.
    if (c.html) {
      const enLinea = c.adjuntos.filter((a) => a.enLinea && /^image\//.test(a.tipo) && a.tamano <= MAX_EN_LINEA_BYTES && c.html!.includes(`cid:${a.enLinea}`)).slice(0, MAX_EN_LINEA)
      for (const a of enLinea) {
        try {
          const r = await gmail<{ data?: string }>(fetch, token, `/messages/${gid}/attachments/${encodeURIComponent(a.id)}`)
          if (r.data) c.html = c.html!.split(`cid:${a.enLinea}`).join(`data:${a.tipo};base64,${r.data.replace(/-/g, '+').replace(/_/g, '/')}`)
        } catch { /* se queda sin esa imagen */ }
      }
      c.adjuntos = c.adjuntos.filter((a) => !(a.enLinea && enLinea.includes(a)))
    }
    if (!m.gmail_id) await db.from('conta_crm_canal_mensaje').update({ gmail_id: gid }).eq('id', m.id)
    return json({ ok: true, correo: c })
  } catch (e) {
    const f = e instanceof FalloCorreo ? e : new FalloCorreo('otro', String(e))
    if ((f as FalloCorreo & { estado?: number }).estado === 404) return mal('Gmail ya no tiene este correo (se borró del buzón).')
    return mal(`Gmail no ha contestado: ${f.message}`)
  }
}

// ── BOR1 · Un borrador en un buzón compartido ──────────────────────────────────────────────────────────────────────

async function borrador(db: SupabaseClient, cuenta: string, b: Record<string, unknown>): Promise<Response> {
  const p = leerPeticion(b)
  if (typeof p === 'string') return mal(p)
  if (!(await cuentaPuedeSalir(db, cuenta))) return mal(EN_LA_DEMO)
  const { data } = await db.from('conta_crm_canal_buzon').select(COLUMNAS).eq('id', String(b.buzon ?? '')).eq('account_id', cuenta).eq('compartido', true).maybeSingle()
  const bz = data as Buzon | null
  if (!bz || bz.estado !== 'conectada' || !bz.correo) return mal('Ese buzón compartido no está conectado.')
  try {
    let logo: LogoAviso | null = null
    let nombre: string | null = null
    if (p.empresa) {
      const { data: emp } = await db.from('company').select('legal_name, trade_name, logo_path').eq('id', p.empresa).eq('account_id', cuenta).maybeSingle()
      if (!emp) return mal('Esa empresa no es de esta cuenta.')
      nombre = emp.trade_name ?? emp.legal_name
      const { data: fi } = await db.from('conta_envio_firma').select('activa, logo_tipo, logo_b64').eq('company_id', p.empresa).maybeSingle()
      logo = logoDeLaFirma(fi)
      // La ruta del logo empieza por su cuenta: nunca se baja el de otra.
      if (!logo && emp.logo_path?.startsWith(`${cuenta}/`)) {
        const { data: f, error } = await db.storage.from('company-logos').download(emp.logo_path)
        if (error || !f) return mal('No se ha podido bajar el logo de la empresa: no se ha creado el borrador.')
        logo = { bytes: new Uint8Array(await f.arrayBuffer()), tipo: f.type || 'image/png' }
      }
      // Sin logo y con el diseño de la casa, sale sin él; con un html propio que lo pide, no se manda cojo.
      if (!logo && p.htmlPropio && p.html.includes('cid:logo')) return mal('Esa empresa no tiene logo: no se ha creado el borrador.')
      if (!logo && !p.htmlPropio) p.html = htmlDeTexto(p.texto, false)
    }
    const raw = correoDelBorrador(p, bz.correo, nombre, logo, `bor-${crypto.randomUUID()}`)
    const r = await crearBorrador(fetch, await accesoDe(db, bz), raw)
    // Un fallo aquí nunca desconecta el buzón: sin el permiso de borradores, leer y enviar siguen valiendo.
    return r.ok ? json({ ok: true, id: r.id, texto: `Borrador creado en ${bz.correo} para ${p.para}. No se ha enviado.` }) : mal(r.porque)
  } catch (e) {
    return mal(e instanceof Error ? e.message : String(e))
  }
}

// ── CW6 · Reglas sacadas de las etiquetas de un buzón compartido ───────────────────────────────────────────────────

async function reglasPropuestas(db: SupabaseClient, cuenta: string, buzon: string): Promise<Response> {
  const { data: bz } = await db.from('conta_crm_canal_buzon').select(COLUMNAS).eq('id', buzon).eq('account_id', cuenta).eq('compartido', true).maybeSingle()
  if (!bz || (bz as Buzon).estado !== 'conectada') return mal('Ese buzón compartido no está conectado.')
  try {
    const token = await accesoDe(db, bz as Buzon)
    const dominio = String((bz as Buzon).correo ?? '').split('@')[1]
    const { labels } = await gmail<{ labels?: { id: string; name: string; type?: string }[] }>(fetch, token, '/labels')
    const delUsuario = (labels ?? []).filter((l) => l.type === 'user').slice(0, 40)
    const muestras: Muestra[] = []
    for (const l of delUsuario) {
      const q = new URLSearchParams({ labelIds: l.id, maxResults: '25' })
      const ids = (await gmail<{ messages?: { id: string }[] }>(fetch, token, `/messages?${q}`)).messages ?? []
      const dirs: string[][] = []
      for (const { id } of ids) {
        const p = new URLSearchParams({ format: 'metadata' })
        for (const h of ['To', 'Cc', 'Delivered-To', 'X-Original-To']) p.append('metadataHeaders', h)
        const m = await gmail<MensajeGmail>(fetch, token, `/messages/${id}?${p}`)
        dirs.push((m.payload?.headers ?? []).flatMap((h) => direcciones(h.value)))
      }
      if (dirs.length) muestras.push({ etiqueta: l.name, direcciones: dirs })
    }
    const propuestas = proponerReglas(muestras, dominio ? [dominio] : [])
    const [{ data: personas }, { data: reglas }] = await Promise.all([
      db.rpc('conta_crm_canal_personas', { p_cuenta: cuenta }),
      db.from('conta_crm_canal_correo_regla').select('direccion').eq('buzon_id', buzon),
    ])
    const tiene = new Set((reglas ?? []).map((r) => String(r.direccion).toLowerCase()))
    const porCorreo = new Map(((personas ?? []) as { correo: string; nombre: string }[]).map((p) => [p.correo, p]))
    const vistas = new Set<string>()
    return json({
      ok: true, etiquetas: delUsuario.length,
      propuestas: propuestas.filter((p) => !vistas.has(p.direccion) && vistas.add(p.direccion)).map((p) => ({
        ...p, persona: porCorreo.get(p.direccion)?.correo ?? null, persona_nombre: porCorreo.get(p.direccion)?.nombre ?? null,
        ya_hay_regla: tiene.has(p.direccion),
      })),
    })
  } catch (e) {
    return mal(e instanceof Error ? `No se han podido leer las etiquetas: ${e.message}` : 'No se han podido leer las etiquetas.')
  }
}

// ── La vuelta de Google ────────────────────────────────────────────────────────────────────────────────────────────

async function vuelta(db: SupabaseClient, url: URL): Promise<Response> {
  const state = url.searchParams.get('state') ?? ''
  const code = url.searchParams.get('code') ?? ''
  if (!/^[0-9a-f]{64}$/.test(state)) return aSumied(null, 'mal', 'Google ha vuelto sin el permiso. Vuelve a conectar tu correo desde Sumied.')
  const { data } = await db.from('conta_crm_canal_buzon').select(COLUMNAS)
    .eq('estado_oauth_huella', await sha256(state)).maybeSingle()
  const bz = data as Buzon | null
  if (!bz) return aSumied(null, 'mal', 'Esta autorización ya se usó o no es de Sumied. Vuelve a conectar tu correo desde Sumied.')
  await db.from('conta_crm_canal_buzon').update({ estado_oauth_huella: null, estado_oauth_at: null }).eq('id', bz.id)
  if (!CRED) return aSumied(bz.vuelta, 'mal', FALTA_ALTA_CRM)
  if (url.searchParams.get('error') || !code) return aSumied(bz.vuelta, 'cancelado', 'No se ha conectado: en Google no se aceptó el permiso.')
  if (!bz.estado_oauth_at || Date.now() - Date.parse(bz.estado_oauth_at) > MINUTOS_AUTORIZAR * 60_000) {
    return aSumied(bz.vuelta, 'mal', `La autorización ha caducado (vale ${MINUTOS_AUTORIZAR} minutos). Vuelve a conectar.`)
  }
  try {
    const t = await cambiarCodigo(fetch, CRED, code, VUELTA)
    const perfil = await gmail<{ emailAddress?: string }>(fetch, t.acceso, '/profile')
    if (!perfil.emailAddress) throw new FalloCorreo('otro', 'Google no ha dicho qué correo es.')
    const ajena = otraCuenta(bz.compartido, bz.correo, perfil.emailAddress)
    // Sin revocar: en Google, revocar tumba todo el permiso de esa cuenta con Sumied, también su buzón personal.
    if (ajena) return aSumied(bz.vuelta, 'mal', ajena)
    // Otra cuenta de Google: lo leído de la anterior no vale; se empieza de cero ANTES de conectar (la función SQL ya borra el history_id).
    if ((bz.correo ?? '').toLowerCase() !== perfil.emailAddress.toLowerCase()) {
      const { error: falloBorrar } = await db.from('conta_crm_canal_buzon').update({ sincro_cursor: null, sincro_hasta: null, sincro_error: null }).eq('id', bz.id)
      if (falloBorrar) throw new FalloCorreo('otro', falloBorrar.message)
    }
    const { error } = await db.rpc('conta_crm_canal_buzon_conectado', { p_buzon: bz.id, p_correo: perfil.emailAddress, p_renovacion: t.renovacion })
    if (error) throw new FalloCorreo('otro', error.message)
    // Otra vez después: una lectura que empezó antes de conectar no puede haber dejado el punto de la cuenta anterior.
    if ((bz.correo ?? '').toLowerCase() !== perfil.emailAddress.toLowerCase()) {
      await db.from('conta_crm_canal_buzon').update({ sincro_cursor: null, sincro_hasta: null }).eq('id', bz.id)
    }
    return aSumied(bz.vuelta, 'conectado', `Conectado: ${perfil.emailAddress}. En unos minutos verás en el CRM los correos con ${bz.compartido ? 'los' : 'tus'} contactos.${!bz.compartido ? '' : t.borradores ? ' Puede crear borradores.' : ' No tiene permiso de borradores (se pide con «Permitir borradores»).'}`)
  } catch (e) {
    return aSumied(bz.vuelta, 'mal', e instanceof Error ? e.message : String(e))
  }
}

// ── El repaso: leer cada buzón y mandar lo que espera ──────────────────────────────────────────────────────────────

async function accesoDe(db: SupabaseClient, bz: Pick<Buzon, 'id'>): Promise<string> {
  if (!CRED) throw new FalloCorreo('otro', FALTA_ALTA_CRM)
  const { data: renovacion, error: falloSecreto } = await db.rpc('conta_crm_canal_buzon_secreto', { p_buzon: bz.id })
  if (falloSecreto) throw new FalloCorreo('otro', `No se ha podido leer el permiso de Google: ${falloSecreto.message}`) // un fallo pasajero NO es «falta el permiso» (borraría el secreto)
  if (typeof renovacion !== 'string' || !renovacion) throw new FalloCorreo('permiso', 'Falta el permiso de Google en Sumied. Vuelve a conectar tu correo.')
  return await acceso(fetch, CRED, renovacion)
}

async function quitarPorPermiso(db: SupabaseClient, buzon: string, motivo: string) {
  await db.rpc('conta_crm_canal_buzon_quitar', { p_buzon: buzon, p_estado: 'reconectar', p_motivo: motivo })
}

/** Las direcciones del despacho (reglas de ese buzón y los demás buzones de la cuenta): no son contactos. */
async function delDespacho(db: SupabaseClient, bz: Buzon): Promise<string[]> {
  const [reglas, buzones] = await Promise.all([
    db.from('conta_crm_canal_correo_regla').select('direccion').eq('buzon_id', bz.id),
    db.from('conta_crm_canal_buzon').select('correo').eq('account_id', bz.account_id).not('correo', 'is', null),
  ])
  return [...(reglas.data ?? []).map((r) => r.direccion as string), ...(buzones.data ?? []).map((r) => r.correo as string)]
}

async function leerBuzon(db: SupabaseClient, bz: Buzon, marca: string) {
  const token = await accesoDe(db, bz)
  const otros = await delDespacho(db, bz)
  // Si la vuelta anterior vio que no avanzaba (más correos en un mismo segundo que una tanda), esta lee una tanda mayor.
  const tamano = bz.sincro_error === ATASCO ? MENSAJES_POR_VUELTA * 5 : MENSAJES_POR_VUELTA
  const tanda = await idsNuevos(fetch, token, bz.history_id, bz.sincro_cursor, tamano)
  const { ids } = tanda
  // CW6 · Los nombres de las etiquetas del usuario (Label_12 → «altas@»), una vez por vuelta.
  const etiquetas = new Map<string, string>()
  if (ids.length) {
    try {
      const { labels } = await gmail<{ labels?: { id: string; name: string; type?: string }[] }>(fetch, token, '/labels')
      for (const l of labels ?? []) if (l.type === 'user') etiquetas.set(l.id, l.name)
    } catch { /* sin nombres: el correo entra igual */ }
  }
  // Se trabaja en tandas, de lo más viejo a lo más nuevo. El punto del buzón (historyId, o el cursor mientras se pone al día)
  // solo se guarda cuando TODO lo anterior está apuntado: si algo falla antes, la vuelta siguiente empieza donde esta.
  const mensajes: MensajeCrm[] = []
  const fechas: number[] = []
  for (const id of ids) {
    const q = new URLSearchParams({ format: 'metadata' })
    for (const h of CABECERAS) q.append('metadataHeaders', h)
    try {
      const m = await gmail<MensajeGmail>(fetch, token, `/messages/${id}?${q}`)
      fechas.push(Number(m.internalDate))
      const leido = leerMensaje(m, bz.correo ?? '', otros, etiquetas)
      if (leido && leido.contactos.length) mensajes.push(leido)
    } catch (e) {
      if (e instanceof FalloCorreo && (e as FalloCorreo & { estado?: number }).estado === 404) continue // borrado entre medias
      throw e
    }
  }
  let r = { apuntados: 0, repetidos: 0, sin_ficha: 0, prospectos: 0, por_clasificar: 0 }
  for (let i = 0; i < mensajes.length; i += 50) {
    const { data, error } = await db.rpc('conta_crm_canal_correo_apuntar', { p_buzon: bz.id, p_mensajes: mensajes.slice(i, i + 50) })
    if (error) throw new FalloCorreo('otro', error.message)
    const d = data as typeof r
    r = { apuntados: r.apuntados + d.apuntados, repetidos: r.repetidos + d.repetidos, sin_ficha: r.sin_ficha + d.sin_ficha, prospectos: r.prospectos + (d.prospectos ?? 0),
      por_clasificar: r.por_clasificar + (d.por_clasificar ?? 0) }
  }
  // CW6 · De lo que se ha guardado: su id en este Gmail, sus etiquetas y si trae adjuntos (para la bandeja).
  for (let i = 0; i < mensajes.length; i += 200) {
    const { error } = await db.rpc('conta_crm_canal_correo_detalles', {
      p_buzon: bz.id, p_mensajes: mensajes.slice(i, i + 200).map((m) => ({ id: m.id, gmail_id: m.gmail_id, etiquetas: m.etiquetas, adjuntos: m.adjuntos })),
    })
    if (error) console.error('[conta-crm-correo-gmail] no se han podido apuntar los detalles:', error.message)
  }
  // El punto del buzón, solo si el turno sigue siendo de esta ejecución y el buzón sigue conectado. Si falla, se lanza: no se pierde en silencio.
  const { campos, atascado } = siguientePunto(bz, tanda, fechas)
  // Y solo si no se ha reconectado (otra cuenta, o la misma) mientras se leía: conectado_at y correo siguen siendo los de la lectura.
  let guardar = db.from('conta_crm_canal_buzon')
    .update({ sincro_at: new Date().toISOString(), sincro_error: atascado ? ATASCO : null, ...campos })
    .eq('id', bz.id).eq('estado', 'conectada').eq('sincro_turno_hasta', marca)
  guardar = bz.conectado_at == null ? guardar.is('conectado_at', null) : guardar.eq('conectado_at', bz.conectado_at)
  guardar = bz.correo == null ? guardar.is('correo', null) : guardar.eq('correo', bz.correo)
  const { data: guardado, error: falloPunto } = await guardar.select('id')
  if (falloPunto) throw new FalloCorreo('otro', `No se ha podido guardar el punto de lectura: ${falloPunto.message}`)
  if (!guardado?.length) throw new FalloCorreo('otro', 'El buzón se desconectó o su turno caducó antes de guardar el punto de lectura; se repite en la vuelta siguiente.')
  return { ...r, leidos: ids.length, quedan: tanda.quedan }
}

interface PorEnviar {
  mensaje_id: string; cuenta: string; buzon_id: string | null; desde: string | null; para: string; asunto: string | null
  texto: string | null; hilo: string | null; en_respuesta_a: string | null; referencias: string | null; intentos: number
}

async function resultado(db: SupabaseClient, id: string, rfc: string | null, hilo: string | null, error: string | null, repetir: Date | null) {
  const { error: e } = await db.rpc('conta_crm_canal_correo_resultado', {
    p_mensaje: id, p_id: rfc, p_hilo: hilo, p_error: error, p_repetir_at: repetir ? repetir.toISOString() : null,
  })
  if (e) console.error('[conta-crm-correo-gmail] no se ha podido apuntar el resultado:', e.message)
}

async function enviar(db: SupabaseClient) {
  const { data, error } = await db.rpc('conta_crm_canal_correo_por_enviar', { p_limite: 20 })
  if (error) throw new Error(error.message)
  const tokens = new Map<string, string | FalloCorreo>()
  let enviados = 0, fallidos = 0, aRepetir = 0
  // CRM P4 · Las copias (Cc y Bcc) de lo que sale, de esos mensajes y de su cuenta (regla 9).
  const salen = (data ?? []) as PorEnviar[]
  const copias = new Map<string, { cc: string[] | null; cco: string[] | null }>()
  if (salen.length) {
    const { data: cs, error: ce } = await db.from('conta_crm_canal_mensaje').select('id, account_id, cc, cco')
      .in('account_id', [...new Set(salen.map((m) => m.cuenta))]).in('id', salen.map((m) => m.mensaje_id))
    if (ce) throw new Error(ce.message)
    for (const x of (cs ?? []) as { id: string; account_id: string; cc: string[] | null; cco: string[] | null }[]) {
      if (salen.some((m) => m.mensaje_id === x.id && m.cuenta === x.account_id)) copias.set(x.id, { cc: x.cc, cco: x.cco })
    }
  }
  for (const m of salen) {
    if (!(await cuentaPuedeSalir(db, m.cuenta))) { await resultado(db, m.mensaje_id, null, null, EN_LA_DEMO, null); fallidos++; continue }
    if (!m.buzon_id || !m.desde) { await resultado(db, m.mensaje_id, null, null, 'El correo desde el que salía ya no está conectado al CRM.', null); fallidos++; continue }
    if (!tokens.has(m.buzon_id)) {
      try { tokens.set(m.buzon_id, await accesoDe(db, { id: m.buzon_id })) } catch (e) {
        const f = e instanceof FalloCorreo ? e : new FalloCorreo('otro', String(e))
        if (f.tipo === 'permiso') await quitarPorPermiso(db, m.buzon_id, f.message)
        tokens.set(m.buzon_id, f)
      }
    }
    const t = tokens.get(m.buzon_id)!
    if (t instanceof FalloCorreo) {
      const repetir = sePuedeRepetir(t.tipo) ? proximoIntento(m.intentos, new Date()) : null
      await resultado(db, m.mensaje_id, null, null, t.message, repetir)
      if (repetir) aRepetir++; else fallidos++
      continue
    }
    const raw = correoEntero({
      desde: m.desde, desdeNombre: null, para: m.para, asunto: m.asunto ?? '(sin asunto)', texto: m.texto ?? '',
      enRespuestaA: m.en_respuesta_a, referencias: m.referencias, clave: m.mensaje_id,
      cc: copias.get(m.mensaje_id)?.cc ?? null, cco: copias.get(m.mensaje_id)?.cco ?? null,
    })
    try {
      const r = await gmail<{ id?: string; threadId?: string }>(fetch, t, '/messages/send', {
        method: 'POST', body: JSON.stringify({ raw: base64url(raw), ...(m.hilo ? { threadId: m.hilo } : {}) }),
      })
      // El Message-ID con el que ha quedado en Gmail (el que verá la lectura de este y de otros buzones): así lo
      // enviado desde el CRM no se apunta dos veces. Si no se puede leer, el que se puso al escribirlo.
      let rfc = `crm-${m.mensaje_id}@sumied.com`
      if (r.id) {
        try {
          const visto = await gmail<MensajeGmail>(fetch, t, `/messages/${r.id}?format=metadata&metadataHeaders=Message-ID`)
          rfc = leerMensaje(visto, m.desde)?.id ?? rfc
        } catch { /* se queda el nuestro */ }
      }
      await resultado(db, m.mensaje_id, rfc, r.threadId ?? null, null, null)
      enviados++
    } catch (e) {
      const f = e instanceof FalloCorreo ? e : new FalloCorreo('otro', String(e))
      if (f.tipo === 'permiso') await quitarPorPermiso(db, m.buzon_id, f.message)
      const repetir = sePuedeRepetir(f.tipo) ? proximoIntento(m.intentos, new Date()) : null
      await resultado(db, m.mensaje_id, null, null, `Gmail: ${f.message}`, repetir)
      if (repetir) aRepetir++; else fallidos++
    }
  }
  return { enviados, fallidos, aRepetir }
}

async function repasar(db: SupabaseClient) {
  const desde = new Date(Date.now() - 2 * 60_000).toISOString()
  const { data, error } = await db.from('conta_crm_canal_buzon').select(COLUMNAS)
    .eq('estado', 'conectada').or(`sincro_at.is.null,sincro_at.lt.${desde}`).order('sincro_at', { ascending: true, nullsFirst: true }).limit(10)
  if (error) throw new Error(`No se han podido leer los buzones: ${error.message}`)
  const buzones = []
  for (const pendiente of (data ?? []) as Buzon[]) {
    // Un turno por buzón: si otra ejecución lo está leyendo, esta lo deja (dos a la vez se pisan al apuntar). El turno caduca solo.
    const { data: marca, error: falloTurno } = await db.rpc('conta_crm_canal_buzon_turno', { p_buzon: pendiente.id, p_segundos: SEGUNDOS_DE_TURNO })
    if (falloTurno) { buzones.push({ buzon: pendiente.id, error: 'turno', detalle: falloTurno.message.slice(0, 200) }); continue }
    if (typeof marca !== 'string' || !marca) { buzones.push({ buzon: pendiente.id, omitido: 'lo está leyendo otra ejecución' }); continue }
    try {
      // La fila se lee DESPUÉS de tomar el turno: así el punto es el que dejó la ejecución anterior.
      const { data: fila, error: falloFila } = await db.from('conta_crm_canal_buzon').select(COLUMNAS).eq('id', pendiente.id).maybeSingle()
      if (falloFila) throw new Error(`No se ha podido leer el buzón: ${falloFila.message}`)
      const bz = fila as Buzon | null
      if (!bz || bz.estado !== 'conectada') { buzones.push({ buzon: pendiente.id, omitido: 'ya no está conectado' }); continue }
      try {
        buzones.push({ buzon: bz.id, ...(await leerBuzon(db, bz, marca)) })
      } catch (e) {
        const f = e instanceof FalloCorreo ? e : new FalloCorreo('otro', e instanceof Error ? e.message : String(e))
        if (f.tipo === 'permiso') await quitarPorPermiso(db, bz.id, f.message)
        else await db.from('conta_crm_canal_buzon').update({ sincro_at: new Date().toISOString(), sincro_error: f.message.slice(0, 500) }).eq('id', bz.id).eq('sincro_turno_hasta', marca)
        buzones.push({ buzon: bz.id, error: f.tipo })
      }
    } finally {
      await db.rpc('conta_crm_canal_buzon_soltar', { p_buzon: pendiente.id, p_marca: marca })
    }
  }
  return { buzones, envio: await enviar(db) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  const url = new URL(req.url)
  if (req.method === 'GET') return await vuelta(db, url)
  if (req.method !== 'POST') return mal('No sé hacer eso.', 405)
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  if (b.accion === 'repasar') {
    if (!CRON || req.headers.get('x-cron-secret') !== CRON) return mal('Solo el servidor.', 401)
    try { return json({ ok: true, ...(await repasar(db)) }) } catch (e) {
      console.error('[conta-crm-correo-gmail] el repaso ha fallado:', e instanceof Error ? e.message : String(e))
      return mal('El repaso ha fallado.', 500)
    }
  }
  // El servidor deja borradores sin sesión, con la misma clave que el repaso.
  if (b.accion === 'borrador' && CRON && req.headers.get('x-cron-secret') === CRON) return await borrador(db, String(b.cuenta ?? ''), b)
  return await conPersona(req, db, b)
})
