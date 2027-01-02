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
//   · CTL1 (02/01/2027): en la misma pasada, el CONTROL cuadra cada correo con ficheros de Gmail con lo que se ha copiado
//     (conta_drive_correo): lo que no llega a su sitio queda apuntado con su porqué. Las reglas, en _shared/drive/control.ts.
//   · WAF1 (02/01/2027): y los ficheros que mandan por WhatsApp (conta_drive_whatsapp; de Bitrix24 solo se lee). Las reglas, en _shared/drive/whatsapp.ts.
//   · REC3 (02/01/2027): y la carpeta de cada cliente activo, sin esperar a su primer documento, si el despacho lo tiene encendido.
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
import { cabeEnLaPasada, descodificarData, fetchDeAdjunto } from '../_shared/drive/adjunto.ts'
import { adjuntosDe, consultaControl, estadoDe, nombreEnDrive, soloMirar, traeEnlace, traer, type AdjuntoCompleto, type Apunte, type Puertas } from '../_shared/drive/control.ts'
import { adjuntosDelChat, bajarDeBitrix, type ArchivoDeChat } from '../_shared/drive/whatsapp.ts'
import { puedeLeer, type Entorno } from '../conta-bitrix-leer/salida.ts'
import { porQueEsSuya } from '../_shared/drive/rastreo.ts'
import { carpetaDelEnlace } from '../_shared/drive/lector.ts'
import {
  acceso as accesoDrive, asegurarRuta, cambiarCodigo, crearCarpeta, FalloEscritura, nombreDe, paginaDeGoogle, quienEs, subcarpetas, subirFichero,
  hayNombre, yaHayContenido, type Credenciales,
} from '../_shared/drive/escritor.ts'
import { buscarCarpetaDelCliente, conSufijo, destino, diaMadrid, nombreCarpetaNueva, nombreFichero, porQueNoSeGuarda } from '../_shared/drive/guardar.ts'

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

/** CTL1 · Puede que el cliente ya tenga carpeta con otro nombre: ni se adivina ni se crea una repetida, lo dice una persona en la lista. */
class CarpetaDudosa extends Error {
  constructor(public carpetas: { id: string; nombre: string }[]) { super(`Puede que ya tenga carpeta: ${carpetas.map((x) => x.nombre).join(', ')}.`) }
}

