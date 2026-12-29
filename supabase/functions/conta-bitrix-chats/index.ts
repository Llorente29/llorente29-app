// supabase/functions/conta-bitrix-chats/index.ts
//
// CHB1 (28/12/2026) · Los chats de grupo de Bitrix24, en el chat de Sumied. EN UN SOLO SENTIDO: de Bitrix24 solo se lee (Julio, 28/12:
// «no lleves lo que hay en sumied a bitrix»). Qué se lee y qué no, en copiar.ts; cómo se guarda, en la migración 20261228T2045.
//   · Con x-cron-secret (cada minuto, conta_bitrix_chats_despertar, y solo si está encendido): copia lo que falta.
//   · Con la clave de servicio en x-internal-key, desde su workflow en main: inventario, encender, apagar y estado, y los tres de los directos.
//   · CHB2 (29/12) · Los directos, solo los de la persona de conta_bitrix_chats_ajuste.directos_de, y solo si la conexión es suya.
// verify_jwt = false: lo comprueba aquí. De aquí solo salen números: ni títulos, ni nombres, ni mensajes.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { revisarClave } from '../conta-bitrix-leer/clave.ts'
import { puedeLeer, type Entorno } from '../conta-bitrix-leer/salida.ts'
import { BYTES_MAX, dondeSeBaja, duenoDeLaClave, tipoDe } from '../conta-bitrix-leer/traerTarea.ts'
import { copiarChat, type Fila, genteDe, type Leer, lector, listar, listarDirectos, type Lista, rutaDelChat } from './copiar.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? ''
const TIEMPO_MS = 95_000
/** Cada cuánto se vuelve a mirar quién está en cada grupo. */
const GENTE_CADA_MS = 3_600_000
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const hostDe = (u: string | null | undefined) => { try { return new URL((u ?? '').trim()).host.toLowerCase() } catch { return '' } }
const mal = (que: string, error: { message: string } | null) => { if (error) throw new Error(`${que}: ${error.message}`) }
/** Un fallo de red de Deno lleva la dirección entera, que es la llave: aquí se queda en una frase. */
const sinDireccion = async (u: string, init?: RequestInit): Promise<Response> => {
  try { return await fetch(u, { ...init, signal: AbortSignal.timeout(30_000) }) } catch { throw new Error('Bitrix24 no contesta.') }
}

type Db = SupabaseClient
interface Chat { bitrix_id: number; directo_con: string | null; chat_id: string | null; gente_at: string | null; ultimo_id: number; leido_hasta: number; completo_at: string | null; mensajes: number | null }

async function claveDe(db: Db, cuenta: string): Promise<string> {
  const { data: con, error: e0 } = await db.from('conta_crm').select('portal').eq('account_id', cuenta).eq('crm', 'bitrix24').maybeSingle()
  mal('No se ha podido leer la conexión', e0)
  const portal = (con as { portal: string | null } | null)?.portal
  const { data: sec, error: e1 } = await db.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: 'bitrix24' })
  mal('No se ha podido leer la conexión', e1)
  const entorno = (sec as { entorno: Entorno }[] | null)?.[0]?.entorno
  if (!entorno || !portal) throw new Error('Esta cuenta no tiene conectado Bitrix24.')
  const puerta = await puedeLeer(db as never, cuenta, entorno)
  if (!puerta.lee) throw new Error(puerta.porque)
  const { data: url, error: e2 } = await db.rpc('conta_crm_tareas_clave_secreto', { p_account: cuenta })
  mal('No se ha podido leer la clave de tareas', e2)
  if (typeof url !== 'string' || !url) throw new Error('Falta el webhook de tareas en «Copia de Bitrix24».')
  if (hostDe(url) !== portal.toLowerCase() || !url.trim().startsWith('https://')) throw new Error('La clave de tareas no es del Bitrix24 conectado.')
  return url
}

