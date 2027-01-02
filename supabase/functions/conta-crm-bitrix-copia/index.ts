// supabase/functions/conta-crm-bitrix-copia/index.ts
//
// CRM05 · La copia de todo Bitrix24 en el CRM de Sumied, siempre al día (encargo 4, paso 1). verify_jwt = false;
// solo con x-cron-secret: la despiertan pg_cron cada 5 minutos y «Ponerse al día ahora» (conta_crm_bitrix_ahora).
//
//   { accion: 'pasada', cuenta } — coge la cuenta (conta_crm_bitrix_empezar), lee de Bitrix24 los tipos de ficha,
//   embudos, etapas y usuarios, y de cada tipo lo cambiado desde su cursor (de 50 en 50, una petición cada 500 ms,
//   como mucho ~100 s por pasada: la carga inicial se reparte en varias), lo guarda en el crudo, lo proyecta al núcleo
//   y suelta la cuenta con los cursores nuevos (conta_crm_bitrix_terminar).
//   CRM07: guarda también la definición de los campos de cada tipo y, de cada negociación nueva o cambiada, sus
//   líneas de producto (el servicio que se cobra), en conta_crm_bitrix_crudo con tipo «campos» y «productos».
//   CRM08: de cada usuario, su cargo, departamentos, teléfono y foto (user.get), y los departamentos (department.get),
//   en conta_crm_bitrix_usuario y conta_crm_bitrix_departamento; las fotos nuevas o cambiadas se bajan al bucket
//   privado conta-crm (<cuenta>/equipo/…), unas pocas por pasada. Bajar una foto es un GET al portal: no avisa a nadie.
//   BCOP: busca lo que se ha borrado en Bitrix24 (repasa los números de las fichas, una vuelta cada 6 horas) y trae los
//   comentarios de las fichas a su actividad, de 50 en 50 fichas. Las dos cosas, con el tiempo que quede de la pasada.
//
// SOLO LEE Bitrix24 (copia.ts · METODOS_DE_LECTURA). Usa la dirección del webhook ENTRANTE de la conexión (url_ref);
// la dirección para escribir de la conexión no se toca. Una cuenta de demo solo lee el Bitrix24 de pruebas (salida.ts · puerta).

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { puedeLeer, type Entorno } from '../conta-bitrix-leer/salida.ts'
import { portalDe } from '../conta-bitrix-leer/lectura.ts'
import {
  FUENTES_FIJAS, METODOS_DE_LECTURA, camposQueSePiden, campoNifDelMapa, cierreDe, cursorNuevo, etapaDe, filasDe, fuenteDeProceso,
  normalizar, peticionDeCambios, peticionDeSesiones, peticionDeSesionesAtras, ahoraBitrix, cursorAtras, chatDeSesion, mensajesDeHistorial, ficherosDeHistorial, paginaSiguiente, procesosDeEstados, categoriasDeEtapas, siguiente,
  peticionDeProductos, peticionDeProductosDeUna, productosPorNegociacion, lineasDeLasPedidas, camposParaGuardar, type Fuente, type MetodoDeLectura,
  personaDeBitrix, departamentoDeBitrix, rutaDeFoto, FOTO_MAX_BYTES,
  vueltaDe, tocaBuscarBorradas, peticionDeNumeros, numerosDe, faltanDemasiadas, peticionDeComentarios, comentariosDe, quedanComentarios, loteDeLecturas, type Comentario,
} from './copia.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? ''
const ESPERA_MS = 500
const PRESUPUESTO_MS = 100_000
/** Las conversaciones tienen 15 s más que las fichas, para que una carga de fichas larga no las deje siempre atrás. */
const CHATS_EXTRA_MS = 15_000
/** CRM09 · Lo viejo de las conversaciones (hacia atrás), como mucho 60 s por pasada: el resto es para las líneas de producto. */
const CHATS_ATRAS_MS = 60_000
/** CRM07 · Las líneas de producto, después de las conversaciones y hasta 25 s más que las fichas. */
const PRODUCTOS_EXTRA_MS = 25_000
/** CRM08 · Las fotos del equipo, lo último y con poco: como mucho 6 por pasada y 6 s más (solo las nuevas o cambiadas). */
const FOTOS_EXTRA_MS = 6_000
const FOTOS_POR_PASADA = 6
/** BCOP · Lo borrado y los comentarios: como mucho 20 s cada cosa por pasada, y nunca más allá de lo que tienen las líneas de producto. */
const BORRADAS_MS = 20_000
const COMENTARIOS_MS = 20_000
const FICHAS_POR_LOTE = 50

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