/** La carpeta del cliente: la apuntada; si no, una de CLIENTES por NIF o nombre; solo si no hay ninguna ni una que se le parezca, se crea. */
async function carpetaDe(db: SupabaseClient, token: string, cuenta: string, madre: string, c: Cliente, hijas: { cache?: { id: string; name: string }[] }, r: Resumen, crear = false): Promise<string> {
  if (c.folder_id) return c.folder_id
  hijas.cache ??= await subcarpetas(fetch, token, madre)
  // Las carpetas ya apuntadas a otro cliente de esta cuenta no se reparten otra vez (aunque el nombre case).
  const { data: apuntadas } = await db.from('conta_drive_cliente').select('folder_id').eq('account_id', cuenta)
  const ocupadas = new Set<string>((apuntadas ?? []).map((x: { folder_id: string }) => x.folder_id))
  const h = buscarCarpetaDelCliente(hijas.cache, c.nombre, c.nif, ocupadas)
  if (!h && !crear) {
    const { data: comercial } = await db.rpc('_conta_drive_cliente_comercial', { p_cuenta: cuenta, p_party: c.party_id })
    const suyo = { company_id: '', nombres: [c.nombre], comercial: typeof comercial === 'string' ? comercial : null, nif: c.nif, codigo: null }
    const parecidas = hijas.cache.filter((x) => !ocupadas.has(x.id) && porQueEsSuya(x.name, suyo))
    if (parecidas.length) throw new CarpetaDudosa(parecidas.slice(0, 6).map((x) => ({ id: x.id, nombre: x.name })))
  }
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
  const d = destino(f.momento, f.canal, nombreEnDrive(f.nombre))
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

/** Bytes bajados de Gmail en esta pasada, entre todos sus pasos (GDR1e: la memoria de la función es poca). */
interface Bajado { bytes: number }

/** Lo que `traer` necesita del mundo: bajar de Gmail, mirar si cabe y si queda tiempo. */
function puertas(tg: string, gmailId: string, bajado: Bajado, hastaMs: number, r: Resumen, copiarUno: Puertas['copiar']): Puertas {
  return {
    bajar: async (a: AdjuntoCompleto) => {
      const bytes = a.datos ? descodificarData(new TextEncoder().encode(JSON.stringify({ data: a.datos })))
        : (await gmail<{ bytes: Uint8Array | null }>(fetchDeAdjunto(fetch), tg, `/messages/${gmailId}/attachments/${encodeURIComponent(a.id)}`)).bytes
      bajado.bytes += bytes?.length ?? 0
      return bytes
    },
    copiar: async (f) => { const x = await copiarUno(f); if (x === 'guardado') r.copiados++; else r.repetidos++; return x },
    cabe: (n) => cabeEnLaPasada(bajado.bytes, n),
    hayTiempo: () => Date.now() <= hastaMs - 15_000,
  }
}

const cabeceraDe = (m: MensajeGmail, n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? null
const momentoDe = (m: MensajeGmail) => { const ms = Number(m.internalDate); return new Date(Number.isFinite(ms) && ms > 0 ? ms : Date.now()).toISOString() }

/** La fila del correo en el control. Sin `adjuntos` en `extra`, se quedan los que había. */
async function apuntarCorreo(db: SupabaseClient, cuenta: string, buzon: string, m: MensajeGmail, extra: Record<string, unknown>): Promise<void> {
  const { error } = await db.rpc('_conta_drive_control_apuntar', { p: {
    cuenta, buzon_id: buzon, gmail_id: m.id, momento_at: momentoDe(m), de: direcciones(cabeceraDe(m, 'from'))[0] ?? null, asunto: cabeceraDe(m, 'subject'), ...extra,
  } })
  if (error) throw new Error(`No se ha podido apuntar el correo en el control: ${error.message}`)
}
const saltados = (apuntes: Apunte[]) => apuntes.filter((x) => x.e === 'logo' || x.e === 'otro' || x.e === 'falta').length

const CORREOS_PROVEEDOR_POR_PASADA = 8
const CARPETAS_POR_PASADA = 8

/**
 * REC3 · La carpeta de cada cliente activo, sin esperar a su primer documento. A quién le toca lo dice la base, y solo con el interruptor del despacho
 * encendido. Si puede que ya la tenga, no se crea otra: se apunta para que lo diga una persona y no se vuelve a mirar hasta el día siguiente.
 */
async function carpetasDeActivos(db: SupabaseClient, token: string, cuenta: string, madre: string, hastaMs: number, r: Resumen, como: Pick<ComoCopiar, 'hijas' | 'cliente'>): Promise<void> {
  const { data, error } = await db.rpc('_conta_drive_activos_sin_carpeta', { p_cuenta: cuenta, p_limite: CARPETAS_POR_PASADA })
  if (error) throw new Error(`No se ha podido mirar a qué clientes activos les falta carpeta: ${error.message}`)
  for (const party of (data ?? []) as string[]) {
    if (Date.now() > hastaMs - 40_000) return
    let texto: string | null = null
    try {
      const c = await como.cliente(party)
      if (!c) continue
      await carpetaDe(db, token, cuenta, madre, c, como.hijas, r)
    } catch (e) {
      // Google caído, sin cuota o sin permiso no es culpa de este cliente: se deja para la pasada siguiente.
      if (e instanceof FalloEscritura) throw e
      texto = (e as Error).message
    }
    const { error: eApunte } = await db.rpc('_conta_drive_activo_mirado', { p_cuenta: cuenta, p_party: party, p_texto: texto })
    if (eApunte) throw new Error(`No se ha podido apuntar la carpeta de un cliente activo: ${eApunte.message}`)
  }
}

/**
 * GDP1 · Pasada 3: las facturas de proveedores. Por cada buzón compartido conectado, busca en Gmail los correos con adjunto de los
 * remitentes que el despacho apuntó (conta_drive_remitente) y copia los PDF, fotos y XML a la carpeta de gastos de la empresa de la regla,
 * sin pasar por el CRM (no crea conversaciones ni prospectos; los automáticos, como GoCardless, valen). La carpeta la lee conta-drive-gastos,
 * que es quien comprueba que la factura no esté ya en Sumied ni en Cegid. Aquí, además: el mismo contenido no se sube dos veces a la carpeta.
 */
async function proveedores(db: SupabaseClient, token: string, cuenta: string, hastaMs: number, r: Resumen, bajado: Bajado): Promise<void> {
  const { data: rs } = await db.rpc('_conta_drive_remitentes_activos', { p_cuenta: cuenta })
  const reglas = (rs ?? []) as { id: string; company_id: string; patron: string; desde: string; nif: string | null; nombres: (string | null)[]; folder_id: string | null }[]
  if (!reglas.length) return
  const { data: bz } = await db.rpc('_conta_drive_proveedor_buzones', { p_cuenta: cuenta })
  const empresas = [...new Set(reglas.map((x) => x.company_id))]
  const carpetaDe = (e: string) => reglas.find((x) => x.company_id === e && x.folder_id)?.folder_id ?? null
  const desdeMin = reglas.map((x) => x.desde).sort()[0]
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
        const adjuntos = adjuntosDe(completo)
        const vistos = soloMirar(adjuntos, 'a_revisar', true)
        if (!vistos.some((x) => x.m === 'a_revisar')) {
          await apuntarCorreo(db, cuenta, buzon, completo, { adjuntos: vistos, ...cerrarCon(completo, vistos) })
          r.saltados += vistos.length
          await apuntar(buzon, id, 'sin_adjuntos'); r.proveedores = (r.proveedores ?? 0) + 1; continue
        }
        // ¿De qué empresa es? Una sola candidata, la que una persona eligió, o lo que dice el correo (NIF o nombre). Si no está claro, NO se guarda.
        const asunto = cab('subject') ?? ''
        const texto = [asunto, abierto.texto ?? '', (abierto.html ?? '').replace(/<[^>]+>/g, ' '), adjuntos.map((a) => a.nombre).join(' ')].join(' \n ')
        const empresa = forzadas[id] ?? empresaPorContenido(reglas.filter((x, i, a) => candidatas.includes(x.company_id) && a.findIndex((y) => y.company_id === x.company_id) === i), texto)
        if (!empresa) {
          await apuntarCorreo(db, cuenta, buzon, completo, { estado: 'falta', motivo: 'a_revisar', adjuntos: vistos })
          await apuntar(buzon, id, 'a_revisar', { p_asunto: asunto, p_de: de, p_candidatas: candidatas }); continue
        }
        const carpeta = carpetaDe(empresa)
        if (!carpeta) continue // sin carpeta de gastos activa no hay dónde dejarlo; se vuelve a mirar cuando la haya
        // El intento se apunta antes de bajar nada (como GDR1c): un correo que mata la pasada no la bloquea para siempre.
        await apuntar(buzon, id, 'error', { p_asunto: asunto, p_de: de })
        const antes = { c: r.copiados, d: r.repetidos }
        const dia = diaMadrid(momento)
        const { data: fila } = await db.from('conta_drive_correo').select('adjuntos').eq('buzon_id', buzon).eq('gmail_id', id).maybeSingle()
        const t = await traer(adjuntos, (fila?.adjuntos ?? []) as Apunte[], puertas(tg, id, bajado, hastaMs, r, async (f) => {
          const hash = await sha256(f.bytes)
          if (await yaHayContenido(fetch, token, carpeta, hash)) return 'repetido'
          const entero = `${dia} proveedor - ${nombreFichero(nombreEnDrive(f.nombre))}`
          let nombre = entero
          for (let n = 2; n < 30 && await hayNombre(fetch, token, carpeta, nombre); n++) nombre = conSufijo(entero, n)
          await subirFichero(fetch, token, carpeta, nombre, f.bytes, f.tipo, hash)
          return 'guardado'
        }), true)
        // Sin sitio o sin tiempo: queda con su intento y se acaba en la siguiente (lo ya copiado no se repite).
        await apuntarCorreo(db, cuenta, buzon, completo, { adjuntos: t.apuntes, ...(t.aMedias ? { estado: 'mirando' } : cerrarCon(completo, t.apuntes)) })
        if (t.aMedias) continue
        r.saltados += saltados(t.apuntes)
        await apuntar(buzon, id, 'hecho', { p_guardados: r.copiados - antes.c, p_repetidos: r.repetidos - antes.d })
        hechos++; r.proveedores = (r.proveedores ?? 0) + 1
      } catch (e) {
        if (e instanceof FalloEscritura && e.tipo !== 'otro') throw e
        r.fallos++
        console.error(`conta-drive-guardar · proveedor ${id} · ${(e as Error).message}`)
      }
    }
  }
}