/** Apunta lo visto en la lista. Nunca cambia lo copiado ni un «excluido» puesto a mano. */
async function apuntar(db: Db, cuenta: string, l: Lista) {
  for (let i = 0; i < l.chats.length; i += 200) {
    const { error } = await db.from('conta_bitrix_chat').upsert(l.chats.slice(i, i + 200).map((c) => ({
      account_id: cuenta, bitrix_id: c.id, titulo: c.titulo.slice(0, 300), clase: c.clase, directo_con: c.con ?? null, ultimo_id: c.ultimo, ultimo_at: c.at, visto_at: new Date().toISOString(),
    })), { onConflict: 'account_id,bitrix_id' })
    mal('No se ha podido apuntar la lista de chats', error)
  }
}

async function chatsDe(db: Db, cuenta: string): Promise<Chat[]> {
  const { data, error } = await db.from('conta_bitrix_chat').select('bitrix_id, directo_con, chat_id, gente_at, ultimo_id, leido_hasta, completo_at, mensajes')
    .eq('account_id', cuenta).eq('excluido', false).order('ultimo_at', { ascending: false, nullsFirst: false }).limit(1000)
  mal('No se han podido leer los chats', error)
  return (data ?? []) as Chat[]
}

async function estado(db: Db, cuenta: string): Promise<Record<string, number>> {
  const { data, error } = await db.rpc('conta_bitrix_chats_estado', { p_cuenta: cuenta })
  mal('No se ha podido leer cómo va', error)
  return data as Record<string, number>
}

/** Qué chats hay y cuántos mensajes tiene cada uno. No copia nada. Se repite hasta que «faltan» es 0. */
async function inventario(db: Db, cuenta: string, leer: Leer, hasta: number, seguir: boolean) {
  let fuera: Record<string, number> = {}
  if (!seguir) {
    const l = await listar(leer, true, () => Date.now() < hasta)
    if (!l.entera) throw new Error('No ha dado tiempo a leer la lista de chats.')
    await apuntar(db, cuenta, l)
    mal('No se ha podido empezar la cuenta', (await db.from('conta_bitrix_chat').update({ mensajes: null }).eq('account_id', cuenta)).error)
    fuera = Object.fromEntries(Object.entries(l.fuera).map(([k, n]) => [`fuera_${k}`, n]))
  }
  const faltan = (await chatsDe(db, cuenta)).filter((c) => c.mensajes === null && !c.directo_con)
  let hechos = 0
  for (const c of faltan) {
    if (Date.now() > hasta) break
    const d = await leer('im.dialog.get', { DIALOG_ID: `chat${c.bitrix_id}` }) as Fila | null
    mal('No se ha podido apuntar un chat', (await db.from('conta_bitrix_chat').update({ mensajes: Number(d?.message_count) || 0 }).eq('account_id', cuenta).eq('bitrix_id', c.bitrix_id)).error)
    hechos++
  }
  return { ...fuera, faltan: faltan.length - hechos }
}

/** El número en Bitrix24 de quien es la conexión, si es la persona cuyos directos se han encendido; si no, null y no se pide ninguno. */
async function duenoDeLosDirectos(db: Db, cuenta: string, url: string): Promise<string | null> {
  const { data, error } = await db.from('conta_bitrix_chats_ajuste').select('directos_de').eq('account_id', cuenta).maybeSingle()
  mal('No se ha podido leer de quién son los directos', error)
  if (!(data as { directos_de: string | null } | null)?.directos_de) return null
  const dueno = await duenoDeLaClave((u, init) => sinDireccion(u, init), url, esperar)
  const { data: de, error: e } = await db.rpc('conta_bitrix_directos_de', { p_cuenta: cuenta, p_dueno: dueno, p_encender: false })
  mal('No se ha podido comprobar de quién es la conexión', e)
  if ((de as Record<string, number>).la_conexion_es_de_julio !== 1) throw new Error('La conexión no es de la persona de los directos.')
  return dueno
}