class Bitrix {
  peticiones = 0
  constructor(private url: string) {}
  async leer(metodo: MetodoDeLectura, cuerpo: Record<string, unknown> = {}): Promise<{ result?: unknown; next?: unknown; total?: unknown }> {
    if (!(METODOS_DE_LECTURA as readonly string[]).includes(metodo)) throw new Error(`${metodo} no es de lectura: no se llama.`)
    if (this.peticiones > 0) await esperar(ESPERA_MS)
    this.peticiones++
    const r = await fetch(`${this.url.trim().replace(/\/?$/, '/')}${metodo}.json`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
    })
    const d = await r.json().catch(() => null) as { result?: unknown; next?: unknown; total?: unknown; error?: string; error_description?: string } | null
    if (r.status === 503 || d?.error === 'QUERY_LIMIT_EXCEEDED') { await esperar(2000); return this.leer(metodo, cuerpo) }
    if (d?.error) throw new Error(`Bitrix24 (${metodo}) ha contestado «${d.error}»${d.error_description ? `: ${d.error_description}` : ''}.`)
    if (!r.ok || !d) throw new Error(`Bitrix24 (${metodo}) ha contestado ${r.status}.`)
    return d
  }
  /** BCOP · Varias lecturas en una petición. Devuelve, de cada una, su resultado, si hay más páginas y su fallo. */
  async varias(ps: Parameters<typeof loteDeLecturas>[0]): Promise<Record<string, { result?: unknown; next?: number; error?: string }>> {
    const cuerpo = loteDeLecturas(ps)
    if (this.peticiones > 0) await esperar(ESPERA_MS)
    this.peticiones++
    const r = await fetch(`${this.url.trim().replace(/\/?$/, '/')}batch.json`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
    })
    const d = await r.json().catch(() => null) as { error?: string; error_description?: string
      result?: { result?: Record<string, unknown>; result_next?: Record<string, number>; result_error?: Record<string, { error?: string; error_description?: string }> } } | null
    if (d?.error || !r.ok || !d?.result) throw new Error(`Bitrix24 (varias lecturas) ha contestado ${d?.error ? `«${d.error}»` : r.status}.`)
    return Object.fromEntries(Object.keys(ps).map((k) => {
      const e = d.result!.result_error?.[k]
      return [k, { result: d.result!.result?.[k], next: d.result!.result_next?.[k], error: e ? `${e.error ?? ''} ${e.error_description ?? ''}`.trim() : undefined }]
    }))
  }
  async todas(metodo: MetodoDeLectura, cuerpo: Record<string, unknown> = {}) {
    const filas: Record<string, unknown>[] = []
    let start: number | null = 0
    for (let i = 0; start !== null && i < 200; i++) {
      const r = await this.leer(metodo, { ...cuerpo, start })
      const x = r.result as Record<string, unknown> | unknown[]
      filas.push(...(Array.isArray(x) ? x as Record<string, unknown>[]
        : (Object.values(x ?? {}).find(Array.isArray) as Record<string, unknown>[] | undefined) ?? []))
      start = siguiente(r)
    }
    return filas
  }
}

async function rpc<T>(db: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data as T
}

/** Lo que Bitrix24 no deja leer con el permiso de la clave: se apunta y se sigue con lo demás (regla 7: se dice, no se calla). */
const sinPermiso = (e: unknown) => /ACCESS_DENIED|insufficient_scope|INSUFFICIENT_SCOPE|Acceso denegado/i.test(e instanceof Error ? e.message : String(e))
const mensaje = (e: unknown) => e instanceof Error ? e.message : String(e)

/**
 * Tipos de ficha, embudos, etapas y usuarios. Devuelve las fuentes a leer. Cada lectura va por su lado: si la clave
 * no tiene permiso para una (crm.type.list y crm.category.list piden ver la configuración del CRM; user.get, el
 * permiso de usuarios), se apunta en «avisos» y se sigue. Los procesos y los embudos se sacan entonces de las etapas.
 */