/** Lo que se sabe ya de un correo: su fila del control o, si aún no tiene, lo apuntado al copiarlo. */
async function yaCopiado(db: SupabaseClient, buzon: string, gmailId: string, mensaje: string | null): Promise<Apunte[]> {
  const { data: fila } = await db.from('conta_drive_correo').select('adjuntos').eq('buzon_id', buzon).eq('gmail_id', gmailId).maybeSingle()
  if (Array.isArray(fila?.adjuntos) && fila.adjuntos.length) return fila.adjuntos as Apunte[]
  if (!mensaje) return []
  const { data } = await db.from('conta_drive_guardado').select('nombre, estado').eq('mensaje_id', mensaje).in('estado', ['guardado', 'repetido'])
  return (data ?? []).map((x) => ({ n: x.nombre as string, e: x.estado === 'guardado' ? 'copiado' : 'repetido' }))
}

/** Cómo queda un correo ya mirado. Si no trae ni un documento pero sí un enlace a ellos, también falta. */
function cerrarCon(m: MensajeGmail, apuntes: Apunte[], motivo = 'adjuntos'): { estado: string; motivo: string | null } {
  const estado = estadoDe(apuntes)
  if (estado === 'completo' && !apuntes.some((x) => x.e === 'copiado' || x.e === 'repetido') && traeEnlace(m)) return { estado: 'falta', motivo: motivo === 'adjuntos' ? 'enlace' : motivo }
  return { estado, motivo: estado === 'completo' ? null : motivo }
}

