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
//
// SOLO LEE Bitrix24 (copia.ts · METODOS_DE_LECTURA). Usa la dirección del webhook ENTRANTE de la conexión (url_ref);
// la dirección para escribir de la conexión no se toca. Una cuenta de demo solo lee el Bitrix24 de pruebas (salida.ts · puerta).

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { puedeLeer, type Entorno } from '../conta-bitrix-leer/salida.ts'
import { portalDe } from '../conta-bitrix-leer/lectura.ts'
import {
  FUENTES_FIJAS, METODOS_DE_LECTURA, camposQueSePiden, campoNifDelMapa, cierreDe, cursorNuevo, etapaDe, filasDe, fuenteDeProceso,
  normalizar, peticionDeCambios, peticionDeSesiones, peticionDeSesionesAtras, ahoraBitrix, cursorAtras, chatDeSesion, mensajesDeHistorial, procesosDeEstados, categoriasDeEtapas, siguiente,
  peticionDeProductos, peticionDeProductosDeUna, productosPorNegociacion, lineasDeLasPedidas, camposParaGuardar, type Fuente, type MetodoDeLectura,
  personaDeBitrix, departamentoDeBitrix, rutaDeFoto, FOTO_MAX_BYTES,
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

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

class Bitrix {
  peticiones = 0
  constructor(private url: string) {}
  async leer(metodo: MetodoDeLectura, cuerpo: Record<string, unknown> = {}): Promise<{ result?: unknown; next?: unknown }> {
    if (!(METODOS_DE_LECTURA as readonly string[]).includes(metodo)) throw new Error(`${metodo} no es de lectura: no se llama.`)
    if (this.peticiones > 0) await esperar(ESPERA_MS)
    this.peticiones++
    const r = await fetch(`${this.url.trim().replace(/\/?$/, '/')}${metodo}.json`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
    })
    const d = await r.json().catch(() => null) as { result?: unknown; next?: unknown; error?: string; error_description?: string } | null
    if (r.status === 503 || d?.error === 'QUERY_LIMIT_EXCEEDED') { await esperar(2000); return this.leer(metodo, cuerpo) }
    if (d?.error) throw new Error(`Bitrix24 (${metodo}) ha contestado «${d.error}»${d.error_description ? `: ${d.error_description}` : ''}.`)
    if (!r.ok || !d) throw new Error(`Bitrix24 (${metodo}) ha contestado ${r.status}.`)
    return d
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
type ResumenChats = { sesiones: number; mensajes_nuevos: number; sin_telefono: number; cortada: boolean; atras_hasta?: string | null; atras_terminado?: boolean }

/** Una sesión de canal abierto → su historial, guardado en la bandeja con quién la lleva en Bitrix24. */
async function guardarSesion(db: SupabaseClient, bx: Bitrix, cuenta: string, a: Record<string, unknown>, r: ResumenChats) {
  const c = chatDeSesion(a)
  if (!c.sesion) return c
  const d = (await bx.leer('imopenlines.dialog.get', { SESSION_ID: c.sesion })).result as { id?: number | string; chat_id?: number | string } | undefined
  const chat = d?.id ?? d?.chat_id
  if (chat) {
    const h = await bx.leer('imopenlines.session.history.get', { CHAT_ID: chat, SESSION_ID: c.sesion })
    const g = await rpc<{ guardados: number; porque?: string }>(db, 'conta_crm_bitrix_chat_guardar', {
      p_cuenta: cuenta, p_chat: { contacto: c.contacto, nombre: c.nombre, ficha: c.ficha, responsable_id: c.responsable }, p_mensajes: mensajesDeHistorial(h) })
    r.sesiones++; r.mensajes_nuevos += g.guardados; if (g.porque) r.sin_telefono++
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
  const r: ResumenChats = { sesiones: 0, mensajes_nuevos: 0, sin_telefono: 0, cortada: false }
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
 * dirección nueva o cambiada), como mucho FOTOS_POR_PASADA. Solo direcciones del portal o de la nube de Bitrix24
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