async function leerEstructura(db: SupabaseClient, bx: Bitrix, cuenta: string, avisos: string[], portal: string): Promise<Fuente[]> {
  const intentar = async <T>(que: string, f: () => Promise<T>): Promise<T | null> => {
    try { return await f() } catch (e) { if (!sinPermiso(e)) throw e; avisos.push(`${que}: la clave de Bitrix24 no tiene permiso (${mensaje(e)})`); return null }
  }
  const estados = await intentar('etapas (crm.status.list)', () => bx.todas('crm.status.list', { order: { SORT: 'ASC' } })) ?? []
  const tipos = await intentar('procesos (crm.type.list)', async () =>
    ((await bx.leer('crm.type.list')).result as { types?: { entityTypeId: number; title?: string }[] } | undefined)?.types ?? [])
  const procesos = tipos ?? procesosDeEstados(estados.map((s) => String(s.ENTITY_ID ?? ''))).map((id) => ({ entityTypeId: id }))
  const fuentes = [...FUENTES_FIJAS, ...procesos.map(fuenteDeProceso)]
  await rpc(db, 'conta_crm_bitrix_guardar', { p_cuenta: cuenta, p_tipo: 'tipo', p_filas: fuentes.map((f) => ({
    id: f.tipo, n: { nombre: f.nombre, nombre_plural: f.nombrePlural, orden: f.orden }, datos: { entityTypeId: f.entityTypeId } })) })

  const etapas = estados.flatMap((s) => {
    const de = etapaDe(String(s.ENTITY_ID ?? ''))
    if (!de) return []
    return [{ id: `${de.tipo}:${String(s.STATUS_ID)}`, n: { tipo: de.tipo, categoria: de.categoria, nombre: String(s.NAME ?? ''), orden: Number(s.SORT ?? 0), cierre: cierreDe(s.SEMANTICS) }, datos: s }]
  })
  const categorias: Record<string, unknown>[] = [{ id: 'lead:0', n: { tipo: 'lead', nombre: 'Prospectos', orden: 0 }, datos: {} }]
  let sinCategorias = false
  for (const f of fuentes.filter((x) => x.conEmbudo && x.tipo !== 'lead')) {
    const r = sinCategorias ? null : await intentar(`embudos de ${f.nombrePlural} (crm.category.list)`, async () =>
      ((await bx.leer('crm.category.list', { entityTypeId: f.entityTypeId })).result as { categories?: { id: number; name?: string; sort?: number }[] } | undefined)?.categories ?? [])
    if (r) { for (const c of r) categorias.push({ id: `${f.tipo}:${c.id}`, n: { tipo: f.tipo, nombre: c.name ?? '', orden: c.sort ?? 0 }, datos: c }); continue }
    sinCategorias = true
    // Sin permiso: los embudos que dicen las etapas, con nombre provisional.
    for (const c of categoriasDeEtapas(f.tipo, etapas.map((e) => e.n))) categorias.push({ id: `${f.tipo}:${c.id}`, n: { tipo: f.tipo, nombre: c.nombre, orden: c.orden }, datos: {} })
  }
  await rpc(db, 'conta_crm_bitrix_guardar', { p_cuenta: cuenta, p_tipo: 'categoria', p_filas: categorias })
  await rpc(db, 'conta_crm_bitrix_guardar', { p_cuenta: cuenta, p_tipo: 'etapa', p_filas: etapas })

  const us = await intentar('usuarios (user.get)', () => bx.todas('user.get', {}))
  if (us) {
    await rpc(db, 'conta_crm_bitrix_usuarios', { p_cuenta: cuenta, p_usuarios: us.map((u) => ({
      id: String(u.ID), nombre: [u.NAME, u.LAST_NAME].filter(Boolean).join(' '), correo: u.EMAIL ?? null, activo: u.ACTIVE !== false })) })
    // CRM08 · El equipo con cara. Un fallo aquí (también de permiso en department.get) es un aviso: no para la copia.
    try {
      const deps = await intentar('departamentos (department.get)', () => bx.todas('department.get', {}))
      await rpc(db, 'conta_crm_bitrix_equipo', { p_cuenta: cuenta, p_usuarios: us.map((u) => personaDeBitrix(u, portal)),
        p_departamentos: deps ? deps.map(departamentoDeBitrix) : null })
    } catch (e) { avisos.push(`equipo (cargo, departamento y foto): ${mensaje(e)}`) }
  }
  return fuentes
}

type Cursores = Record<string, { desde?: string | null; hasta?: string | null; terminado?: boolean }>
type ResumenChats = { sesiones: number; mensajes_nuevos: number; ficheros_nuevos: number; sin_telefono: number; cortada: boolean; atras_hasta?: string | null; atras_terminado?: boolean }

/** Una sesión muy larga, hasta 2.000 mensajes. */
const HISTORIAL_PAGINAS = 10

/** Una sesión de canal abierto → su historial, guardado en la bandeja con quién la lleva en Bitrix24. */
async function guardarSesion(db: SupabaseClient, bx: Bitrix, cuenta: string, a: Record<string, unknown>, r: ResumenChats) {
  const c = chatDeSesion(a)
  if (!c.sesion) return c
  const d = (await bx.leer('imopenlines.dialog.get', { SESSION_ID: c.sesion })).result as { id?: number | string; chat_id?: number | string } | undefined
  const chat = d?.id ?? d?.chat_id
  if (chat) {
    const p_chat = { contacto: c.contacto, nombre: c.nombre, ficha: c.ficha, responsable_id: c.responsable }
    let pagina: Record<string, unknown> | null = {}
    for (let i = 0; pagina && i < HISTORIAL_PAGINAS; i++) {
      const h = await bx.leer('imopenlines.session.history.get', { CHAT_ID: chat, SESSION_ID: c.sesion, LIMIT: 200, ...pagina })
      const g = await rpc<{ guardados: number; porque?: string }>(db, 'conta_crm_bitrix_chat_guardar', { p_cuenta: cuenta, p_chat, p_mensajes: mensajesDeHistorial(h) })
      r.mensajes_nuevos += g.guardados; if (g.porque && i === 0) r.sin_telefono++
      // WAF1 · Los ficheros que manda el cliente, aunque el mensaje no traiga texto: conta-drive-guardar los lleva a su carpeta.
      const conFicheros = ficherosDeHistorial(h)
      if (conFicheros.length) r.ficheros_nuevos += await rpc<number>(db, '_conta_drive_whatsapp_llegan', { p_cuenta: cuenta, p_chat, p_mensajes: conFicheros })
      pagina = paginaSiguiente(h)
    }
    r.sesiones++
  }
  return c
}

