// supabase/functions/conta-crm-tarea-espejo/index.ts
//
// ESPJ · La copia de una tarea entre Sumied y Bitrix24, en los dos sentidos (Julio, 25/12/2026). La despierta pg_cron cada
// minuto, y solo si hay alguna tarea con la copia puesta. verify_jwt = false: solo con x-cron-secret.
// Con { adjuntar } en el cuerpo no copia nada: deja un archivo en una tarea de Sumied (adjuntar.ts), y la copia lo lleva.
// Qué se puede hacer en Bitrix24, en bitrix.ts; cómo se copia, en espejo.ts. Los registros solo llevan números: ni títulos,
// ni textos, ni direcciones.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import type { Pedir } from '../conta-bitrix-leer/lectura.ts'
import { puedeLeer, type Entorno } from '../conta-bitrix-leer/salida.ts'
import { BYTES_MAX, dondeSeBaja, rutaDe, tipoDe } from '../conta-bitrix-leer/traerTarea.ts'
import { adjuntar, hacerLibro, leerPeticion, type LibreriaExcel, type Sitio } from './adjuntar.ts'
import { bitrix } from './bitrix.ts'
import { type BaseSumied, copiar, lasNuevas, lasQueFaltan, lasQueSeHanMovido, type Movida, type Sumied } from './espejo.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? ''
const ALMACEN = 'conta-crm'
const TIEMPO_MS = 100_000
/** Cuántas tareas por minuto. Con más en copia, primero van las que han cambiado y las demás se turnan. */
const POR_VUELTA = 8
/** Cuántas tareas nacidas en Bitrix24 se traen por minuto. */
const TRAER_POR_VUELTA = 2
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const hostDe = (u: string | null | undefined) => { try { return new URL((u ?? '').trim()).host.toLowerCase() } catch { return '' } }

/** Un fallo de red de Deno lleva la dirección entera, que es la llave: aquí se queda en una frase. */
const sinDireccion = async (u: string, init?: RequestInit): Promise<Response> => {
  try { return await fetch(u, { ...init, signal: AbortSignal.timeout(30_000) }) } catch { throw new Error('Bitrix24 no contesta.') }
}

type Db = SupabaseClient

const mal = (que: string, error: { message: string } | null) => { if (error) throw new Error(`${que}: ${error.message}`) }

/** La clave de tareas de la cuenta, si puede usarse y es del Bitrix24 conectado. */
async function claveDe(db: Db, cuenta: string, portal: string | null): Promise<string> {
  const { data: sec, error: e1 } = await db.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: 'bitrix24' })
  mal('No se ha podido leer la conexión', e1)
  const entorno = (sec as { entorno: Entorno }[] | null)?.[0]?.entorno
  if (!entorno) throw new Error('Esta cuenta no tiene conectado Bitrix24.')
  // Una demo solo toca el Bitrix24 de pruebas.
  const puerta = await puedeLeer(db as never, cuenta, entorno)
  if (!puerta.lee) throw new Error(puerta.porque)
  const { data: url, error: e2 } = await db.rpc('conta_crm_tareas_clave_secreto', { p_account: cuenta })
  mal('No se ha podido leer la clave de tareas', e2)
  if (typeof url !== 'string' || !url) throw new Error('Falta el webhook de tareas en «Copia de Bitrix24».')
  if (!portal || hostDe(url) !== portal.toLowerCase() || !url.trim().startsWith('https://')) throw new Error('La clave de tareas no es del Bitrix24 conectado: no se copia nada.')

  return url
}

const nadie = () => ({ gente: new Set<string>(), tarea: null, chat: null, carpeta: null, mensajes: new Set<string>() })

/**
 * Lo que se mira en Bitrix24 antes de copiar, cuenta a cuenta:
 *   · con más tareas en copia de las que caben en un minuto, cuáles se han movido, para ponerlas delante. Todas tienen su turno;
 *   · si el despacho tiene puesto «toda tarea nueva en los dos sitios», pone la copia a las que han nacido en Sumied y devuelve las
 *     que han nacido allí, para traerlas.
 * Si algo falla, se apunta y lo que ya está en copia sigue igual.
 */