async function copiar(db: Db, cuenta: string, repasar: boolean, hasta: number) {
  const url = await claveDe(db, cuenta)
  const n = { copiados: 0, fallos: 0, archivos: 0 }
  // Un fallo con los directos no para los grupos.
  const dueno = await duenoDeLosDirectos(db, cuenta, url).catch((e) => { n.fallos++; console.error('[conta-bitrix-chats] directos:', e instanceof Error ? e.message : String(e)); return null })
  const leer = lector((u, init) => sinDireccion(u, init), url, esperar, dueno)
  const hayTiempo = () => Date.now() < hasta
  const l = await listar(leer, repasar, hayTiempo)
  await apuntar(db, cuenta, l)
  // La primera vez, la lista entera de directos; luego, como la de los grupos.
  let directosEnteros = true
  if (dueno) {
    const { count, error } = await db.from('conta_bitrix_chat').select('bitrix_id', { count: 'exact', head: true }).eq('account_id', cuenta).not('directo_con', 'is', null)
    mal('No se han podido contar los directos', error)
    const d = await listarDirectos(leer, dueno, repasar || !count, hayTiempo)
    directosEnteros = d.entera
    if (count || d.entera) await apuntar(db, cuenta, d)
  }
  if (repasar && l.entera && directosEnteros) mal('No se ha podido apuntar el repaso', (await db.from('conta_bitrix_chats_ajuste').update({ repasado_at: new Date().toISOString() }).eq('account_id', cuenta)).error)
  const { data: sus, error: eSus } = await db.from('conta_bitrix_suspension_ajuste').select('chat_comun').eq('account_id', cuenta).maybeSingle()
  // Sin saber cuál es «Cobros», sus avisos entrarían dos veces.
  mal('No se ha podido leer cuál es el chat de cobros', eSus)
  const comun = Number((sus as { chat_comun: string | null } | null)?.chat_comun ?? 0)

  const chats = (await chatsDe(db, cuenta)).filter((c) => !c.directo_con || dueno)
  const conNovedad = (c: Chat) => !c.completo_at || c.ultimo_id > c.leido_hasta
  for (const c of [...chats.filter(conNovedad), ...chats.filter((x) => !conNovedad(x))]) {
    if (!hayTiempo()) break
    const donde = () => db.from('conta_bitrix_chat')
    try {
      // La gente, siempre antes que los mensajes: así nadie ve lo que no era suyo.
      if (c.directo_con) {
        if (!c.gente_at) mal('No se ha podido poner la gente', (await db.rpc('conta_bitrix_directo_gente', { p_cuenta: cuenta, p_bitrix: c.bitrix_id })).error)
      } else if (!c.gente_at || Date.now() - Date.parse(c.gente_at) > GENTE_CADA_MS) {
        const gente = await genteDe(leer, c.bitrix_id)
        mal('No se ha podido poner la gente', (await db.rpc('conta_bitrix_chat_gente', { p_cuenta: cuenta, p_bitrix: c.bitrix_id, p_gente: gente })).error)
      }
      if (!conNovedad(c)) continue
      const r = await copiarChat(leer, c.bitrix_id, { desde: c.leido_hasta, cobros: c.bitrix_id === comun, hayTiempo, guardar: async (mensajes, leido) => {
        const { data, error } = await db.rpc('conta_bitrix_chat_traer', { p_cuenta: cuenta, p_bitrix: c.bitrix_id, p_mensajes: mensajes, p_hasta: leido })
        mal('No se han podido guardar los mensajes', error)
        return Number(data)
      } })
      n.copiados += r.copiados
      // Si el último de la lista se borró allí, no llegará nunca: al día es haber leído hasta el final.
      if (r.alDia) mal('No se ha podido apuntar el chat', (await donde().update({ completo_at: new Date().toISOString(), leido_hasta: Math.max(c.ultimo_id, (await leidoHasta(db, cuenta, c.bitrix_id))), error: null }).eq('account_id', cuenta).eq('bitrix_id', c.bitrix_id)).error)
    } catch (e) {
      n.fallos++
      await donde().update({ error: (e instanceof Error ? e.message : String(e)).slice(0, 300) }).eq('account_id', cuenta).eq('bitrix_id', c.bitrix_id)
    }
  }
  n.archivos = await bajarArchivos(db, cuenta, url, hayTiempo)
  return n
}

async function leidoHasta(db: Db, cuenta: string, id: number): Promise<number> {
  const { data, error } = await db.from('conta_bitrix_chat').select('leido_hasta').eq('account_id', cuenta).eq('bitrix_id', id).single()
  mal('No se ha podido leer el chat', error)
  return (data as { leido_hasta: number }).leido_hasta
}