/**
 * CRM06 · Las sesiones de canales abiertos cambiadas desde el cursor «chat», con su historial, a la bandeja.
 * CRM09 · Primero lo nuevo (hacia delante desde «chat») y, si queda tiempo en `agotadoAtras`, lo viejo hacia atrás
 * desde «chat_atras» (de la más reciente a la más antigua), hasta que no quede nada. La primera vez, la ida empieza
 * ahora y la vuelta atrás desde ahora: lo que ya estaba copiado se vuelve a pasar sin duplicar (para marcar quién lo lleva).
 */
async function copiarChats(db: SupabaseClient, bx: Bitrix, cuenta: string, cursores: Cursores, agotado: () => boolean, agotadoAtras: () => boolean) {
  const r: ResumenChats = { sesiones: 0, mensajes_nuevos: 0, ficheros_nuevos: 0, sin_telefono: 0, cortada: false }
  if (!cursores.chat_atras) {
    const ahora = ahoraBitrix()
    cursores.chat = { desde: ahora }
    cursores.chat_atras = { hasta: ahora, terminado: false }
  }
  // Ida: lo que ha cambiado desde la última pasada.
  const desde = cursores.chat?.desde ?? null
  let visto = desde
  let start: number | null = 0
  while (start !== null) {
    if (agotado()) { r.cortada = true; break }
    const p = peticionDeSesiones(desde, start)
    const pag = await bx.leer(p.metodo, p.cuerpo)
    for (const a of filasDe(pag)) {
      if (agotado()) { r.cortada = true; break }
      const c = await guardarSesion(db, bx, cuenta, a, r)
      visto = cursorNuevo(visto, [c.modificado])
    }
    if (r.cortada) break
    start = siguiente(pag)
  }
  cursores.chat = { desde: visto }
  // WAF1 · Los ficheros de antes: las sesiones ya copiadas se vuelven a leer hacia atrás hasta el día desde el que se guarda en Drive.
  // Va antes que la vuelta atrás de las conversaciones, que es larga y no le dejaba tiempo (02/01: ningún fichero en media hora).
  // Si ese día cambia a uno anterior, se empieza otra vez; lo ya apuntado no se repite.
  const suelo = r.cortada ? null : await rpc<string | null>(db, '_conta_drive_whatsapp_desde', { p_cuenta: cuenta })
  const antes = cursores.ficheros
  if (suelo && !(antes?.terminado && antes.desde && Date.parse(antes.desde) <= Date.parse(suelo))) {
    const sigue = !!antes?.hasta && !antes.terminado && antes.desde === suelo
    const hasta0 = sigue ? antes!.hasta! : ahoraBitrix()
    let hasta = hasta0, terminado = false
    start = 0
    while (start !== null && !terminado && !r.cortada) {
      if (agotadoAtras()) { r.cortada = true; break }
      const p = peticionDeSesionesAtras(hasta0, start)
      const pag = await bx.leer(p.metodo, p.cuerpo)
      for (const a of filasDe(pag)) {
        if (agotadoAtras()) { r.cortada = true; break }
        const modificado = chatDeSesion(a).modificado
        // Una sesión que no ha cambiado desde ese día no tiene mensajes de después.
        if (modificado && Date.parse(modificado) < Date.parse(suelo)) { terminado = true; break }
        await guardarSesion(db, bx, cuenta, a, r)
        hasta = cursorAtras(hasta, [modificado])
      }
      if (r.cortada || terminado) break
      start = siguiente(pag)
      if (start === null) terminado = true
    }
    cursores.ficheros = { desde: suelo, hasta, terminado }
  }
  // Vuelta atrás: lo viejo, de lo más reciente a lo más antiguo.
  const atras = cursores.chat_atras
  if (!r.cortada && atras && !atras.terminado && atras.hasta) {
    const hasta0 = atras.hasta
    let hasta = hasta0
    let terminado = false
    start = 0
    while (start !== null) {
      if (agotadoAtras()) { r.cortada = true; break }
      const p = peticionDeSesionesAtras(hasta0, start)
      const pag = await bx.leer(p.metodo, p.cuerpo)
      const filas = filasDe(pag)
      for (const a of filas) {
        if (agotadoAtras()) { r.cortada = true; break }
        const c = await guardarSesion(db, bx, cuenta, a, r)
        hasta = cursorAtras(hasta, [c.modificado])
      }
      if (r.cortada) break
      start = siguiente(pag)
      if (start === null) terminado = true
    }
    cursores.chat_atras = { hasta, terminado }
    r.atras_hasta = hasta; r.atras_terminado = terminado
  }
  return r
}