const CONTROL_POR_PASADA = 60
const DIA = 86_400_000
interface ComoCopiar { hijas: { cache?: { id: string; name: string }[] }; rutas: Map<string, string>; cliente: (party: string) => Promise<Cliente | null> }

/**
 * CTL1 · Cada correo con ficheros que ha entrado en un buzón compartido tiene su fila: copiado, o por qué no. La lista sale de Gmail y no
 * del CRM, porque lo que el CRM no apunta (automáticos, un remitente nuevo) también puede traer facturas. Lo reciente, en cada pasada; todo desde
 * control_desde, una vez al día. Si se sabe de quién es, aquí mismo se copia.
 */
async function controlar(db: SupabaseClient, token: string, cuenta: string, madre: string, hastaMs: number, r: Resumen, bajado: Bajado, como: ComoCopiar): Promise<void> {
  const quedaTiempo = () => Date.now() < hastaMs - 25_000
  if (!quedaTiempo()) return
  const pedir = async <T>(f: string, p: Record<string, unknown>): Promise<T> => {
    const { data, error } = await db.rpc(f, p)
    if (error) throw new Error(`El control no ha podido seguir (${f}): ${error.message}`)
    return data as T
  }
  const { data: con } = await db.from('conta_drive_conexion').select('guardar_desde, control_desde, control_entero_at').eq('account_id', cuenta).single()
  const desde = new Date((con?.control_desde ?? con?.guardar_desde) as string)
  const { data: bz } = await db.from('conta_crm_canal_buzon').select('id').eq('account_id', cuenta).eq('compartido', true).eq('estado', 'conectada')
  const buzones = (bz ?? []).map((x) => x.id as string)
  const permisos = new Map<string, string>()
  for (const buzon of buzones) {
    const ren = await pedir<string | null>('conta_crm_canal_buzon_secreto', { p_buzon: buzon })
    if (!ren || !CRED) throw new Error('Falta el permiso de Gmail de un buzón compartido: reconéctalo en el CRM.')
    permisos.set(buzon, await accesoGmail(fetch, CRED, ren))
  }

  interface Uno { buzon_id: string; gmail_id: string; mensaje_id: string | null; party_id?: string | null; proveedor: string | null; adjuntos?: Apunte[]; crear_carpeta?: boolean }
  let mirados = 0
  let seguidos = 0 // tres fallos seguidos: lo más probable es Google caído, no un correo
  let empezado = false // el intento de este correo ya está apuntado
  let suCliente: string | null = null
  /** false = no ha dado tiempo: lo que queda, en la pasada siguiente. */
  const mirar = async (u: Uno): Promise<boolean> => {
    if (!quedaTiempo() || mirados >= CONTROL_POR_PASADA) return false
    mirados++; empezado = false; suCliente = null
    const tg = permisos.get(u.buzon_id)
    if (!tg) return true
    let m: MensajeGmail
    try { m = await gmail<MensajeGmail>(fetch, tg, `/messages/${u.gmail_id}?format=full`) } catch (e) {
      // Borrado de Gmail: ya no hay nada que copiar, y se dice.
      if (e instanceof FalloCorreo && (e as FalloCorreo & { estado?: number }).estado === 404) {
        await pedir('_conta_drive_control_apuntar', { p: { cuenta, buzon_id: u.buzon_id, gmail_id: u.gmail_id, mensaje_id: u.mensaje_id, estado: 'falta', motivo: 'borrado' } }); return true
      }
      throw e
    }
    const apuntarlo = (extra: Record<string, unknown>) => apuntarCorreo(db, cuenta, u.buzon_id, m, { mensaje_id: u.mensaje_id, ...extra })
    const etiquetas = m.labelIds ?? []
    const adjuntos = adjuntosDe(m)
    if (etiquetas.some((l) => l === 'SENT' || l === 'DRAFT')) { await apuntarlo({ estado: 'completo', motivo: 'propio', adjuntos: [] }); return true }
    if (u.proveedor === 'hecho' || u.proveedor === 'sin_adjuntos' || u.proveedor === 'a_revisar') {
      const a = soloMirar(adjuntos, u.proveedor === 'a_revisar' ? 'a_revisar' : null, true)
      await apuntarlo({ adjuntos: a, ...cerrarCon(m, a, u.proveedor === 'a_revisar' ? 'a_revisar' : 'adjuntos') }); return true
    }
    const k = await pedir<{ party: string | null; motivo: string | null; candidatos: { company_id: string; nif: string | null; nombres: string[] }[] }>('_conta_drive_control_cliente',
      { p_cuenta: cuenta, p_de: direcciones(cabeceraDe(m, 'from'))[0] ?? null, p_buzon: u.buzon_id, p_gmail: u.gmail_id })
    let party = u.party_id ?? k.party
    if (!party && k.candidatos.length > 1) {
      // Varios clientes con el mismo correo: solo si el propio correo dice el NIF o el nombre de uno. Si no, elige una persona.
      const a = abrirMensaje(m)
      party = empresaPorContenido(k.candidatos, [cabeceraDe(m, 'subject') ?? '', a.texto ?? (a.html ?? '').replace(/<[^>]+>/g, ' '), adjuntos.map((x) => x.nombre).join(' ')].join(' \n '))
    }
    if (k.motivo === 'ignorado' && !party) { await apuntarlo({ estado: 'cerrado', motivo: 'ignorado', adjuntos: soloMirar(adjuntos, 'ignorado') }); return true }
    if (etiquetas.includes('SPAM') || etiquetas.includes('TRASH')) {
      const a = soloMirar(adjuntos, 'spam')
      await apuntarlo(party || k.candidatos.length ? { party_id: party, adjuntos: a, ...cerrarCon(m, a, 'spam') } : { estado: 'cerrado', motivo: 'spam', adjuntos: a }); return true
    }
    const c = party ? await como.cliente(party) : null
    if (!c || !c.activa) {
      const motivo = c ? 'cliente_apagado' : k.motivo ?? 'sin_cliente'
      const a = soloMirar(adjuntos, motivo)
      await apuntarlo({ party_id: party, adjuntos: a, ...cerrarCon(m, a, motivo) }); return true
    }
    // El intento, antes de bajar nada (como GDR1c): un correo que mata la pasada no la bloquea para siempre.
    suCliente = party
    await apuntarlo({ party_id: party, estado: 'mirando' })
    empezado = true
    const previos = u.adjuntos?.length ? u.adjuntos : await yaCopiado(db, u.buzon_id, u.gmail_id, u.mensaje_id)
    let carpeta = ''
    if (soloMirar(adjuntos, 'x').some((x) => x.m === 'x')) {
      try { carpeta = await carpetaDe(db, token, cuenta, madre, c, como.hijas, r, u.crear_carpeta === true) } catch (e) {
        if (!(e instanceof CarpetaDudosa)) throw e
        const a = soloMirar(adjuntos, 'carpeta_dudosa')
        await apuntarlo({ party_id: party, adjuntos: a, carpetas: e.carpetas, ...cerrarCon(m, a, 'carpeta_dudosa') }); return true
      }
    }
    const t = await traer(adjuntos, previos, puertas(tg, u.gmail_id, bajado, hastaMs, r, async (f) =>
      await copiar(db, token, cuenta, carpeta, c, { ...f, momento: momentoDe(m), canal: 'correo', mensaje: u.mensaje_id, colaId: null }, como.rutas)))
    await apuntarlo({ party_id: party, adjuntos: t.apuntes, ...(t.aMedias ? { estado: 'mirando' } : cerrarCon(m, t.apuntes)) })
    return !t.aMedias
  }
  /** Un fallo de UN correo se apunta y se sigue; si falla el permiso o Google entero, se para la pasada. */
  const conCuidado = async (u: Uno): Promise<boolean> => {
    try { const sigue = await mirar(u); seguidos = 0; return sigue } catch (e) {
      if (((e instanceof FalloEscritura || e instanceof FalloCorreo) && e.tipo === 'permiso') || /^El control no ha podido/.test((e as Error).message)) throw e
      // Una carpeta de cliente borrada en Drive se olvida, para buscarla o crearla de nuevo.
      if (e instanceof FalloEscritura && e.tipo === 'no_esta' && suCliente) await db.from('conta_drive_cliente').delete().eq('account_id', cuenta).eq('party_id', suCliente)
      r.fallos++
      console.error(`conta-drive-guardar · control ${u.gmail_id} · ${(e as Error).message}`)
      if (!empezado) await pedir('_conta_drive_control_apuntar', { p: { cuenta, buzon_id: u.buzon_id, gmail_id: u.gmail_id, mensaje_id: u.mensaje_id, estado: 'mirando' } })
      if (++seguidos >= 3) throw e
      return true
    }
  }

  for (const u of await pedir<Uno[]>('_conta_drive_control_reintentar', { p_cuenta: cuenta, p_limite: 15 })) if (!(await conCuidado(u))) return

  const entero = !con?.control_entero_at || Date.now() - Date.parse(con.control_entero_at as string) > 20 * 3_600_000
  const hasta = new Date(Date.now() - 3_600_000) // la pasada de siempre y el CRM van primero
  for (const buzon of buzones) for (const spam of [false, true]) {
    for (const principio of entero ? [new Date(Math.max(desde.getTime(), Date.now() - 3 * DIA)), desde] : [new Date(Math.max(desde.getTime(), Date.now() - 3 * DIA))]) {
      if (principio >= hasta) continue
      let pagina: string | undefined
      do {
        if (!quedaTiempo()) return
        const q = new URLSearchParams({ q: consultaControl(principio, hasta, spam), maxResults: '500', ...(pagina ? { pageToken: pagina } : {}) })
        const lista = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>(fetch, permisos.get(buzon)!, `/messages?${q}`)
        const ids = (lista.messages ?? []).map((x) => x.id)
        const nuevos = ids.length ? await pedir<Omit<Uno, 'buzon_id'>[]>('_conta_drive_control_nuevos', { p_cuenta: cuenta, p_buzon: buzon, p_ids: ids }) : []
        for (const n of nuevos) if (!(await conCuidado({ ...n, buzon_id: buzon }))) return
        pagina = lista.nextPageToken
      } while (pagina)
    }
  }
  const delCrm = await pedir<{ buzon_id: string; gmail_id: string }[]>('_conta_drive_control_del_crm', { p_cuenta: cuenta, p_limite: 100 })
  for (const x of delCrm) {
    const [n] = await pedir<Omit<Uno, 'buzon_id'>[]>('_conta_drive_control_nuevos', { p_cuenta: cuenta, p_buzon: x.buzon_id, p_ids: [x.gmail_id] })
    if (n && !(await conCuidado({ ...n, buzon_id: x.buzon_id }))) return
  }
  // Solo aquí, con todo mirado, se dice que está cuadrado.
  if (delCrm.length < 100) await pedir('_conta_drive_control_mirado', { p_cuenta: cuenta, p_entero: entero })
}

