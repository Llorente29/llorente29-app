// supabase/functions/conta-crm-bitrix-copia/index.ts
//
// CRM05 · La copia de todo Bitrix24 en el CRM de Sumied, siempre al día (encargo 4, paso 1). verify_jwt = false;
// solo con x-cron-secret: la despiertan pg_cron cada 5 minutos y «Ponerse al día ahora» (conta_crm_bitrix_ahora).
//
//   { accion: 'pasada', cuenta } — coge la cuenta (conta_crm_bitrix_empezar), lee de Bitrix24 los tipos de ficha,
//   embudos, etapas y usuarios, y de cada tipo lo cambiado desde su cursor (de 50 en 50, una petición cada 500 ms,
//   como mucho ~100 s por pasada: la carga inicial se reparte en varias), lo guarda en el crudo, lo proyecta al núcleo
//   y suelta la cuenta con los cursores nuevos (conta_crm_bitrix_terminar).
//
// SOLO LEE Bitrix24 (copia.ts · METODOS_DE_LECTURA). Usa la dirección del webhook ENTRANTE de la conexión (url_ref);
// la dirección para escribir de la conexión no se toca. Una cuenta de demo solo lee el Bitrix24 de pruebas (salida.ts · puerta).

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { puedeLeer, type Entorno } from '../conta-bitrix-leer/salida.ts'
import { portalDe } from '../conta-bitrix-leer/lectura.ts'
import {
  FUENTES_FIJAS, METODOS_DE_LECTURA, camposQueSePiden, campoNifDelMapa, cierreDe, cursorNuevo, etapaDe, filasDe, fuenteDeProceso,
  normalizar, peticionDeCambios, siguiente, type Fuente, type MetodoDeLectura,
} from './copia.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON = Deno.env.get('CRON_SECRET') ?? ''
const ESPERA_MS = 500
const PRESUPUESTO_MS = 100_000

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

/** Tipos de ficha, embudos, etapas y usuarios. Devuelve las fuentes a leer. */
async function leerEstructura(db: SupabaseClient, bx: Bitrix, cuenta: string): Promise<Fuente[]> {
  const tipos = (await bx.leer('crm.type.list')).result as { types?: { entityTypeId: number; title?: string }[] } | undefined
  const fuentes = [...FUENTES_FIJAS, ...(tipos?.types ?? []).map(fuenteDeProceso)]
  await rpc(db, 'conta_crm_bitrix_guardar', { p_cuenta: cuenta, p_tipo: 'tipo', p_filas: fuentes.map((f) => ({
    id: f.tipo, n: { nombre: f.nombre, nombre_plural: f.nombrePlural, orden: f.orden }, datos: { entityTypeId: f.entityTypeId } })) })

  const categorias: Record<string, unknown>[] = [{ id: 'lead:0', n: { tipo: 'lead', nombre: 'Prospectos', orden: 0 }, datos: {} }]
  for (const f of fuentes.filter((x) => x.conEmbudo && x.tipo !== 'lead')) {
    const r = (await bx.leer('crm.category.list', { entityTypeId: f.entityTypeId })).result as { categories?: { id: number; name?: string; sort?: number }[] } | undefined
    for (const c of r?.categories ?? []) categorias.push({ id: `${f.tipo}:${c.id}`, n: { tipo: f.tipo, nombre: c.name ?? '', orden: c.sort ?? 0 }, datos: c })
  }
  await rpc(db, 'conta_crm_bitrix_guardar', { p_cuenta: cuenta, p_tipo: 'categoria', p_filas: categorias })

  const estados = await bx.todas('crm.status.list', { order: { SORT: 'ASC' } })
  const etapas = estados.flatMap((s) => {
    const de = etapaDe(String(s.ENTITY_ID ?? ''))
    if (!de) return []
    return [{ id: `${de.tipo}:${String(s.STATUS_ID)}`, n: { tipo: de.tipo, categoria: de.categoria, nombre: String(s.NAME ?? ''), orden: Number(s.SORT ?? 0), cierre: cierreDe(s.SEMANTICS) }, datos: s }]
  })
  await rpc(db, 'conta_crm_bitrix_guardar', { p_cuenta: cuenta, p_tipo: 'etapa', p_filas: etapas })

  // Los usuarios (nombre y correo de cada trabajador): si el webhook no tiene permiso de usuarios, se sigue sin ellos.
  try {
    const us = await bx.todas('user.get', {})
    await rpc(db, 'conta_crm_bitrix_usuarios', { p_cuenta: cuenta, p_usuarios: us.map((u) => ({
      id: String(u.ID), nombre: [u.NAME, u.LAST_NAME].filter(Boolean).join(' '), correo: u.EMAIL ?? null, activo: u.ACTIVE !== false })) })
  } catch (e) {
    console.log('CRM05 · usuarios de Bitrix24 sin leer:', e instanceof Error ? e.message : e)
  }
  return fuentes
}

async function pasada(db: SupabaseClient, cuenta: string) {
  const inicio = Date.now()
  const empezar = await rpc<{ cursores: Record<string, { desde?: string | null }> } | null>(db, 'conta_crm_bitrix_empezar', { p_cuenta: cuenta, p_minutos: 4 })
  if (!empezar) return { ok: true, frase: 'La copia está apagada o ya hay una pasada en marcha.' }
  const cursores = { ...empezar.cursores }
  const resumen: Record<string, unknown> = {}
  let alDia = true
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

    const fuentes = await leerEstructura(db, bx, cuenta)
    for (const f of fuentes) {
      if (Date.now() - inicio > PRESUPUESTO_MS) { alDia = false; break }
      const campos = f.clasica
        ? (await bx.leer(`crm.${f.tipo}.fields` as MetodoDeLectura)).result as Record<string, { type?: string; title?: string; formLabel?: string; listLabel?: string }>
        : ((await bx.leer('crm.item.fields', { entityTypeId: f.entityTypeId })).result as { fields?: Record<string, { type?: string; title?: string }> })?.fields ?? {}
      const { select, fuera } = camposQueSePiden(campos)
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
    }
    resumen.proyectado = await rpc(db, 'conta_crm_bitrix_proyectar', { p_cuenta: cuenta, p_max: 5000 })
    if ((resumen.proyectado as { quedan?: number })?.quedan) alDia = false
  } catch (e) {
    fallo = e instanceof Error ? e.message : String(e)
    alDia = false
  }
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