/**
 * CRM07 · Las líneas de producto de las negociaciones que no se han mirado desde su último cambio
 * (conta_crm_bitrix_productos_pendientes), de 50 en 50. Si el portal no acepta varias negociaciones en el filtro,
 * se piden de una en una.
 */
async function copiarProductos(db: SupabaseClient, bx: Bitrix, cuenta: string, agotado: () => boolean) {
  const r = { negociaciones: 0, lineas: 0, de_una_en_una: false, cortada: false }
  for (let vuelta = 0; vuelta < 200; vuelta++) {
    if (agotado()) { r.cortada = true; break }
    const pend = await rpc<{ id: string; huella: string }[]>(db, 'conta_crm_bitrix_productos_pendientes', { p_cuenta: cuenta, p_max: 50 })
    if (!pend?.length) break
    const ids = pend.map((p) => p.id)
    let lineas: Record<string, unknown>[] = []
    if (!r.de_una_en_una) {
      try {
        let start: number | null = 0
        while (start !== null) { const p = peticionDeProductos(ids, start); const pag = await bx.leer(p.metodo, p.cuerpo); lineas.push(...filasDe(pag)); start = siguiente(pag) }
        if (!lineasDeLasPedidas(ids, lineas)) r.de_una_en_una = true
      } catch (e) { if (sinPermiso(e)) throw e; r.de_una_en_una = true }
    }
    if (r.de_una_en_una) {
      lineas = []
      for (const id of ids) {
        if (agotado()) { r.cortada = true; break }
        let start: number | null = 0
        while (start !== null) { const p = peticionDeProductosDeUna(id, start); const pag = await bx.leer(p.metodo, p.cuerpo); lineas.push(...filasDe(pag)); start = siguiente(pag) }
      }
      if (r.cortada) break
    }
    const filas = productosPorNegociacion(pend, lineas)
    await rpc(db, 'conta_crm_bitrix_guardar_dato', { p_cuenta: cuenta, p_tipo: 'productos', p_filas: filas })
    r.negociaciones += filas.length; r.lineas += lineas.length
  }
  return r
}

/**
 * CRM08 · Baja al bucket privado conta-crm las fotos que la base dice pendientes (conta_crm_bitrix_fotos_pendientes:
 * dirección nueva o cambiada), como mucho FOTOS_POR_PASADA. Solo https a una máquina con nombre
 * (copia.ts · fotoDeFiar, ya filtradas al guardar). Una que falla se apunta en avisos y no se vuelve a intentar hasta el día siguiente (foto_fallo_at).
 */
async function bajarFotos(db: SupabaseClient, cuenta: string, avisos: string[], agotado: () => boolean) {
  const r = { bajadas: 0, fallidas: 0 }
  try {
    const pend = await rpc<{ bitrix_id: string; foto: string }[]>(db, 'conta_crm_bitrix_fotos_pendientes', { p_cuenta: cuenta, p_max: FOTOS_POR_PASADA })
    for (const p of pend ?? []) {
      if (agotado()) break
      try {
        const resp = await fetch(p.foto, { redirect: 'follow' })
        if (!resp.ok) throw new Error(`el portal ha contestado ${resp.status}`)
        const bytes = new Uint8Array(await resp.arrayBuffer())
        if (bytes.length > FOTO_MAX_BYTES) throw new Error(`pesa ${Math.round(bytes.length / 1024)} KB (el tope es ${FOTO_MAX_BYTES / 1024 / 1024} MB)`)
        const tipo = resp.headers.get('content-type')
        const ruta = rutaDeFoto(cuenta, p.bitrix_id, p.foto, tipo)
        if (!ruta) throw new Error(`no es una imagen que se acepte (${tipo ?? 'sin tipo'})`)
        const { error } = await db.storage.from('conta-crm').upload(ruta, bytes, { contentType: tipo ?? undefined, upsert: true })
        if (error) throw new Error(`no se ha podido guardar: ${error.message}`)
        await rpc(db, 'conta_crm_bitrix_foto_guardada', { p_cuenta: cuenta, p_bitrix_id: p.bitrix_id, p_foto: p.foto, p_ruta: ruta })
        r.bajadas++
      } catch (e) {
        r.fallidas++
        avisos.push(`foto del usuario ${p.bitrix_id} de Bitrix24: ${mensaje(e)}`)
        await rpc(db, 'conta_crm_bitrix_foto_guardada', { p_cuenta: cuenta, p_bitrix_id: p.bitrix_id, p_foto: p.foto, p_ruta: null }).catch(() => null)
      }
    }
  } catch (e) { avisos.push(`fotos del equipo: ${mensaje(e)}`) }
  return r
}