async function mirarAntes(db: Db): Promise<{ cuenta: string; ids: string[] }[]> {
  const traer: { cuenta: string; ids: string[] }[] = []
  const [copias, todas] = await Promise.all([
    db.from('conta_crm_tarea_espejo').select('account_id, bitrix_id').eq('encendido', true).not('bitrix_id', 'is', null).limit(5000),
    db.from('conta_crm').select('account_id, portal, tareas_todas_desde').eq('crm', 'bitrix24').eq('actualizar', true).not('tareas_ref', 'is', null),
  ])
  mal('No se han podido leer las copias', copias.error)
  mal('No se han podido leer las conexiones', todas.error)
  const filas = (copias.data ?? []) as { account_id: string; bitrix_id: string }[]
  for (const con of (todas.data ?? []) as { account_id: string; portal: string | null; tareas_todas_desde: string | null }[]) {
    const cuenta = con.account_id
    const suyas = new Set(filas.filter((f) => f.account_id === cuenta).map((f) => f.bitrix_id))
    if (suyas.size <= POR_VUELTA && !con.tareas_todas_desde) continue
    try {
      const url = await claveDe(db, cuenta, con.portal)
      const c = bitrix((u, init) => sinDireccion(u, init), url, esperar, nadie())
      const ahora = Date.now()
      const vistas = await lasQueSeHanMovido(c, ahora)
      for (const m of vistas) {
        if (!suyas.has(m.id)) continue
        mal('No se ha podido apuntar un cambio', (await db.from('conta_crm_tarea_espejo').update({ pedida_at: m.at }).eq('account_id', cuenta).eq('bitrix_id', m.id)).error)
      }
      if (!con.tareas_todas_desde) continue
      const yo = String((await c.pedir('profile') as { ID?: unknown } | null)?.ID ?? '')
      mal('No se han podido poner en copia las tareas nuevas', (await db.rpc('conta_crm_tarea_espejo_nuevas', { p_cuenta: cuenta, p_dueno: yo })).error)
      vistas.push(...await lasNuevas(c, ahora, Date.parse(con.tareas_todas_desde)))
      const ids = await sinTraer(db, cuenta, vistas, yo, ahora)
      if (ids.length) traer.push({ cuenta, ids })
    } catch (e) { console.error('[conta-crm-tarea-espejo] sin mirar lo nuevo:', e instanceof Error ? e.message : String(e)) }
  }
  return traer
}

/** Se mira aquí DESPUÉS de leer la lista de allí: una que se esté creando ya tiene su número, o consta que se está creando. */
async function sinTraer(db: Db, cuenta: string, vistas: Movida[], yo: string, ahora: number): Promise<string[]> {
  const ids = [...new Set(vistas.filter((v) => v.abierta).map((v) => v.id))]
  if (!ids.length) return []
  const [creandose, enCopia, traidas] = await Promise.all([
    db.from('conta_crm_tarea_espejo').select('tarea_id').eq('account_id', cuenta).is('bitrix_id', null).not('creando_at', 'is', null).limit(1),
    db.from('conta_crm_tarea_espejo').select('bitrix_id').eq('account_id', cuenta).in('bitrix_id', ids),
    db.from('conta_crm_tarea').select('externo_id, archivado_at, cambiado_at').eq('account_id', cuenta).eq('externo_crm', 'bitrix24').in('externo_id', ids),
  ])
  for (const x of [creandose, enCopia, traidas]) mal('No se ha podido mirar qué tareas están ya en Sumied', x.error)
  const conocidas = new Set([...((enCopia.data ?? []) as { bitrix_id: string }[]).map((x) => x.bitrix_id), 
    // Traída a medias (sin copia todavía): se acaba, salvo que se esté trayendo ahora. Una archivada en Sumied no vuelve.
    ...((traidas.data ?? []) as { externo_id: string; archivado_at: string | null; cambiado_at: string | null }[])
      .filter((x) => x.archivado_at || Date.parse(x.cambiado_at ?? '') > ahora - 4 * 60_000).map((x) => x.externo_id)])
  return lasQueFaltan(vistas, conocidas, (creandose.data ?? []).length > 0, yo, ahora, TRAER_POR_VUELTA)
}