const WHATSAPP_POR_PASADA = 20
const esperar = (ms: number) => new Promise<void>((x) => setTimeout(x, ms))
/** Un fallo de red de Deno lleva la dirección entera, que es la llave de Bitrix24: aquí se queda en una frase. */
const sinDireccion = async (u: string, init?: RequestInit): Promise<Response> => {
  try { return await fetch(u, { ...init, signal: AbortSignal.timeout(60_000) }) } catch { throw new Error('Bitrix24 no contesta.') }
}

/**
 * WAF1 · Los ficheros que los clientes mandan por WhatsApp (conta_drive_whatsapp, que llena la copia de Bitrix24): a la carpeta del cliente, o por qué no.
 * Se bajan con la clave de las tareas, que es la que puede leer ficheros; si no la hay, con la de la conexión.
 */
async function whatsapp(db: SupabaseClient, token: string, cuenta: string, madre: string, hastaMs: number, r: Resumen, bajado: Bajado, como: ComoCopiar): Promise<void> {
  interface Uno { ref: string; momento_at: string; archivos: ArchivoDeChat[]; party_id: string | null; adjuntos: Apunte[]; crear_carpeta: boolean; quien: { party: string | null; motivo: string | null } }
  const pedir = async <T>(f: string, p: Record<string, unknown>): Promise<T> => {
    const { data, error } = await db.rpc(f, p)
    if (error) throw new Error(`No se han podido mirar los ficheros de WhatsApp (${f}): ${error.message}`)
    return data as T
  }
  if (Date.now() > hastaMs - 25_000) return
  const toca = await pedir<Uno[]>('_conta_drive_whatsapp_toca', { p_cuenta: cuenta, p_limite: WHATSAPP_POR_PASADA })
  if (!toca.length) return
  let clave: string | null = null
  const laClave = async (): Promise<string> => {
    if (clave) return clave
    const sec = await pedir<{ entorno: Entorno; url: string }[] | null>('conta_crm_secreto', { p_account: cuenta, p_crm: 'bitrix24' })
    const con = sec?.[0]
    if (!con?.url) throw new Error('No se han podido mirar los ficheros de WhatsApp: esta cuenta no tiene Bitrix24 conectado.')
    const puede = await puedeLeer(db as never, cuenta, con.entorno)
    if (!puede.lee) throw new Error(`No se han podido mirar los ficheros de WhatsApp: ${puede.porque}`)
    const tareas = await pedir<string | null>('conta_crm_tareas_clave_secreto', { p_account: cuenta })
    const mismo = tareas && /^https:\/\//.test(tareas.trim()) && new URL(tareas.trim()).host === new URL(con.url.trim()).host
    return (clave = (mismo ? tareas! : con.url).trim())
  }
  let seguidos = 0
  for (const u of toca) {
    if (Date.now() > hastaMs - 25_000) return
    const apuntar = (extra: Record<string, unknown>) => pedir('_conta_drive_whatsapp_apuntar', { p: { cuenta, ref: u.ref, ...extra } })
    const cerrar = (a: Apunte[], motivo = 'adjuntos') => { const estado = estadoDe(a); return { adjuntos: a, estado, motivo: estado === 'completo' ? null : motivo } }
    const adjuntos = adjuntosDelChat(u.archivos)
    const party = u.party_id ?? u.quien.party
    let empezado = false
    try {
      if (!party && u.quien.motivo === 'ignorado') { await apuntar({ estado: 'cerrado', motivo: 'ignorado', adjuntos: soloMirar(adjuntos, 'ignorado') }); continue }
      const c = party ? await como.cliente(party) : null
      if (!c || !c.activa) { const m = c ? 'cliente_apagado' : u.quien.motivo ?? 'sin_cliente'; await apuntar({ party_id: party, ...cerrar(soloMirar(adjuntos, m), m) }); continue }
      await apuntar({ party_id: party, estado: 'mirando' }) // el intento, antes de bajar nada (GDR1c)
      empezado = true
      let carpeta = ''
      if (soloMirar(adjuntos, 'x').some((x) => x.m === 'x')) {
        try { carpeta = await carpetaDe(db, token, cuenta, madre, c, como.hijas, r, u.crear_carpeta) } catch (e) {
          if (!(e instanceof CarpetaDudosa)) throw e
          await apuntar({ party_id: party, carpetas: e.carpetas, ...cerrar(soloMirar(adjuntos, 'carpeta_dudosa'), 'carpeta_dudosa') }); continue
        }
      }
      const t = await traer(adjuntos, u.adjuntos, {
        bajar: async (a) => { const b = await bajarDeBitrix(sinDireccion, await laClave(), esperar, a.id); bajado.bytes += b?.length ?? 0; return b },
        copiar: async (f) => {
          const x = await copiar(db, token, cuenta, carpeta, c, { ...f, momento: u.momento_at, canal: 'whatsapp', mensaje: null, colaId: null }, como.rutas)
          if (x === 'guardado') r.copiados++; else r.repetidos++
          return x
        },
        cabe: (n) => cabeEnLaPasada(bajado.bytes, n), hayTiempo: () => Date.now() <= hastaMs - 15_000,
      })
      await apuntar({ party_id: party, ...(t.aMedias ? { adjuntos: t.apuntes, estado: 'mirando' } : cerrar(t.apuntes)) })
      if (t.aMedias) return
      seguidos = 0
    } catch (e) {
      if (e instanceof FalloEscritura && e.tipo === 'permiso') throw e
      if (e instanceof FalloEscritura && e.tipo === 'no_esta' && party) await db.from('conta_drive_cliente').delete().eq('account_id', cuenta).eq('party_id', party)
      r.fallos++
      console.error(`conta-drive-guardar · ${u.ref} · ${(e as Error).message}`)
      if (!empezado || ++seguidos >= 3) throw e
    }
  }
}