/**
 * BCOP · Lo que se ha borrado en Bitrix24. La copia avanza por fecha de cambio, y una ficha borrada no cambia: hay que
 * repasar los números. De 50 en 50: lo que la copia tiene en ese tramo y Bitrix24 no, se pregunta otra vez por su número
 * antes de darlo por borrado. Si de un tipo faltan demasiadas de golpe, no se toca y se dice. Aquí no se borra nada: la
 * ficha se queda en Sumied con la marca de que en Bitrix24 ya no está.
 */
async function buscarBorradas(db: SupabaseClient, bx: Bitrix, cuenta: string, fuentes: Fuente[], cursores: Cursores, agotado: () => boolean) {
  const v = vueltaDe(cursores.borradas)
  const r: { marcadas: number; vuelven: number; repasadas: number; hecha_at: string | null; avisos: string[] } = { marcadas: 0, vuelven: 0, repasadas: 0, hecha_at: v.hecha_at, avisos: [] }
  if (!tocaBuscarBorradas(v)) return r
  let i = Math.max(0, fuentes.findIndex((f) => f.tipo === v.tipo))
  let desde = fuentes[i]?.tipo === v.tipo ? v.desde : 0
  let cortada = false
  for (; i < fuentes.length && !cortada; i++, desde = 0) {
    const f = fuentes[i]
    try {
      if (agotado()) { cortada = true; break }
      const p0 = peticionDeNumeros(f, { desde: 0 }, 0)
      const total = Number((await bx.leer(p0.metodo, p0.cuerpo)).total ?? NaN)
      const tenemos = await rpc<number>(db, 'conta_crm_bitrix_vivas', { p_cuenta: cuenta, p_tipo: f.tipo })
      if (!Number.isFinite(total) || faltanDemasiadas(tenemos, total)) {
        r.avisos.push(`${f.nombrePlural}: la copia tiene ${tenemos} y Bitrix24 enseña ${Number.isFinite(total) ? total : 'un número que no se entiende'}. Son demasiadas para darlas por borradas: puede que la clave haya dejado de verlas.`)
        continue
      }
      for (;;) {
        if (agotado()) { cortada = true; break }
        const p = peticionDeNumeros(f, { desde }, -1)
        const ids = numerosDe(f, await bx.leer(p.metodo, p.cuerpo))
        // Si el portal no hace caso del filtro o del orden, se deja: no se da nada por borrado con una lista que no se entiende.
        if (ids.some((x, k) => Number(x) <= (k ? Number(ids[k - 1]) : desde))) { r.avisos.push(`${f.nombrePlural}: Bitrix24 no devuelve los números en orden, no se busca lo borrado.`); break }
        const hasta = ids.length < 50 ? null : Number(ids[ids.length - 1])
        const g = await rpc<{ faltan: string[]; vuelven: number }>(db, 'conta_crm_bitrix_faltan', { p_cuenta: cuenta, p_tipo: f.tipo, p_desde: desde, p_hasta: hasta, p_ids: ids })
        r.repasadas += ids.length; r.vuelven += g.vuelven
        for (let k = 0; k < g.faltan.length; k += 50) {
          const trozo = g.faltan.slice(k, k + 50)
          const c = peticionDeNumeros(f, { ids: trozo }, -1)
          const estan = numerosDe(f, await bx.leer(c.metodo, c.cuerpo))
          if (estan.some((x) => !trozo.includes(x))) throw new Error(`${f.nombrePlural}: Bitrix24 no filtra por número, no se da nada por borrado.`)
          const fuera = trozo.filter((x) => !estan.includes(x))
          if (fuera.length) await rpc(db, 'conta_crm_bitrix_guardar', { p_cuenta: cuenta, p_tipo: f.tipo, p_filas: fuera.map((id) => ({ id, borrado: true })) })
          r.marcadas += fuera.length
        }
        if (hasta === null) break
        desde = hasta
      }
      if (cortada) break
    } catch (e) { r.avisos.push(`${f.nombrePlural}: ${mensaje(e)}`) }
  }
  if (!cortada) r.hecha_at = new Date().toISOString()
  ;(cursores as Record<string, unknown>).borradas = { tipo: cortada ? fuentes[i].tipo : null, desde: cortada ? desde : 0, hecha_at: r.hecha_at }
  return r
}

/**
 * BCOP · Los comentarios de las fichas, a su actividad: 50 fichas por petición. Primero las que han cambiado, luego las
 * que nunca se han mirado y luego las de hace más de 6 horas (conta_crm_bitrix_comentarios_pendientes).
 */