interface Pendiente { bitrix_id: number; mensaje_id: number; archivo_id: number; chat_id: string; comentario_id: string; nombre: string | null; autor: string | null; intentos: number }

/** Los archivos que faltan, los más nuevos primero. Uno que falla se intenta tres veces. */
async function bajarArchivos(db: Db, cuenta: string, url: string, hayTiempo: () => boolean): Promise<number> {
  const { data, error } = await db.from('conta_bitrix_chat_archivo').select('bitrix_id, mensaje_id, archivo_id, chat_id, comentario_id, nombre, autor, intentos')
    .eq('account_id', cuenta).eq('estado', 'pendiente').order('intentos').order('mensaje_id', { ascending: false }).limit(100)
  mal('No se han podido leer los archivos pendientes', error)
  let hechos = 0
  for (const a of (data ?? []) as Pendiente[]) {
    if (!hayTiempo()) break
    const suyo = (v: Fila) => db.from('conta_bitrix_chat_archivo').update(v).eq('account_id', cuenta).eq('bitrix_id', a.bitrix_id).eq('mensaje_id', a.mensaje_id).eq('archivo_id', a.archivo_id)
    try {
      const b = await dondeSeBaja((u, init) => sinDireccion(u, init), url, esperar, String(a.archivo_id))
      if (!b || b.bytes > BYTES_MAX) { mal('No se ha podido apuntar un archivo', (await suyo({ estado: 'no_se_puede' })).error); continue }
      const r = await sinDireccion(b.url)
      const bytes = r.ok ? new Uint8Array(await r.arrayBuffer()) : null
      // Si el tamaño no es el que dice Bitrix24, no es el archivo (una página de error, por ejemplo).
      if (!bytes || (b.bytes > 0 && bytes.byteLength !== b.bytes)) throw new Error('El archivo no ha llegado entero.')
      const ruta = rutaDelChat(cuenta, a.chat_id, a.mensaje_id, a.archivo_id, b.nombre)
      const tipo = tipoDe(b.nombre)
      mal('No se ha podido guardar un archivo', (await db.storage.from('conta-crm').upload(ruta, bytes, { contentType: tipo, upsert: true })).error)
      const { data: quien, error: eQuien } = await db.from('conta_crm_comentario').select('autor_id').eq('id', a.comentario_id).maybeSingle()
      mal('No se ha podido leer el mensaje', eQuien)
      const { error: eApuntar } = await db.from('conta_crm_archivo').upsert({ account_id: cuenta, objeto: 'chat', objeto_id: a.chat_id, comentario_id: a.comentario_id, ruta,
        nombre: b.nombre.slice(0, 255), tipo_mime: tipo, bytes: bytes.byteLength, subido_por: (quien as { autor_id: string | null } | null)?.autor_id ?? null }, { onConflict: 'ruta', ignoreDuplicates: true })
      mal('No se ha podido apuntar un archivo', eApuntar)
      mal('No se ha podido apuntar un archivo', (await suyo({ estado: 'hecho' })).error)
      hechos++
    } catch (e) {
      console.error('[conta-bitrix-chats] un archivo:', e instanceof Error ? e.message : String(e))
      await suyo({ intentos: a.intentos + 1, ...(a.intentos >= 2 ? { estado: 'no_se_puede' } : {}) })
    }
  }
  return hechos
}

