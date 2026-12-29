// supabase/functions/conta-drive-guardar/index.ts
//
// GDR1 · GUARDAR EN DRIVE LO QUE MANDAN LOS CLIENTES (Julio, 17/12). Las reglas, en _shared/drive/guardar.ts (probadas
// en tests/conta/gdr1/); la escritura en Drive, en _shared/drive/escritor.ts; la base, en la 20261217T2100. Aquí solo
// se pone el mundo. verify_jwt = false: Google vuelve aquí sin sesión y el reloj llega con x-cron-secret; a una persona
// se la comprueba dentro, con su token.
//
//   · POST { accion: 'conectar', cuenta, origen, ruta } (administrador o encargado): la página de Google (permiso de
//     Drive); entra con contacto@ del despacho. La vuelta es ESTA función (GET ?code&state).
//   · POST { accion: 'desconectar', cuenta }: se le dice a Google y se borra del Vault.
//   · POST { accion: 'madre', cuenta, enlace, activa? }: la carpeta CLIENTES (su enlace) y el interruptor.
//   · POST { accion: 'reloj' } con x-cron-secret (cada 5 min): por cada cuenta encendida y conectada, 1) lo que espera en
//     la cola (WhatsApp, vía conta_drive_guardar) y 2) los adjuntos de los correos nuevos de clientes reconocidos del buzón
//     compartido del CRM. Copia a <carpeta del cliente>/RECIBIDO DEL CLIENTE/AAAA-MM/AAAA-MM-DD correo - <original>.
//   · POST { accion: 'pasar', cuenta }: una pasada ahora (administrador o encargado).
//
// Credenciales: las mismas del alta de Sumied en Google Cloud que el Gmail del CRM (CRM_GMAIL_CLIENT_ID y _SECRET). Hay que
// dar de alta, en esa app, la vuelta https://<proyecto>.supabase.co/functions/v1/conta-drive-guardar y activar la API de Drive.
// Sin IA: copiar cuesta 0. En ningún registro va un permiso ni el contenido de un fichero.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { MARCAS } from '../_shared/marcas.ts'
import { cuentaPuedeSalir, EN_LA_DEMO } from '../_shared/puerta.ts'
import { acceso as accesoGmail, abrirMensaje, direcciones, FalloCorreo, gmail, type MensajeGmail } from '../conta-crm-correo-gmail/correo.ts'
import { consultaGmail, empresaPorContenido, reglaDe } from '../_shared/drive/proveedores.ts'
import { cabeEnLaPasada, fetchDeAdjunto } from '../_shared/drive/adjunto.ts'
import { carpetaDelEnlace } from '../_shared/drive/lector.ts'
import {
  acceso as accesoDrive, asegurarRuta, cambiarCodigo, crearCarpeta, FalloEscritura, nombreDe, paginaDeGoogle, quienEs, subcarpetas, subirFichero,
  hayNombre, yaHayContenido, type Credenciales,
} from '../_shared/drive/escritor.ts'
import { buscarCarpetaDelCliente, conSufijo, destino, diaMadrid, MAX_BYTES, nombreCarpetaNueva, nombreFichero, porQueNoSeGuarda } from '../_shared/drive/guardar.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? null
const CLIENT_ID = (Deno.env.get('CRM_GMAIL_CLIENT_ID') ?? '').trim()
const CLAVE = (Deno.env.get('CRM_GMAIL_CLIENT_SECRET') ?? '').trim()
const CRED: Credenciales | null = CLIENT_ID && CLAVE ? { clientId: CLIENT_ID, clave: CLAVE } : null
const VUELTA = `${SUPABASE_URL}/functions/v1/conta-drive-guardar`
const BUCKET = 'receipt-uploads'
const MINUTOS_AUTORIZAR = 20
const TOPE_MS = 110_000
const CORREOS_POR_PASADA = 20
const DOMINIOS = new Set([...Object.values(MARCAS).flatMap((m) => m.dominios), ...(Deno.env.get('GOOGLE_DOMINIOS') ?? '').split(',').map((x) => x.trim()).filter(Boolean)])
const SIN_ALTA = 'Aún no se puede conectar Drive: falta el alta de Sumied en Google Cloud (CRM_GMAIL_CLIENT_ID y CRM_GMAIL_CLIENT_SECRET).'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const mal = (texto: string, status = 200) => json({ ok: false, texto }, status)
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const sha256 = async (b: Uint8Array) => hex(await crypto.subtle.digest('SHA-256', b))
const aleatorio = () => [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('')
const sha256Texto = async (s: string) => sha256(new TextEncoder().encode(s))

/** Solo una dirección de Sumied y una ruta de /conta/…: la vuelta nunca lleva a otro sitio. */
function vueltaValida(origen: unknown, ruta: unknown): string | null {
  try {
    const u = new URL(String(origen))
    if (u.protocol !== 'https:' || !DOMINIOS.has(u.host)) return null
    const r = String(ruta ?? '/conta/puerta')
    return r.startsWith('/conta/') && !r.startsWith('//') && !r.includes('://') ? `https://${u.host}${r.split('?')[0]}` : `https://${u.host}/conta/puerta`
  } catch { return null }
}
function aSumied(vuelta: string | null, resultado: string, texto?: string): Response {
  if (!vuelta) return new Response(texto ?? resultado, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  const q = new URLSearchParams({ drive: resultado, ...(texto ? { texto } : {}) })
  return new Response(null, { status: 302, headers: { Location: `${vuelta}?${q.toString()}` } })
}

async function persona(req: Request, cuenta: string) {
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return null
  const usr = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data: u } = await usr.auth.getUser(auth.slice(7))
  if (!u?.user) return null
  const { data: puede } = await usr.rpc('conta_drive_puede_ajustar', { p_cuenta: cuenta })
  return puede === true ? { usr, id: u.user.id } : null
}

// ── Conectar, vuelta de Google, desconectar, carpeta madre ─────────────────────────────────────────────────────────

async function conPersona(req: Request, db: SupabaseClient, b: Record<string, unknown>): Promise<Response> {
  const cuenta = String(b.cuenta ?? '')
  const yo = await persona(req, cuenta)
  if (!yo) return mal('Solo un administrador o un encargado de la cuenta puede hacer esto.', 403)

  if (b.accion === 'conectar') {
    if (!CRED) return mal(SIN_ALTA)
    const vuelta = vueltaValida(b.origen, b.ruta)
    if (!vuelta) return mal('Entra por la dirección de Sumied (app.sumied.com) para conectar Drive.')
    const state = aleatorio()
    const { error } = await db.from('conta_drive_conexion').upsert({
      account_id: cuenta, estado_oauth_huella: await sha256Texto(state), estado_oauth_at: new Date().toISOString(), vuelta, cambiada_at: new Date().toISOString(),
    }, { onConflict: 'account_id' })
    if (error) return mal(`No se ha podido empezar: ${error.message}`)
    const { data: c } = await db.from('conta_drive_conexion').select('correo').eq('account_id', cuenta).maybeSingle()
    return json({ ok: true, url: paginaDeGoogle(CRED, VUELTA, state, c?.correo ?? null), texto: 'Vas a Google: entra con la cuenta del despacho (contacto@) y acepta el permiso de Drive.' })
  }

  if (b.accion === 'desconectar') {
    // No se revoca en Google: es la misma app y la misma cuenta que el Gmail del CRM, y revocar quitaría también ese permiso.
    await db.from('conta_drive_conexion').update({ activa: false }).eq('account_id', cuenta)
    const { error } = await db.rpc('_conta_drive_quitar', { p_cuenta: cuenta, p_estado: 'sin_conectar', p_motivo: null })
    if (error) return mal(`No se ha podido desconectar: ${error.message}`)
    return json({ ok: true, texto: 'Drive desconectado: Sumied ya no guarda nada en las carpetas. En Google sigue el permiso; para quitarlo del todo, hazlo en la cuenta de Google › Seguridad (ojo: es el mismo del CRM).' })
  }

  if (b.accion === 'madre') {
    const id = carpetaDelEnlace(typeof b.enlace === 'string' ? b.enlace : '')
    if (!id) return mal('Eso no es el enlace de una carpeta de Drive. Cópialo de la barra del navegador, con la carpeta CLIENTES abierta.')
    let nombre: string
    try { nombre = await nombreDe(fetch, await tokenDrive(db, cuenta), id) } catch (e) {
      return mal(e instanceof FalloEscritura && e.tipo === 'no_esta' ? 'Con la cuenta conectada no veo esa carpeta: compártela con ella o revisa el enlace.' : `No se ha podido comprobar: ${(e as Error).message}`)
    }
    const { error } = await yo.usr.rpc('conta_drive_conexion_ajustar', { p_cuenta: cuenta, p_carpeta_madre: id, p_nombre: nombre, p_activa: typeof b.activa === 'boolean' ? b.activa : null, p_quien_nombre: typeof b.quien === 'string' ? b.quien : null })
    if (error) return mal(error.message)
    return json({ ok: true, nombre, texto: `Carpeta de clientes: «${nombre}».` })
  }

  if (b.accion === 'pasar') return json(await pasar(db, cuenta, Date.now() + TOPE_MS))
  return mal('No sé hacer eso.', 400)
}

async function vuelta(db: SupabaseClient, url: URL): Promise<Response> {
  const state = url.searchParams.get('state') ?? '', code = url.searchParams.get('code') ?? ''
  if (!/^[0-9a-f]{64}$/.test(state)) return aSumied(null, 'mal', 'Google ha vuelto sin el permiso. Vuelve a conectar Drive desde Sumied.')
  const { data: c } = await db.from('conta_drive_conexion').select('account_id, vuelta, estado_oauth_at').eq('estado_oauth_huella', await sha256Texto(state)).maybeSingle()
  if (!c) return aSumied(null, 'mal', 'Esta autorización ya se usó o no es de Sumied. Vuelve a conectar Drive desde Sumied.')
  await db.from('conta_drive_conexion').update({ estado_oauth_huella: null, estado_oauth_at: null }).eq('account_id', c.account_id)
  if (!CRED) return aSumied(c.vuelta, 'mal', SIN_ALTA)
  if (url.searchParams.get('error') || !code) return aSumied(c.vuelta, 'cancelado', 'No se ha conectado: en Google no se aceptó el permiso.')
  if (!c.estado_oauth_at || Date.now() - Date.parse(c.estado_oauth_at) > MINUTOS_AUTORIZAR * 60_000) return aSumied(c.vuelta, 'mal', `La autorización ha caducado (vale ${MINUTOS_AUTORIZAR} minutos). Vuelve a conectar.`)
  try {
    const t = await cambiarCodigo(fetch, CRED, code, VUELTA)
    const correo = await quienEs(fetch, t.acceso)
    // Solo vale la cuenta de Google de un buzón compartido ya conectado al CRM de esta cuenta (contacto@): así nadie puede
    // dejar que el Drive de otra persona quede enlazado a esta cuenta con un enlace de Google reenviado.
    const { data: buzon } = await db.from('conta_crm_canal_buzon').select('id').eq('account_id', c.account_id).eq('compartido', true).eq('estado', 'conectada').ilike('correo', correo).limit(1)
    if (!buzon?.length) throw new FalloEscritura('permiso', `La cuenta de Google ${correo} no es un buzón compartido conectado al CRM de esta cuenta. Entra con la cuenta del despacho (contacto@).`)
    const { error } = await db.rpc('_conta_drive_conectado', { p_cuenta: c.account_id, p_correo: correo, p_renovacion: t.renovacion })
    if (error) throw new FalloEscritura('otro', error.message)
    return aSumied(c.vuelta, 'conectado', `Drive conectado con ${correo}. Falta indicar la carpeta CLIENTES y encender.`)
  } catch (e) { return aSumied(c.vuelta, 'mal', e instanceof Error ? e.message : String(e)) }
}

async function tokenDrive(db: SupabaseClient, cuenta: string): Promise<string> {
  if (!CRED) throw new FalloEscritura('otro', SIN_ALTA)
  const { data: renovacion } = await db.rpc('_conta_drive_secreto', { p_cuenta: cuenta })
  if (typeof renovacion !== 'string' || !renovacion) throw new FalloEscritura('permiso', 'Falta el permiso de Drive en Sumied. Vuelve a conectar Drive.')
  return await accesoDrive(fetch, CRED, renovacion)
}

// ── La pasada ──────────────────────────────────────────────────────────────────────────────────────────────────────

interface Cliente { party_id: string; nombre: string; nif: string | null; folder_id: string | null; activa: boolean }
interface Fichero { nombre: string; tipo: string; bytes: Uint8Array; momento: string; canal: 'correo' | 'whatsapp'; mensaje: string | null; colaId: string | null }
interface Resumen { copiados: number; repetidos: number; saltados: number; carpetasCreadas: number; correos: number; fallos: number; proveedores?: number }

/** La carpeta del cliente: la apuntada; si no, una de CLIENTES por NIF o nombre; solo si no hay ninguna, se crea. */
async function carpetaDe(db: SupabaseClient, token: string, cuenta: string, madre: string, c: Cliente, hijas: { cache?: { id: string; name: string }[] }, r: Resumen): Promise<string> {
  if (c.folder_id) return c.folder_id
  hijas.cache ??= await subcarpetas(fetch, token, madre)
  // Las carpetas ya apuntadas a otro cliente de esta cuenta no se reparten otra vez (aunque el nombre case).
  const { data: apuntadas } = await db.from('conta_drive_cliente').select('folder_id').eq('account_id', cuenta)
  const h = buscarCarpetaDelCliente(hijas.cache, c.nombre, c.nif, new Set((apuntadas ?? []).map((x) => x.folder_id as string)))
  let id: string, nombre: string, origen: 'nif' | 'nombre' | 'creada'
  if (h) { id = h.id; nombre = h.nombre; origen = h.origen } else {
    nombre = nombreCarpetaNueva(c.nombre, c.nif)
    id = await crearCarpeta(fetch, token, nombre, madre)
    hijas.cache.push({ id, name: nombre })
    origen = 'creada'; r.carpetasCreadas++
  }
  const { error } = await db.rpc('_conta_drive_cliente_apuntar', { p_cuenta: cuenta, p_party: c.party_id, p_folder: id, p_nombre: nombre, p_origen: origen, p_quien: 'Sumied (GDR1)' })
  if (error) throw new Error(`No se ha podido apuntar la carpeta del cliente: ${error.message}`)
  c.folder_id = id
  return id
}

/** Copia un fichero a la carpeta del cliente. Devuelve 'guardado' o 'repetido'. */
async function copiar(db: SupabaseClient, token: string, cuenta: string, carpeta: string, c: Cliente, f: Fichero, rutas: Map<string, string>): Promise<'guardado' | 'repetido'> {
  const hash = await sha256(f.bytes)
  // El índice único de lo guardado es por (carpeta, contenido): una carpeta de Drive es una sola, sea de la cuenta que sea.
  const { data: ya } = await db.from('conta_drive_guardado').select('id').eq('folder_id', carpeta).eq('sha256', hash).eq('estado', 'guardado').limit(1)
  const d = destino(f.momento, f.canal, f.nombre)
  const base = { cuenta, party: c.party_id, origen: f.canal, mensaje: f.mensaje, nombre: f.nombre, tipo: f.tipo, bytes: f.bytes.length, sha256: hash, folder_id: carpeta, id: f.colaId }
  const apuntar = async (extra: Record<string, unknown>) => {
    const { error } = await db.rpc('_conta_drive_guardado_apuntar', { p: { ...base, ...extra } })
    if (error) throw new Error(`No se ha podido apuntar lo guardado: ${error.message}`)
  }
  if (ya?.length) { await apuntar({}); return 'repetido' }
  const clave = `${carpeta}/${d.carpetas.join('/')}`
  let destinoId = rutas.get(clave)
  if (!destinoId) { destinoId = await asegurarRuta(fetch, token, carpeta, d.carpetas); rutas.set(clave, destinoId) }
  // Red de abajo: si Drive ya tiene ESE contenido (la base perdió el apunte), no se sube otro. Un fichero distinto con el
  // mismo nombre no se pisa ni se da por bueno: se sube con (2), (3)…
  let sub = await yaHayContenido(fetch, token, destinoId, hash)
  let nombreFinal = d.nombre
  if (!sub) {
    for (let n = 2; n < 30 && await hayNombre(fetch, token, destinoId, nombreFinal); n++) nombreFinal = conSufijo(d.nombre, n)
    sub = await subirFichero(fetch, token, destinoId, nombreFinal, f.bytes, f.tipo, hash)
  }
  await apuntar({ drive_id: sub.id, md5: sub.md5, ruta_drive: `${d.carpetas.join('/')}/${nombreFinal}` })
  return 'guardado'
}

const CORREOS_PROVEEDOR_POR_PASADA = 8

/**
 * GDP1 · Pasada 3: las facturas de proveedores. Por cada buzón compartido conectado, busca en Gmail los correos con adjunto de los
 * remitentes que el despacho apuntó (conta_drive_remitente) y copia los PDF, fotos y XML a la carpeta de gastos de la empresa de la regla,
 * sin pasar por el CRM (no crea conversaciones ni prospectos; los automáticos, como GoCardless, valen). La carpeta la lee conta-drive-gastos,
 * que es quien comprueba que la factura no esté ya en Sumied ni en Cegid. Aquí, además: el mismo contenido no se sube dos veces a la carpeta.
 */
async function proveedores(db: SupabaseClient, token: string, cuenta: string, hastaMs: number, r: Resumen): Promise<void> {
  const { data: rs } = await db.rpc('_conta_drive_remitentes_activos', { p_cuenta: cuenta })
  const reglas = (rs ?? []) as { id: string; company_id: string; patron: string; desde: string; nif: string | null; nombres: (string | null)[]; folder_id: string | null }[]
  if (!reglas.length) return
  const { data: bz } = await db.rpc('_conta_drive_proveedor_buzones', { p_cuenta: cuenta })
  const empresas = [...new Set(reglas.map((x) => x.company_id))]
  const carpetaDe = (e: string) => reglas.find((x) => x.company_id === e && x.folder_id)?.folder_id ?? null
  const desdeMin = reglas.map((x) => x.desde).sort()[0]
  let bajados = 0
  let hechos = 0
  const apuntar = (buzon: string, id: string, resultado: string, extra: Record<string, unknown> = {}) =>
    db.rpc('_conta_drive_proveedor_hecho', { p_cuenta: cuenta, p_buzon: buzon, p_gmail: id, p_resultado: resultado, ...extra })
  for (const buzon of (bz ?? []) as string[]) {
    if (Date.now() > hastaMs - 25_000) return
    const { data: ren } = await db.rpc('conta_crm_canal_buzon_secreto', { p_buzon: buzon })
    if (typeof ren !== 'string' || !ren || !CRED) continue // el buzón sin permiso ya lo avisa el CRM
    const tg = await accesoGmail(fetch, CRED, ren)
    const lista = await gmail<{ messages?: { id: string }[] }>(fetch, tg, `/messages?${new URLSearchParams({ q: consultaGmail(reglas.map((x) => x.patron), desdeMin), maxResults: '100' })}`)
    const ids = (lista.messages ?? []).map((x) => x.id)
    if (!ids.length) continue
    const { data: vistos } = await db.rpc('_conta_drive_proveedor_vistos', { p_buzon: buzon, p_ids: ids })
    const hechosYa = new Set((vistos ?? []) as string[])
    const nuevos = ids.filter((id) => !hechosYa.has(id)).reverse() // los más antiguos primero
    const { data: fz } = await db.rpc('_conta_drive_proveedor_forzadas', { p_buzon: buzon, p_ids: nuevos })
    const forzadas = (fz ?? {}) as Record<string, string>
    for (const id of nuevos) {
      if (hechos >= CORREOS_PROVEEDOR_POR_PASADA || Date.now() > hastaMs - 25_000) return
      try {
        const completo = await gmail<MensajeGmail>(fetch, tg, `/messages/${id}?format=full`)
        if ((completo.labelIds ?? []).some((l) => ['SENT', 'DRAFT', 'SPAM', 'TRASH'].includes(l))) { await apuntar(buzon, id, 'sin_adjuntos'); continue }
        const cab = (n: string) => completo.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? null
        const de = direcciones(cab('from'))[0] ?? null
        const ms = Number(completo.internalDate)
        const momento = Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : new Date().toISOString()
        // Las empresas cuya regla encaja con quien envía y con la fecha. Gmail busca por trozos: si ninguna, no es de aquí.
        const candidatas = empresas.filter((e) => {
          const rg = reglaDe(reglas.filter((x) => x.company_id === e), de)
          return rg != null && diaMadrid(momento) >= rg.desde
        })
        if (!candidatas.length && !forzadas[id]) continue
        const abierto = abrirMensaje(completo)
        const validos = abierto.adjuntos.filter((a) => { const m = porQueNoSeGuarda(a); if (m) r.saltados++; return !m })
        if (!validos.length) { await apuntar(buzon, id, 'sin_adjuntos'); r.proveedores = (r.proveedores ?? 0) + 1; continue }
        // ¿De qué empresa es? Una sola candidata, la que una persona eligió, o lo que dice el correo (NIF o nombre). Si no está claro, NO se guarda.
        const asunto = cab('subject') ?? ''
        const texto = [asunto, abierto.texto ?? '', (abierto.html ?? '').replace(/<[^>]+>/g, ' '), validos.map((a) => a.nombre).join(' ')].join(' \n ')
        const empresa = forzadas[id] ?? empresaPorContenido(reglas.filter((x, i, a) => candidatas.includes(x.company_id) && a.findIndex((y) => y.company_id === x.company_id) === i), texto)
        if (!empresa) { await apuntar(buzon, id, 'a_revisar', { p_asunto: asunto, p_de: de, p_candidatas: candidatas }); continue }
        const carpeta = carpetaDe(empresa)
        if (!carpeta) continue // sin carpeta de gastos activa no hay dónde dejarlo; se vuelve a mirar cuando la haya
        // El intento se apunta antes de bajar nada (como GDR1c): un correo que mata la pasada no la bloquea para siempre.
        await apuntar(buzon, id, 'error', { p_asunto: asunto, p_de: de })
        let guardados = 0, repetidos = 0, aMedias = false
        for (const a of validos) {
          if (!cabeEnLaPasada(bajados, a.tamano)) { aMedias = true; break }
          const { bytes } = await gmail<{ bytes: Uint8Array | null }>(fetchDeAdjunto(fetch), tg, `/messages/${id}/attachments/${encodeURIComponent(a.id)}`)
          if (!bytes || bytes.length > MAX_BYTES) { r.saltados++; continue }
          bajados += bytes.length
          const hash = await sha256(bytes)
          if (await yaHayContenido(fetch, token, carpeta, hash)) { repetidos++; r.repetidos++; continue }
          const dia = diaMadrid(momento)
          let nombre = `${dia} proveedor - ${nombreFichero(a.nombre)}`
          for (let n = 2; n < 30 && await hayNombre(fetch, token, carpeta, nombre); n++) nombre = conSufijo(`${dia} proveedor - ${nombreFichero(a.nombre)}`, n)
          await subirFichero(fetch, token, carpeta, nombre, bytes, a.tipo, hash)
          guardados++; r.copiados++
        }
        if (aMedias) continue // sin sitio en esta pasada: queda con su intento y se acaba en la siguiente (lo ya copiado no se repite por su contenido)
        await apuntar(buzon, id, 'hecho', { p_guardados: guardados, p_repetidos: repetidos })
        hechos++; r.proveedores = (r.proveedores ?? 0) + 1
      } catch (e) {
        if (e instanceof FalloEscritura && e.tipo !== 'otro') throw e
        r.fallos++
        console.error(`conta-drive-guardar · proveedor ${id} · ${(e as Error).message}`)
      }
    }
  }
}

async function pasar(db: SupabaseClient, cuenta: string, hastaMs: number) {
  const { data: tomada } = await db.rpc('_conta_drive_guardar_tomar', { p_cuenta: cuenta })
  if (tomada !== true) return { ok: true, texto: 'Ya se está pasando: espera un momento.' }
  const r: Resumen = { copiados: 0, repetidos: 0, saltados: 0, carpetasCreadas: 0, correos: 0, fallos: 0 }
  let fallo: string | null = null
  let demo = false
  try {
    // Una cuenta de demostración no escribe en ningún Drive.
    if (!(await cuentaPuedeSalir(db, cuenta))) { demo = true; throw new Error(EN_LA_DEMO) }
    const { data: con } = await db.from('conta_drive_conexion').select('estado, carpeta_madre_id').eq('account_id', cuenta).single()
    if (con?.estado !== 'conectada') throw new FalloEscritura('otro', 'Drive no está conectado.')
    if (!con.carpeta_madre_id) throw new FalloEscritura('otro', 'Falta indicar la carpeta CLIENTES de Drive.')
    const token = await tokenDrive(db, cuenta)
    const hijas: { cache?: { id: string; name: string }[] } = {}
    const rutas = new Map<string, string>()
    const cliente = async (party: string) => (await db.rpc('_conta_drive_cliente_de', { p_cuenta: cuenta, p_party: party })).data as Cliente | null

    // 1 · La cola (lo que dejan otras funciones con conta_drive_guardar, p. ej. WhatsApp).
    const { data: cola } = await db.from('conta_drive_guardado').select('id, party_id, origen, nombre, tipo, ruta_storage, creado_at')
      .eq('account_id', cuenta).eq('estado', 'pendiente').not('ruta_storage', 'is', null).order('creado_at').limit(20)
    for (const q of cola ?? []) {
      if (Date.now() > hastaMs - 20_000) break
      try {
        const c = await cliente(q.party_id)
        if (!c || !c.activa) { await db.rpc('_conta_drive_guardado_fallo', { p_id: q.id, p_motivo: 'Cliente sin carpeta activa.' }); continue }
        const { data: blob, error } = await db.storage.from(BUCKET).download(q.ruta_storage)
        if (error || !blob) throw new Error(`No se ha podido leer el fichero: ${error?.message ?? 'vacío'}`)
        const bytes = new Uint8Array(await blob.arrayBuffer())
        const motivo = porQueNoSeGuarda({ id: '', nombre: q.nombre, tipo: q.tipo ?? '', tamano: bytes.length, enLinea: null })
        if (motivo) { await db.from('conta_drive_guardado').update({ estado: 'saltado', motivo }).eq('id', q.id); r.saltados++; continue }
        const carpeta = await carpetaDe(db, token, cuenta, con.carpeta_madre_id, c, hijas, r)
        const res = await copiar(db, token, cuenta, carpeta, c, { nombre: q.nombre, tipo: q.tipo ?? 'application/octet-stream', bytes, momento: q.creado_at, canal: q.origen, mensaje: null, colaId: q.id }, rutas)
        if (res === 'guardado') r.copiados++; else r.repetidos++
      } catch (e) { r.fallos++; await db.rpc('_conta_drive_guardado_fallo', { p_id: q.id, p_motivo: (e as Error).message }) }
    }

    // 2 · Los adjuntos de los correos nuevos de clientes reconocidos (buzón compartido del CRM).
    const { data: pend } = await db.rpc('_conta_drive_correos_pendientes', { p_cuenta: cuenta, p_limite: CORREOS_POR_PASADA })
    const correos = (pend ?? []) as { mensaje_id: string; buzon_id: string; gmail_id: string; momento_at: string; party_id: string | null }[]
    const gmailPorBuzon = new Map<string, string>()
    let bajados = 0 // bytes bajados de Gmail en esta pasada (GDR1e: la memoria de la función es poca)
    let seguidos = 0 // fallos seguidos que NO son del permiso: 3 seguidos = lo más probable es Google o Gmail caídos, no un correo
    for (const m of correos) {
      if (Date.now() > hastaMs - 25_000) break
      let intentoAbierto: string | null = null
      try {
        const c = m.party_id ? await cliente(m.party_id) : null
        if (!c || !c.activa) { await db.rpc('_conta_drive_mensaje_hecho', { p_mensaje: m.mensaje_id, p_resultado: 'sin_cliente', p_guardados: 0 }); continue }
        // GDR1c · El intento se apunta ANTES de tocar el correo: si algo mata la pasada (límite de recursos de la función, 546),
        // el correo no vuelve a ser el primero de la cola para siempre. A los 3 intentos se aparta (la consulta ya lo hace).
        // Un fallo de infraestructura o quedarse sin tiempo lo devuelve (abajo), porque ahí el correo no tiene la culpa.
        const { error: eIntento } = await db.rpc('_conta_drive_mensaje_hecho', { p_mensaje: m.mensaje_id, p_resultado: 'error', p_guardados: 0 })
        if (eIntento) throw new FalloEscritura('otro', `No se ha podido apuntar el intento del correo: ${eIntento.message}`)
        intentoAbierto = m.mensaje_id
        let tg = gmailPorBuzon.get(m.buzon_id)
        if (!tg) {
          const { data: ren } = await db.rpc('conta_crm_canal_buzon_secreto', { p_buzon: m.buzon_id })
          if (typeof ren !== 'string' || !ren || !CRED) throw new Error('Falta el permiso de Gmail del buzón: reconéctalo en el CRM.')
          tg = await accesoGmail(fetch, CRED, ren); gmailPorBuzon.set(m.buzon_id, tg)
        }
        const completo = await gmail<MensajeGmail>(fetch, tg, `/messages/${m.gmail_id}?format=full`)
        const adj = abrirMensaje(completo).adjuntos
        const validos = adj.filter((a) => {
          const motivo = porQueNoSeGuarda(a)
          if (motivo) r.saltados++
          return !motivo
        })
        if (!validos.length) { await db.rpc('_conta_drive_mensaje_hecho', { p_mensaje: m.mensaje_id, p_resultado: 'sin_adjuntos', p_guardados: 0 }); r.correos++; continue }
        const carpeta = await carpetaDe(db, token, cuenta, con.carpeta_madre_id, c, hijas, r)
        // GDR1c · Lo que ya se copió de este correo en una pasada anterior no se vuelve a bajar de Gmail ni a apuntar.
        const { data: previos } = await db.from('conta_drive_guardado').select('nombre, estado').eq('mensaje_id', m.mensaje_id).in('estado', ['guardado', 'repetido'])
        const yaHechos = new Map<string, number>() // por nombre y NÚMERO de veces: dos adjuntos con el mismo nombre no son uno
        for (const x of previos ?? []) yaHechos.set(x.nombre as string, (yaHechos.get(x.nombre as string) ?? 0) + 1)
        let hechos = (previos ?? []).filter((x) => x.estado === 'guardado').length
        let aMedias = false
        for (const a of validos) {
          const n = yaHechos.get(a.nombre) ?? 0
          if (n > 0) { yaHechos.set(a.nombre, n - 1); continue }
          if (Date.now() > hastaMs - 15_000 || !cabeEnLaPasada(bajados, a.tamano)) { aMedias = true; break }
          const { bytes } = await gmail<{ bytes: Uint8Array | null }>(fetchDeAdjunto(fetch), tg, `/messages/${m.gmail_id}/attachments/${encodeURIComponent(a.id)}`)
          if (!bytes || bytes.length > MAX_BYTES) { r.saltados++; continue }
          bajados += bytes.length
          const res = await copiar(db, token, cuenta, carpeta, c, { nombre: a.nombre, tipo: a.tipo, bytes, momento: m.momento_at, canal: 'correo', mensaje: m.mensaje_id, colaId: null }, rutas)
          if (res === 'guardado') { r.copiados++; hechos++ } else r.repetidos++
        }
        if (aMedias) { await db.rpc('_conta_drive_mensaje_devolver_intento', { p_mensaje: m.mensaje_id }); break } // sin tiempo o sin sitio: el correo se queda sin marcar y sigue en la pasada siguiente (lo ya copiado no se repite)
        await db.rpc('_conta_drive_mensaje_hecho', { p_mensaje: m.mensaje_id, p_resultado: 'hecho', p_guardados: hechos })
        r.correos++
        seguidos = 0
      } catch (e) {
        // Un fallo de infraestructura (permiso, cuota, caída de Google, permiso de Gmail del buzón) para la pasada SIN gastar
        // intentos del correo: se reintenta entera en la siguiente. Una carpeta de cliente borrada en Drive se olvida para
        // buscarla o crearla de nuevo. Solo lo propio de ESE correo cuenta un intento (3 y se deja).
        // GDR1c · Un fallo de UN adjunto (Drive rechaza ese fichero, Gmail no lo da) es de ESE correo: gasta su intento y se sigue
        // con el siguiente, para que no bloquee la cola. Si fallan 3 seguidos se para la pasada y se devuelve el intento.
        const delPermiso = (e instanceof FalloEscritura && e.tipo === 'permiso') || /permiso de Gmail/.test((e as Error).message)
        const delCorreo = (e instanceof FalloEscritura && e.tipo === 'otro') || (e instanceof FalloCorreo && (e as FalloCorreo & { estado?: number }).estado !== 404)
        if (delCorreo && !delPermiso) {
          seguidos++
          if (seguidos < 3) { r.fallos++; console.error(`conta-drive-guardar · ${m.mensaje_id} · ${(e as Error).message}`); continue }
        }
        if ((delPermiso || delCorreo || (e instanceof FalloEscritura)) && intentoAbierto) await db.rpc('_conta_drive_mensaje_devolver_intento', { p_mensaje: intentoAbierto })
        if (e instanceof FalloEscritura && e.tipo === 'no_esta' && m.party_id) {
          await db.from('conta_drive_cliente').delete().eq('account_id', cuenta).eq('party_id', m.party_id)
          r.fallos++
          continue
        }
        if (e instanceof FalloEscritura) throw e
        if (e instanceof FalloCorreo) {
          if ((e as FalloCorreo & { estado?: number }).estado === 404) { await db.rpc('_conta_drive_mensaje_hecho', { p_mensaje: m.mensaje_id, p_resultado: 'sin_adjuntos', p_guardados: 0 }); continue }
          throw e
        }
        if (/permiso de Gmail/.test((e as Error).message)) throw e
        r.fallos++
        console.error(`conta-drive-guardar · ${m.mensaje_id} · ${(e as Error).message}`) // el intento ya está apuntado (arriba)
      }
    }
    // 3 · Facturas de proveedores apuntadas por el despacho (GDP1).
    await proveedores(db, token, cuenta, hastaMs, r)
  } catch (e) {
    fallo = demo ? null : (e as Error).message
    if (e instanceof FalloEscritura && e.tipo === 'permiso') await db.rpc('_conta_drive_quitar', { p_cuenta: cuenta, p_estado: 'reconectar', p_motivo: fallo })
    if (!demo) console.error(`conta-drive-guardar · ${cuenta} · ${fallo}`)
  }
  const texto = demo ? EN_LA_DEMO : fallo ? `No se ha podido guardar: ${fallo}`
    : `${r.correos} ${r.correos === 1 ? 'correo mirado' : 'correos mirados'}: ${r.copiados} ${r.copiados === 1 ? 'fichero copiado' : 'ficheros copiados'}, ${r.repetidos} repetidos, ${r.saltados} sin copiar (firmas, nóminas…)${r.carpetasCreadas ? `, ${r.carpetasCreadas} ${r.carpetasCreadas === 1 ? 'carpeta de cliente creada' : 'carpetas de cliente creadas'}` : ''}${r.proveedores ? `, ${r.proveedores} ${r.proveedores === 1 ? 'correo de proveedor' : 'correos de proveedores'}` : ''}${r.fallos ? `, ${r.fallos} con fallo (se reintenta)` : ''}.`
  await db.rpc('_conta_drive_guardar_acabar', { p_cuenta: cuenta, p_texto: texto, p_fallo: fallo })
  return { ok: !fallo, texto, resumen: r }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  const url = new URL(req.url)
  if (req.method === 'GET') return await vuelta(db, url)
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  let b: Record<string, unknown> = {}
  try { b = (await req.json()) as Record<string, unknown> } catch { /* vacío */ }

  if (b.accion === 'reloj') {
    if (!CRON || req.headers.get('x-cron-secret') !== CRON) return mal('No.', 401)
    const empezo = Date.now()
    const { data, error } = await db.from('conta_drive_conexion').select('account_id').eq('activa', true).eq('estado', 'conectada').order('ultima_pasada_at', { ascending: true, nullsFirst: true })
    if (error) return mal(error.message, 500)
    const hechas = []
    for (const c of data ?? []) {
      if (Date.now() - empezo > TOPE_MS - 20_000) break
      try { hechas.push(await pasar(db, c.account_id, empezo + TOPE_MS)) } catch (e) { hechas.push({ ok: false, texto: (e as Error).message }) }
    }
    return json({ ok: true, cuentas: hechas.length, hechas })
  }
  return await conPersona(req, db, b)
})