async function copiarComentarios(db: SupabaseClient, bx: Bitrix, cuenta: string, agotado: () => boolean) {
  const r = { fichas: 0, nuevos: 0, quedan: 0, sin_mirar: 0, avisos: [] as string[] }
  if (agotado()) return null
  const pend = await rpc<{ quedan: number; sin_mirar: number; fichas: { ficha: string; ultimo: number }[] }>(db, 'conta_crm_bitrix_comentarios_pendientes', { p_cuenta: cuenta, p_max: 1000 })
  r.quedan = pend.quedan; r.sin_mirar = pend.sin_mirar
  const fallos = new Set<string>()
  for (let k = 0; k < pend.fichas.length && !agotado(); k += FICHAS_POR_LOTE) {
    let faltan = pend.fichas.slice(k, k + FICHAS_POR_LOTE)
    const van = new Map<string, Comentario[]>(faltan.map((f) => [f.ficha, []]))
    // De una ficha con más de 50, se sigue hasta lo que ya estaba. Tope: 2.000 comentarios por ficha.
    for (let start = 0; faltan.length && start < 2000; start += 50) {
      const res = await bx.varias(Object.fromEntries(faltan.map((f, n) => [`f${n}`, peticionDeComentarios(f.ficha, start)])))
      faltan = faltan.filter((f, n) => {
        const x = res[`f${n}`]
        if (x.error || !Array.isArray(x.result)) { van.delete(f.ficha); fallos.add(x.error ?? 'respuesta que no se entiende'); return false }
        van.get(f.ficha)!.push(...comentariosDe(x.result).filter((c) => Number(c.id) > f.ultimo))
        return quedanComentarios(x.result, x.next !== undefined, f.ultimo)
      })
    }
    if (!van.size) break
    r.nuevos += await rpc<number>(db, 'conta_crm_bitrix_comentarios_guardar', { p_cuenta: cuenta, p_filas: [...van].map(([ficha, comentarios]) => ({ ficha, comentarios })) })
    r.fichas += van.size
  }
  r.quedan = Math.max(0, r.quedan - r.fichas)
  r.avisos = [...fallos].slice(0, 5)
  return r
}