async function pasar(db: SupabaseClient, cuenta: string, hastaMs: number) {
  const { data: tomada } = await db.rpc('_conta_drive_guardar_tomar', { p_cuenta: cuenta })
  if (tomada !== true) return { ok: true, texto: 'Ya se está pasando: espera un momento.' }
  const r: Resumen = { copiados: 0, repetidos: 0, saltados: 0, carpetasCreadas: 0, correos: 0, fallos: 0 }
  let fallo: string | null = null
  let demo = false
  let falloWhatsapp: string | null = null
  let falloCarpetas: string | null = null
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
    const bajado: Bajado = { bytes: 0 }
    let seguidos = 0 // fallos seguidos que NO son del permiso: 3 seguidos = lo más probable es Google o Gmail caídos, no un correo
    for (const m of correos) {
      if (Date.now() > hastaMs - 25_000) break
      let intentoAbierto: string | null = null
      let completo: MensajeGmail | null = null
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
        completo = await gmail<MensajeGmail>(fetch, tg, `/messages/${m.gmail_id}?format=full`)
        const adjuntos = adjuntosDe(completo)
        // GDR1c · Lo que ya se copió de este correo en una pasada anterior no se vuelve a bajar de Gmail ni a apuntar.
        const t = await traer(adjuntos, await yaCopiado(db, m.buzon_id, m.gmail_id, m.mensaje_id), puertas(tg, m.gmail_id, bajado, hastaMs, r, async (f) =>
          await copiar(db, token, cuenta, await carpetaDe(db, token, cuenta, con.carpeta_madre_id, c, hijas, r), c, { ...f, momento: m.momento_at, canal: 'correo', mensaje: m.mensaje_id, colaId: null }, rutas)))
        await apuntarCorreo(db, cuenta, m.buzon_id, completo, { mensaje_id: m.mensaje_id, party_id: c.party_id, adjuntos: t.apuntes, ...(t.aMedias ? { estado: 'mirando' } : cerrarCon(completo, t.apuntes)) })
        if (t.aMedias) { await db.rpc('_conta_drive_mensaje_devolver_intento', { p_mensaje: m.mensaje_id }); break } // sin tiempo o sin sitio: sigue en la pasada siguiente
        r.saltados += saltados(t.apuntes)
        const copiados = t.apuntes.filter((x) => x.e === 'copiado').length
        await db.rpc('_conta_drive_mensaje_hecho', { p_mensaje: m.mensaje_id, p_resultado: t.apuntes.some((x) => x.e !== 'logo' && x.e !== 'otro') ? 'hecho' : 'sin_adjuntos', p_guardados: copiados })
        r.correos++
        seguidos = 0
      } catch (e) {
        if (e instanceof CarpetaDudosa && completo) {
          const a = soloMirar(adjuntosDe(completo), 'carpeta_dudosa')
          await apuntarCorreo(db, cuenta, m.buzon_id, completo, { mensaje_id: m.mensaje_id, party_id: m.party_id, adjuntos: a, carpetas: e.carpetas, ...cerrarCon(completo, a, 'carpeta_dudosa') })
          await db.rpc('_conta_drive_mensaje_hecho', { p_mensaje: m.mensaje_id, p_resultado: 'hecho', p_guardados: 0 })
          r.correos++
          continue
        }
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
    // 2b · WAF1 · Lo que llega por WhatsApp. Un fallo suyo no para el correo: se dice al acabar.
    try { await whatsapp(db, token, cuenta, con.carpeta_madre_id, hastaMs, r, bajado, { hijas, rutas, cliente }) } catch (e) {
      if (e instanceof FalloEscritura && e.tipo === 'permiso') throw e
      falloWhatsapp = (e as Error).message
      console.error(`conta-drive-guardar · WhatsApp · ${cuenta} · ${falloWhatsapp}`)
    }
    // 2c · REC3 · La carpeta de los clientes activos. Antes del control, que gasta el tiempo que queda. Un fallo suyo no para lo demás.
    try { await carpetasDeActivos(db, token, cuenta, con.carpeta_madre_id, hastaMs, r, { hijas, cliente }) } catch (e) {
      if (e instanceof FalloEscritura && e.tipo === 'permiso') throw e
      falloCarpetas = (e as Error).message
      console.error(`conta-drive-guardar · carpetas de activos · ${cuenta} · ${falloCarpetas}`)
    }
    // 3 · Facturas de proveedores apuntadas por el despacho (GDP1).
    await proveedores(db, token, cuenta, hastaMs, r, bajado)
    // 4 · CTL1 · El control: cada correo con ficheros, cuadrado contra Gmail.
    await controlar(db, token, cuenta, con.carpeta_madre_id, hastaMs, r, bajado, { hijas, rutas, cliente })
  } catch (e) {
    fallo = demo ? null : (e as Error).message
    if (e instanceof FalloEscritura && e.tipo === 'permiso') await db.rpc('_conta_drive_quitar', { p_cuenta: cuenta, p_estado: 'reconectar', p_motivo: fallo })
    if (!demo) console.error(`conta-drive-guardar · ${cuenta} · ${fallo}`)
  }
  fallo ??= falloWhatsapp ?? falloCarpetas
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