/** Las trae conta-bitrix-leer, como el workflow, y las deja en copia. Si no acaba con los archivos, sigue en la próxima vuelta. */
async function traerLasNuevas(lotes: { cuenta: string; ids: string[] }[], hasta: number): Promise<number> {
  let traidas = 0
  for (const { cuenta, ids } of lotes) for (const id of ids) {
    if (Date.now() >= hasta) break
    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/conta-bitrix-leer`, { method: 'POST', signal: AbortSignal.timeout(Math.max(1000, hasta - Date.now())),
        headers: { 'Content-Type': 'application/json', 'x-internal-key': SERVICIO }, body: JSON.stringify({ accion: 'tarea_traer', cuenta, tarea: Number(id), modo: 'traer', espejo: true }) })
      if (r.ok) traidas++
      else console.error('[conta-crm-tarea-espejo] una tarea nueva de Bitrix24 no se ha podido traer:', r.status)
    } catch { console.error('[conta-crm-tarea-espejo] una tarea nueva de Bitrix24 no ha acabado de traerse a tiempo') }
  }
  return traidas
}

async function una(db: Db, fila: { tarea_id: string; account_id: string; portal: string | null }, hasta: number) {
  const { tarea_id: tarea, account_id: cuenta } = fila
  const url = await claveDe(db, cuenta, fila.portal)
  const pedir: Pedir = (u, init) => sinDireccion(u, init)
  const leer = async (): Promise<Sumied> => {
    const { data, error } = await db.rpc('conta_crm_tarea_espejo_leer', { p_tarea: tarea })
    mal('No se ha podido leer la tarea', error)
    if (!data) throw new Error('La tarea ya no tiene la copia puesta.')
    return data as Sumied
  }
  const base: BaseSumied = {
    leer,
    aplicar: async (p) => {
      const { data, error } = await db.rpc('conta_crm_tarea_espejo_aplicar', { p_tarea: tarea, p })
      mal(`No se ha podido guardar en Sumied (${String(p.que)})`, error)
      const d = data as { hecho: boolean; id?: string | null; saltados?: string[] }
      return { hecho: d.hecho, id: d.id ?? null, saltados: d.saltados ?? [] }
    },
    par: async (p) => {
      const { error } = await db.from('conta_crm_tarea_espejo_par').upsert({ tarea_id: tarea, ...p }, { onConflict: 'tarea_id,tipo,sumied_id' })
      mal('No se ha podido apuntar una pareja', error)
    },
    quitarPar: async (tipo, id) => {
      const { error } = await db.from('conta_crm_tarea_espejo_par').delete().eq('tarea_id', tarea).eq('tipo', tipo).eq('sumied_id', id)
      mal('No se ha podido quitar una pareja', error)
    },
    espejo: async (cambios) => {
      const { error } = await db.from('conta_crm_tarea_espejo').update(cambios).eq('tarea_id', tarea)
      mal('No se ha podido apuntar cómo ha quedado la copia', error)
    },
    sumar: async (id) => { await sumar(id); const s = await leer(); return { gente: s.espejo.gente, personas: s.personas } },
    bajar: async (ruta) => {
      const { data, error } = await db.storage.from(ALMACEN).download(ruta)
      if (error || !data) throw new Error('No se ha podido leer un archivo de Sumied.')
      return new Uint8Array(await data.arrayBuffer())
    },
    traer: async (disco) => {
      const a = await dondeSeBaja(pedir, url, esperar, disco)
      if (!a || a.bytes > BYTES_MAX) return null
      const r = await sinDireccion(a.url)
      const cuerpo = r.ok ? new Uint8Array(await r.arrayBuffer()) : null
      // Si el tamaño no es el que dice Bitrix24, no es el archivo: se vuelve a intentar.
      if (!cuerpo || (a.bytes > 0 && cuerpo.byteLength !== a.bytes)) throw new Error('Un archivo de Bitrix24 no se ha bajado entero.')
      const ruta = rutaDe(cuenta, tarea, disco, a.nombre)
      const tipo = tipoDe(a.nombre)
      const { error } = await db.storage.from(ALMACEN).upload(ruta, cuerpo, { contentType: tipo, upsert: true })
      if (error) throw new Error(`No se ha podido guardar un archivo: ${error.message}`)
      return { nombre: a.nombre, tipo, bytes: cuerpo.byteLength, ruta }
    },
  }
  // Quien la lleva aquí participa en ella: en una copia abierta, entra.
  const sumar = async (bitrixId: string | null) => { mal('No se ha podido apuntar quién la lleva', (await db.rpc('conta_crm_tarea_espejo_sumar', { p_tarea: tarea, p_bitrix: bitrixId })).error) }
  await sumar(null)
  const gente = new Set((await leer()).espejo.gente)
  const c = bitrix(pedir, url, esperar, { gente, tarea: null, chat: null, carpeta: null, mensajes: new Set() })
  return copiar(base, c, () => Date.now(), () => Date.now() < hasta)
}

/** El almacén y las tablas de verdad, para dejar un archivo en una tarea. */
function sitio(db: Db): Sitio {
  return {
    tarea: async (id) => {
      const { data, error } = await db.from('conta_crm_tarea').select('account_id').eq('id', id).is('archivado_at', null).maybeSingle()
      mal('No se ha podido leer la tarea', error)
      return data ? { cuenta: (data as { account_id: string }).account_id } : null
    },
    hay: async (tarea, nombre) => {
      const { data, error } = await db.from('conta_crm_archivo').select('id').eq('objeto', 'tarea').eq('objeto_id', tarea).eq('nombre', nombre).is('borrado_at', null).limit(1)
      mal('No se han podido leer los archivos de la tarea', error)
      return (data ?? []).length > 0
    },
    documento: async (id) => {
      const { data, error } = await db.from('document_inbox').select('file_bucket, file_path').eq('id', id).maybeSingle()
      mal('No se ha podido leer el documento', error)
      const d = data as { file_bucket: string | null; file_path: string | null } | null
      if (!d?.file_bucket || !d.file_path) throw new Error('Ese documento no existe o no tiene archivo.')
      const { data: f, error: e } = await db.storage.from(d.file_bucket).download(d.file_path)
      if (e || !f) throw new Error('No se ha podido bajar el documento.')
      return new Uint8Array(await f.arrayBuffer())
    },
    subir: async (ruta, bytes, tipo) => { mal('No se ha podido guardar el archivo', (await db.storage.from(ALMACEN).upload(ruta, bytes, { contentType: tipo })).error) },
    mensaje: async (cuenta, tarea, texto) => {
      const { data, error } = await db.from('conta_crm_comentario').insert({ account_id: cuenta, objeto: 'tarea', objeto_id: tarea, tipo: 'mensaje', texto }).select('id').single()
      mal('No se ha podido escribir el mensaje', error)
      return (data as { id: string }).id
    },
    apuntar: async (a) => {
      const { data, error } = await db.from('conta_crm_archivo')
        .insert({ account_id: a.cuenta, objeto: 'tarea', objeto_id: a.tarea, comentario_id: a.comentario, ruta: a.ruta, nombre: a.nombre, tipo_mime: a.tipo, bytes: a.bytes }).select('id').single()
      mal('No se ha podido apuntar el archivo en la tarea', error)
      return (data as { id: string }).id
    },
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (!CRON || req.headers.get('x-cron-secret') !== CRON) return json(401, { error: 'No.' })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  const pedido = await req.json().catch(() => null) as { adjuntar?: unknown } | null
  if (pedido?.adjuntar !== undefined) {
    try {
      const libro = async (hojas: Parameters<typeof hacerLibro>[1]) => hacerLibro(await import('npm:xlsx@0.18.5') as unknown as LibreriaExcel, hojas)
      return json(200, { ok: true, ...await adjuntar(leerPeticion(pedido.adjuntar), sitio(db), libro, () => crypto.randomUUID()) })
    } catch (e) { return json(422, { error: e instanceof Error ? e.message : String(e) }) }
  }
  const hasta = Date.now() + TIEMPO_MS
  let nuevas: { cuenta: string; ids: string[] }[] = []
  try { nuevas = await mirarAntes(db) } catch (e) { console.error('[conta-crm-tarea-espejo] sin saber qué ha cambiado:', e instanceof Error ? e.message : String(e)) }
  const trayendo = traerLasNuevas(nuevas, hasta + 30_000)
  const { data, error } = await db.rpc('conta_crm_tarea_espejo_tomar', { p_limite: POR_VUELTA })
  if (error) return json(500, { error: error.message })
  const suma = { tareas: 0, a_bitrix: 0, a_sumied: 0, con_fallos: 0 }
  for (const fila of (data ?? []) as { tarea_id: string; account_id: string; portal: string | null }[]) {
    // Las que no caben en este minuto se sueltan sin tocarlas.
    if (Date.now() >= hasta) { await db.from('conta_crm_tarea_espejo').update({ tomada_hasta: null }).eq('tarea_id', fila.tarea_id); continue }
    suma.tareas++
    let fallo: string | null = null
    try {
      const h = await una(db, fila, hasta)
      suma.a_bitrix += h.aBitrix; suma.a_sumied += h.aSumied
      if (h.fallos.length) fallo = h.fallos[0] + (h.fallos.length > 1 ? ` (y ${h.fallos.length - 1} más)` : '')
    } catch (e) { fallo = e instanceof Error ? e.message : String(e) }
    if (fallo) suma.con_fallos++
    const { data: f } = await db.from('conta_crm_tarea_espejo').select('fallos').eq('tarea_id', fila.tarea_id).maybeSingle()
    const ahora = new Date().toISOString()
    const { error: eFin } = await db.from('conta_crm_tarea_espejo').update(fallo
      ? { tomada_hasta: null, error: fallo.slice(0, 500), error_at: ahora, fallos: ((f as { fallos: number } | null)?.fallos ?? 0) + 1 }
      : { tomada_hasta: null, error: null, error_at: null, fallos: 0, ultimo_ok_at: ahora }).eq('tarea_id', fila.tarea_id)
    if (eFin) console.error('[conta-crm-tarea-espejo] no se pudo soltar una tarea:', eFin.message)
  }
  return json(200, { ok: true, ...suma, traidas: await trayendo })
})