async function pasada(db: SupabaseClient, cuenta: string) {
  const inicio = Date.now()
  const empezar = await rpc<{ cursores: Cursores } | null>(db, 'conta_crm_bitrix_empezar', { p_cuenta: cuenta, p_minutos: 4 })
  if (!empezar) return { ok: true, frase: 'La copia está apagada o ya hay una pasada en marcha.' }
  const cursores = { ...empezar.cursores }
  const resumen: Record<string, unknown> = {}
  let alDia = true
  const avisos: string[] = []
  let fallo: string | null = null
  let bx: Bitrix | null = null
  try {
    const { data: sec, error } = await db.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: 'bitrix24' })
    if (error) throw new Error(`conta_crm_secreto: ${error.message}`)
    const c = (Array.isArray(sec) ? sec[0] : sec) as { entorno: Entorno; url: string; mapa: unknown } | null
    if (!c?.url) throw new Error('Esta cuenta no tiene Bitrix24 conectado.')
    const puede = await puedeLeer(db, cuenta, c.entorno)
    if (!puede.lee) throw new Error(puede.porque)
    const portal = portalDe(c.url)
    if (!portal) throw new Error('La dirección guardada de Bitrix24 no es la de un webhook entrante.')
    const { data: con } = await db.from('conta_crm').select('mapa_contactos').eq('account_id', cuenta).eq('crm', 'bitrix24').maybeSingle()
    const nifDe: Record<string, string | null> = { company: campoNifDelMapa(c.mapa), contact: campoNifDelMapa(con?.mapa_contactos) }
    bx = new Bitrix(c.url)

    const fuentes = await leerEstructura(db, bx, cuenta, avisos, portal)
    const definiciones: Record<string, unknown>[] = []
    for (const f of fuentes) {
      if (Date.now() - inicio > PRESUPUESTO_MS) { alDia = false; break }
      try {
        const campos = f.clasica
          ? (await bx.leer(`crm.${f.tipo}.fields` as MetodoDeLectura)).result as Record<string, { type?: string; title?: string; formLabel?: string; listLabel?: string }>
          : ((await bx.leer('crm.item.fields', { entityTypeId: f.entityTypeId })).result as { fields?: Record<string, { type?: string; title?: string }> })?.fields ?? {}
        const { select, fuera } = camposQueSePiden(campos)
        definiciones.push({ id: f.tipo, n: {}, datos: camposParaGuardar(campos) })
        // Desde el cursor (incluido), en orden de modificación: lo visto hasta donde se llegue avanza el cursor.
        const desde = cursores[f.tipo]?.desde ?? null
        let visto = desde
        let start: number | null = 0
        const cuenta_ = { leidas: 0, nuevas: 0, cambiadas: 0, sin_pedir: fuera.length }
        while (start !== null) {
          if (Date.now() - inicio > PRESUPUESTO_MS) { alDia = false; break }
          const p = peticionDeCambios(f, select, desde, start)
          const r = await bx.leer(p.metodo, p.cuerpo)
          const filas = filasDe(r).map((x) => normalizar(f, x, portal, nifDe[f.tipo] ?? null))
          if (filas.length) {
            const g = await rpc<{ nuevas: number; cambiadas: number }>(db, 'conta_crm_bitrix_guardar', { p_cuenta: cuenta, p_tipo: f.tipo, p_filas: filas })
            cuenta_.leidas += filas.length; cuenta_.nuevas += g.nuevas; cuenta_.cambiadas += g.cambiadas
          }
          visto = cursorNuevo(visto, filas.map((x) => x.modificado))
          start = siguiente(r)
        }
        cursores[f.tipo] = { desde: visto }
        resumen[f.tipo] = cuenta_
      } catch (e) {
        if (!sinPermiso(e)) throw e
        avisos.push(`${f.nombrePlural}: la clave de Bitrix24 no tiene permiso (${mensaje(e)})`)
      }
    }
    if (definiciones.length) await rpc(db, 'conta_crm_bitrix_guardar_dato', { p_cuenta: cuenta, p_tipo: 'campos', p_filas: definiciones })
    resumen.proyectado = await rpc(db, 'conta_crm_bitrix_proyectar', { p_cuenta: cuenta, p_max: 5000 })
    if ((resumen.proyectado as { quedan?: number })?.quedan) alDia = false

    // CRM06 · Las conversaciones de WhatsApp de los canales abiertos, después de las fichas (para pegarlas a la suya).
    // CRM09 · Antes que las líneas de producto: lo nuevo siempre; lo viejo, hacia atrás, con el tiempo que quede.
    try {
      const empiezan = Date.now()
      resumen.chats = await copiarChats(db, bx, cuenta, cursores,
        () => Date.now() - inicio > PRESUPUESTO_MS + CHATS_EXTRA_MS,
        () => Date.now() - inicio > PRESUPUESTO_MS + CHATS_EXTRA_MS || Date.now() - empiezan > CHATS_ATRAS_MS)
      const ch = resumen.chats as { cortada?: boolean; atras_terminado?: boolean }
      if (ch.cortada || ch.atras_terminado === false) alDia = false
    } catch (e) {
      if (!sinPermiso(e)) throw e
      avisos.push(`conversaciones de WhatsApp (canales abiertos): la clave de Bitrix24 no tiene permiso (${mensaje(e)})`)
    }

    // CRM07 · Las líneas de producto de las negociaciones nuevas o cambiadas (el servicio que se cobra).
    try {
      resumen.productos = await copiarProductos(db, bx, cuenta, () => Date.now() - inicio > PRESUPUESTO_MS + PRODUCTOS_EXTRA_MS)
      if ((resumen.productos as { cortada?: boolean }).cortada) alDia = false
    } catch (e) {
      if (!sinPermiso(e)) throw e
      avisos.push(`líneas de producto de las negociaciones: la clave de Bitrix24 no tiene permiso (${mensaje(e)})`)
    }

    // BCOP · Lo borrado y los comentarios, con el tiempo que quede. Un fallo aquí se dice y no para la copia.
    const conTiempo = (ms: number) => { const t0 = Date.now(); return () => Date.now() - t0 > ms || Date.now() - inicio > PRESUPUESTO_MS + PRODUCTOS_EXTRA_MS - 5000 }
    try { resumen.borradas = await buscarBorradas(db, bx, cuenta, fuentes, cursores, conTiempo(BORRADAS_MS)) } catch (e) { resumen.borradas = { avisos: [mensaje(e)] } }
    try { resumen.comentarios = await copiarComentarios(db, bx, cuenta, conTiempo(COMENTARIOS_MS)) } catch (e) { resumen.comentarios = { avisos: [mensaje(e)] } }

    // CRM08 · Las fotos del equipo nuevas o cambiadas. Nunca para la copia: lo que falla se dice en avisos.
    resumen.fotos = await bajarFotos(db, cuenta, avisos, () => Date.now() - inicio > PRESUPUESTO_MS + PRODUCTOS_EXTRA_MS + FOTOS_EXTRA_MS)
  } catch (e) {
    fallo = e instanceof Error ? e.message : String(e)
    alDia = false
  }
  if (avisos.length) resumen.avisos = avisos
  resumen.peticiones = bx?.peticiones ?? 0
  resumen.segundos = Math.round((Date.now() - inicio) / 1000)
  await rpc(db, 'conta_crm_bitrix_terminar', { p_cuenta: cuenta, p_cursores: cursores, p_resumen: resumen, p_error: fallo, p_al_dia: alDia })
  return { ok: !fallo, al_dia: alDia, resumen, error: fallo }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'usa POST' })
  if (!CRON || req.headers.get('x-cron-secret') !== CRON) return json(401, { error: 'No.' })
  const body = await req.json().catch(() => ({})) as { accion?: string; cuenta?: string }
  if (body.accion !== 'pasada' || !body.cuenta) return json(400, { error: 'accion: pasada, con cuenta.' })
  const db = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } })
  try { return json(200, await pasada(db, body.cuenta)) } catch (e) { return json(500, { ok: false, texto: e instanceof Error ? e.message : String(e) }) }
})