async function desdeElWorkflow(db: Db, cuerpo: Fila): Promise<Response> {
  const cuenta = String(cuerpo.cuenta ?? '')
  const accion = String(cuerpo.accion ?? '')
  if (!/^[0-9a-f-]{36}$/.test(cuenta)) return json(400, { error: 'Falta la cuenta.' })
  try {
    if (accion === 'estado') return json(200, { ok: true, numeros: await estado(db, cuenta) })
    if (accion === 'inventario') {
      const leer = lector((u, init) => sinDireccion(u, init), await claveDe(db, cuenta), esperar)
      const r = await inventario(db, cuenta, leer, Date.now() + TIEMPO_MS, cuerpo.seguir === true)
      return json(200, { ok: true, faltan: r.faltan, numeros: { ...r, ...await estado(db, cuenta) } })
    }
    if (accion === 'encender' || accion === 'apagar') {
      const { error } = await db.from('conta_bitrix_chats_ajuste').upsert({ account_id: cuenta, encendido: accion === 'encender', cambiado_at: new Date().toISOString() }, { onConflict: 'account_id' })
      mal('No se ha podido cambiar', error)
      return json(200, { ok: true, numeros: await estado(db, cuenta) })
    }
    if (accion === 'directos_mirar' || accion === 'directos_encender') {
      // De quién es la conexión se mira antes que nada: si no es de Julio, no se pide ni la lista.
      const url = await claveDe(db, cuenta)
      const dueno = await duenoDeLaClave((u, init) => sinDireccion(u, init), url, esperar)
      const { data, error } = await db.rpc('conta_bitrix_directos_de', { p_cuenta: cuenta, p_dueno: dueno, p_encender: accion === 'directos_encender' })
      mal('No se ha podido comprobar de quién es la conexión', error)
      let de = data as Record<string, number>
      if (accion === 'directos_mirar') {
        const { data: medida, error: e } = await db.rpc('conta_bitrix_julios_medir', { p_cuenta: cuenta, p_dueno: dueno })
        mal('No se ha podido medir qué cuelga de cada usuario', e)
        de = { ...de, ...(medida as Record<string, number>) }
      }
      if (de.la_conexion_es_de_julio !== 1) return json(200, { ok: true, numeros: de })
      const l = await listarDirectos(lector((u, init) => sinDireccion(u, init), url, esperar, dueno), dueno, true)
      return json(200, { ok: true, numeros: { ...de, directos_en_bitrix: l.chats.length, ...Object.fromEntries(Object.entries(l.fuera).map(([k, n]) => [`fuera_${k}`, n])), ...await estado(db, cuenta) } })
    }
    if (accion === 'directos_apagar') {
      mal('No se ha podido cambiar', (await db.from('conta_bitrix_chats_ajuste').update({ directos_de: null, cambiado_at: new Date().toISOString() }).eq('account_id', cuenta)).error)
      return json(200, { ok: true, numeros: await estado(db, cuenta) })
    }
    return json(400, { error: '«accion» es inventario, encender, apagar, estado, directos_mirar, directos_encender o directos_apagar.' })
  } catch (e) {
    const porque = e instanceof Error ? e.message : String(e)
    console.error('[conta-bitrix-chats]', porque)
    return json(500, { error: porque })
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  if (!CRON || req.headers.get('x-cron-secret') !== CRON) {
    const clave = revisarClave(req.headers.get('x-internal-key'), { antigua: SERVICIO, nuevas: Deno.env.get('SUPABASE_SECRET_KEYS') ?? '' })
    if (!clave.vale) return json(401, { error: 'No.' })
    return desdeElWorkflow(db, (await req.json().catch(() => ({}))) as Fila)
  }
  const hasta = Date.now() + TIEMPO_MS
  const { data, error } = await db.rpc('conta_bitrix_chats_tomar')
  if (error) return json(500, { error: error.message })
  const suma = { cuentas: 0, copiados: 0, fallos: 0, archivos: 0 }
  for (const f of (data ?? []) as { account_id: string; repasar: boolean }[]) {
    suma.cuentas++
    let fallo: string | null = null
    try {
      const n = await copiar(db, f.account_id, f.repasar, hasta)
      suma.copiados += n.copiados; suma.fallos += n.fallos; suma.archivos += n.archivos
    } catch (e) { fallo = (e instanceof Error ? e.message : String(e)).slice(0, 300); suma.fallos++ }
    const ahora = new Date().toISOString()
    const { error: eFin } = await db.from('conta_bitrix_chats_ajuste').update(fallo ? { tomado_hasta: null, error: fallo, error_at: ahora } : { tomado_hasta: null, error: null, ultimo_ok_at: ahora }).eq('account_id', f.account_id)
    if (eFin) console.error('[conta-bitrix-chats] no se ha podido soltar la cuenta:', eFin.message)
  }
  return json(200, { ok: true, ...suma })
})
