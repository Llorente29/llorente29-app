// supabase/functions/conta-bitrix-leer/index.ts
//
// G01 · Tarea 3 (06/11/2026) · Leer el Bitrix24 de una cuenta (uno para todos
// sus emisores). SOLO LEE Bitrix24: crm.company.fields y crm.company.list.
//
//   · { accion: 'conectar', cuenta, entorno, url } — una persona
//     (administradora o encargada) pega una vez la dirección del webhook
//     entrante (Bitrix24 › Aplicaciones › Webhooks › Webhook entrante, con
//     permiso de CRM). Se miden los campos del portal (crm.company.fields),
//     se propone el mapa con lo medido (mapa.ts · proponerMapa) y se guarda
//     la dirección en Vault. Después, la primera lectura.
//   · { accion: 'leer', cuenta } — «Leer ahora» o la lectura de cada noche
//     (x-cron-secret). Al acabar, lanza la lectura de cada cuenta de
//     GoCardless de la cuenta, que casa con lo recién leído.
//   · G01b · { accion: 'ensayo_union', cuenta } — «Ver qué se va a unir (PDF)»:
//     lee Bitrix24 y devuelve al navegador de quien está dentro de la cuenta
//     lo que haría la unión (clientes.ts). No escribe nada ni lo registra.
//
//   · BTAR · { accion: 'clave_tareas', cuenta, url } — una persona pega el
//     webhook aparte para leer las tareas (de un administrador de Bitrix24,
//     con task, im y disk). Se comprueba y se guarda en Vault, aparte.
//   · CHAT433 · chat_leer (con la clave de servicio): copia el chat 433 (altas y bajas), solo para el servicio (chat.ts).
//   · tarea_traer (BTAR, con la clave de servicio): trae una tarea de Bitrix24 como tarea de Sumied (traerTarea.ts).
//
// La cuenta de demostración solo lee el Bitrix24 de pruebas (salida.ts).

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { MAPA_QBO, proponerMapa, type MapaBitrix } from './mapa.ts'
import { fraseDeBitrix, fraseDelReparto, leerContactos, leerFichas, leerParaRecuento, medirCampos, portalDe, repartoDe } from './lectura.ts'
import { ensayoDeUnion, nifComoLaBase } from '../_shared/crm/clientes.ts'
import { claveDeFicha } from '../_shared/crm/ficha.ts'
import { fichasDeClientes, guardarLectura, type LecturaDelCrm } from '../_shared/crm/leer.ts'
import type { MapaContactos } from './contactosClientes.ts'

/** G01c · Este adaptador es el de Bitrix24: su CRM en conta_crm. */
const CRM = 'bitrix24'
import { gruposValidos } from './recuento.ts'
import { contarCertificados, contarTramo, permisosDeTareas, porQueNoVale, porQueNoValeParaDirectos } from './recuentoTareas.ts'
import { BYTES_MAX, contarAbiertas, dondeSeBaja, embudoDe, duenoDeLaClave, leerTarea, rutaDe, tareasSinTerminar, tipoDe } from './traerTarea.ts'
import { revisarClave } from './clave.ts'
import { puedeLeer, type Entorno } from './salida.ts'
import { CHAT, CUENTA_DEL_CHAT, RELEIDOS, leerChat, type Mensaje } from './chat.ts'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** G01c · Los clientes de GoCardless ya leídos en Sumied (NIF y correo): una señal de cliente de los contactos. Se usan dentro: no salen. */
async function gocardlessDe(db: SupabaseClient, cuenta: string) {
  const gocardless = { nifs: new Set<string>(), correos: new Set<string>() }
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await db.from('conta_gc_cliente').select('nif, correo').eq('account_id', cuenta).order('gc_id').range(desde, desde + 999)
    if (error) throw new Error(`No se han podido leer los clientes de GoCardless: ${error.message}`)
    for (const g of (data ?? []) as { nif: string | null; correo: string | null }[]) {
      const n = nifComoLaBase(g.nif)
      if (n) gocardless.nifs.add(n)
      if (g.correo?.trim()) gocardless.correos.add(g.correo.trim().toLowerCase())
    }
    if ((data ?? []).length < 1000) break
  }
  return gocardless
}

/**
 * G01c · De la conexión con Bitrix24 en conta_crm: el mapa de contactos
 * guardado (confirmado o no) y la unión aplicada. La unión se lee de su
 * columna, no del mapa: confirmar el mapa la quitaba (07/11, 20:05 UTC).
 */
async function deLaConexion(db: SupabaseClient, cuenta: string): Promise<{ mapaContactos: MapaContactos | null; unionAplicada: boolean }> {
  const { data, error } = await db.from('conta_crm').select('mapa_contactos, union_aplicada').eq('account_id', cuenta).eq('crm', CRM).maybeSingle()
  if (error) throw new Error(`No se ha podido leer la conexión con el CRM: ${error.message}`)
  const d = data as { mapa_contactos?: MapaContactos | null; union_aplicada?: unknown } | null
  return { mapaContactos: d?.mapa_contactos ?? null, unionAplicada: !!d?.union_aplicada }
}

/** G01c · Lo que lee el adaptador de Bitrix24: las empresas y los contactos, a fichas neutras. */
async function leerDeBitrix(db: SupabaseClient, cuenta: string, url: string, mapa: MapaBitrix) {
  const { fichas, bloqueados } = await leerFichas(fetch, url, mapa, esperar)
  const { mapaContactos: guardado, unionAplicada } = await deLaConexion(db, cuenta)
  const c = await leerContactos(fetch, url, guardado, esperar, await gocardlessDe(db, cuenta))
  const lectura: LecturaDelCrm = { crm: CRM, empresas: fichas, unir: unionAplicada,
    contactos: c.mapa ? { contactos: c.contactos, confirmado: !!guardado?.confirmado } : null }
  return { lectura, bloqueados, medidosContactos: c.medidos }
}

async function leer(db: SupabaseClient, cuenta: string, por: 'persona' | 'cada_noche' | 'conexion', quien: string | null) {
  const { data: sec, error: secErr } = await db.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: CRM })
  if (secErr) throw new Error(`No se ha podido leer la conexión: ${secErr.message}`)
  const s = (sec as { entorno: Entorno; url: string; mapa: MapaBitrix | null }[] | null)?.[0]
  if (!s?.url) throw new Error('Esta cuenta no tiene conectado Bitrix24.')
  const mapa = s.mapa ?? MAPA_QBO

  const { data: lect, error: lectErr } = await db.from('conta_gestoria_lectura')
    .insert({ account_id: cuenta, origen: 'crm', entorno: s.entorno, por, quien_name: quien }).select('id').single()
  if (lectErr) throw new Error(`No se ha podido apuntar la lectura: ${lectErr.message}`)
  const lectura = (lect as { id: string }).id
  const acabar = (campos: Record<string, unknown>) => db.from('conta_gestoria_lectura').update({ acabada_at: new Date().toISOString(), ...campos }).eq('id', lectura)

  const puerta = await puedeLeer(db, cuenta, s.entorno)
  if (!puerta.lee) { await acabar({ estado: 'no_lee', mensaje: puerta.porque }); return { frase: puerta.porque, lee: false } }
  try {
    // Lo propio de Bitrix24 (adaptador), y lo demás en el núcleo neutro (_shared/crm/leer.ts).
    const { lectura: leido, bloqueados, medidosContactos } = await leerDeBitrix(db, cuenta, s.url, mapa)
    const fichas = leido.empresas
    const g = await guardarLectura(db, cuenta, lectura, leido)
    const ahora = new Date().toISOString()
    const { error: eCrm } = await db.from('conta_crm').update({ ultima_lectura_at: ahora, empresas_leidas: fichas.length, campos_medidos_contactos: medidosContactos,
      ...(g.contactosLeidos ? { contactos_leidos: g.contactosLeidos } : {}), updated_at: ahora }).eq('account_id', cuenta).eq('crm', CRM)
    if (eCrm) throw new Error(`No se ha podido guardar lo leído de los contactos: ${eCrm.message}`)
    // G01b · Y cuántas quedan en cada situación, con NIF y con dirección (regla 8: la confirmación lleva contenido).
    const reparto = repartoDe(fichas)
    const partes = [fraseDeBitrix(fichas.length, g.suma, por === 'conexion'), fraseDelReparto(reparto, !!mapa.confirmado), ...g.frases]
    if (bloqueados.length) partes.push(`No se leen nunca (contraseñas, certificados o datos bancarios): ${bloqueados.join(', ')}.`)
    const frase = partes.join(' ')
    await acabar({ estado: 'bien', ...g.suma, mensaje: frase })
    const avisos = fichas.flatMap((f) => f.avisos.map((a) => `${f.idExterno}: ${a}`)).slice(0, 50)
    return { frase, lee: true, empresas: fichas.length, ...g.suma, juntados: g.juntados, activas: reparto.activo, reparto, union: leido.unir ? g.union : null,
      noGuardados: g.errores.length, confirmado: !!mapa.confirmado, contactos: g.contactosLeidos?.resumen ?? null, avisos }
  } catch (e) {
    await acabar({ estado: 'mal', mensaje: e instanceof Error ? e.message : String(e) })
    throw e
  }
}

/** Después de Bitrix24, cada cuenta de GoCardless de la cuenta (casa con lo recién leído). */
async function leerGocardlessDeLaCuenta(db: SupabaseClient, cuenta: string, supabaseUrl: string) {
  const secreto = Deno.env.get('CRON_SECRET') ?? ''
  if (!secreto) return
  const { data } = await db.from('conta_cobro_gocardless').select('company_id').eq('account_id', cuenta).not('token_ref', 'is', null)
  for (const g of (data ?? []) as { company_id: string }[]) {
    await fetch(`${supabaseUrl}/functions/v1/conta-gocardless-leer`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': secreto },
      body: JSON.stringify({ accion: 'leer', empresa: g.company_id }),
    }).catch((e) => console.error('[conta-bitrix-leer] no se ha podido lanzar la lectura de GoCardless:', e instanceof Error ? e.message : String(e)))
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Solo POST.' })
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  let cuerpo: Record<string, unknown> = {}
  try { cuerpo = await req.json() } catch { /* sin cuerpo */ }
  const cuenta = String(cuerpo.cuenta ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(cuenta)) return json(400, { error: 'Falta la cuenta.' })

  // G01b · El recuento de los campos dudosos (Julio, 07/11): solo con la clave de
  // servicio, desde el workflow «Recuento de campos de Bitrix24» lanzado a mano
  // desde main. Solo lee de Bitrix24 (la dirección sale de Vault aquí dentro y
  // no se devuelve) y no escribe nada: ni la lectura, ni las fichas. Devuelve
  // solo números.
  if (cuerpo.accion === 'recuento') {
    // La clave de servicio, en cualquiera de sus dos formatos (la antigua o la nueva sb_secret_…).
    const clave = revisarClave(req.headers.get('x-internal-key'), {
      antigua: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', nuevas: Deno.env.get('SUPABASE_SECRET_KEYS') ?? '',
    })
    if (!clave.vale) {
      console.error('[conta-bitrix-leer] recuento sin la clave de servicio:', clave.porque)
      return json(403, { error: `El recuento solo se lanza desde su workflow, con la clave de servicio: ${clave.porque}.` })
    }
    const grupos = gruposValidos(cuerpo.grupos)
    if (!grupos) return json(400, { error: 'Faltan los campos a contar: texto (por grupo), situacion y cuotas, con sus códigos de Bitrix24.' })
    try {
      const { data: sec, error: secErr } = await admin.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: CRM })
      if (secErr) throw new Error(`No se ha podido leer la conexión: ${secErr.message}`)
      const s = (sec as { entorno: Entorno; url: string; mapa: MapaBitrix | null }[] | null)?.[0]
      if (!s?.url) return json(400, { error: 'Esta cuenta no tiene conectado Bitrix24.' })
      const puerta = await puedeLeer(admin, cuenta, s.entorno)
      if (!puerta.lee) return json(400, { error: puerta.porque })
      // G01b · Para los repetidos, la situación como la dice el mapa confirmado (si lo está y es el mismo campo).
      const sit = s.mapa?.confirmado ? s.mapa.campos.find((c) => c.campo === 'situacion' && c.codigo === grupos.situacion)?.opciones ?? null : null
      // G01c · Los clientes de GoCardless ya leídos en Sumied (NIF y correo), para contar los contactos casados con uno. No salen del recuento.
      const gocardless = grupos.contactos ? await gocardlessDe(admin, cuenta) : { nifs: new Set<string>(), correos: new Set<string>() }
      const { mapaContactos } = grupos.contactos ? await deLaConexion(admin, cuenta) : { mapaContactos: null }
      return json(200, { ok: true, entorno: s.entorno, portal: portalDe(s.url), ...(await leerParaRecuento(fetch, s.url, grupos, esperar, sit, gocardless, mapaContactos)) })
    } catch (e) {
      console.error('[conta-bitrix-leer] recuento', e instanceof Error ? e.message : String(e))
      return json(500, { error: e instanceof Error ? e.message : 'No se ha podido contar.' })
    }
  }

  // BTAR (21/12) · El recuento de las tareas, por tramos: misma puerta que el de los campos (la clave de servicio, desde su
  // workflow en main). Solo lee y devuelve solo números. Sin el permiso «task» en el webhook, dice cuáles faltan y no cuenta.
  if (cuerpo.accion === 'recuento_tareas') {
    const clave = revisarClave(req.headers.get('x-internal-key'), {
      antigua: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', nuevas: Deno.env.get('SUPABASE_SECRET_KEYS') ?? '',
    })
    if (!clave.vale) return json(403, { error: `El recuento solo se lanza desde su workflow, con la clave de servicio: ${clave.porque}.` })
    const desde = Number(cuerpo.desde ?? 0)
    if (!Number.isInteger(desde) || desde < 0) return json(400, { error: '«desde» es el id de la última tarea contada.' })
    try {
      const hasta = Date.now() + 80_000
      const { data: sec, error: secErr } = await admin.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: CRM })
      if (secErr) throw new Error(`No se ha podido leer la conexión: ${secErr.message}`)
      const s = (sec as { entorno: Entorno; url: string }[] | null)?.[0]
      if (!s?.url) return json(400, { error: 'Esta cuenta no tiene conectado Bitrix24.' })
      const puerta = await puedeLeer(admin, cuenta, s.entorno)
      if (!puerta.lee) return json(400, { error: puerta.porque })
      // El webhook de tareas, si ya lo han pegado en «Copia de Bitrix24»; si no, el de la conexión (dirá qué le falta).
      const { data: deTareas, error: eTareas } = await admin.rpc('conta_crm_tareas_clave_secreto', { p_account: cuenta })
      if (eTareas) throw new Error(`No se ha podido leer la clave de tareas: ${eTareas.message}`)
      const url = (deTareas as string | null) ?? s.url
      const permisos = await permisosDeTareas(fetch, url, esperar)
      if (permisos.faltan.includes('task')) return json(200, { ok: true, permisos, tramo: null })
      const fichasEnSumied = async (ids: string[]) => {
        const hay = new Set<string>()
        for (let i = 0; i < ids.length; i += 100) {
          const { data, error } = await admin.from('conta_crm_registro').select('externo_id').eq('account_id', cuenta).eq('externo_crm', CRM).in('externo_id', ids.slice(i, i + 100))
          if (error) throw new Error(`No se han podido leer las fichas: ${error.message}`)
          for (const f of data as { externo_id: string }[]) hay.add(f.externo_id)
        }
        return hay
      }
      // NOT3 · Solo las tareas que hablan de certificados: también solo números.
      if (cuerpo.solo === 'certificados') {
        return json(200, { ok: true, permisos, certificados: await contarCertificados(fetch, url, { esperar, fichasEnSumied, hayTiempo: () => Date.now() < hasta }) })
      }
      const { data: us, error: eUs } = await admin.from('conta_crm_bitrix_usuario').select('bitrix_id').eq('account_id', cuenta).not('user_id', 'is', null)
      if (eUs) throw new Error(`No se han podido leer los usuarios: ${eUs.message}`)
      const tramo = await contarTramo(fetch, url, {
        desde, esperar, conChat: !permisos.faltan.includes('im'), hayTiempo: () => Date.now() < hasta,
        usuarios: new Set((us as { bitrix_id: string }[]).map((u) => u.bitrix_id)),
        fichasEnSumied,
      })
      return json(200, { ok: true, permisos, tramo })
    } catch (e) {
      console.error('[conta-bitrix-leer] recuento_tareas', e instanceof Error ? e.message : String(e))
      return json(500, { error: e instanceof Error ? e.message : 'No se ha podido contar.' })
    }
  }

  // CHAT433 (24/12) · El chat de altas y bajas de QBO. Con la clave de servicio, desde su workflow en main. De Bitrix24 solo
  // lee ese chat, con el webhook de tareas (permiso «im»); lo guarda para el servicio y devuelve solo números.
  if (cuerpo.accion === 'chat_leer') {
    const clave = revisarClave(req.headers.get('x-internal-key'), {
      antigua: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', nuevas: Deno.env.get('SUPABASE_SECRET_KEYS') ?? '',
    })
    if (!clave.vale) return json(403, { error: `El chat solo se lee desde su workflow, con la clave de servicio: ${clave.porque}.` })
    if (cuenta !== CUENTA_DEL_CHAT) return json(400, { error: 'Ese chat es de otra cuenta.' })
    const pedido = cuerpo.desde ? Number(cuerpo.desde) : null
    if (pedido !== null && (!Number.isInteger(pedido) || pedido <= 0)) return json(400, { error: '«desde» es el id de un mensaje.' })
    try {
      const hasta = Date.now() + 80_000
      const { data: sec, error: secErr } = await admin.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: CRM })
      if (secErr) throw new Error('No se ha podido leer la conexión.')
      const s = (sec as { entorno: Entorno; url: string }[] | null)?.[0]
      if (!s?.url) return json(400, { error: 'Esta cuenta no tiene conectado Bitrix24.' })
      const puerta = await puedeLeer(admin, cuenta, s.entorno)
      if (!puerta.lee) return json(400, { error: puerta.porque })
      const { data: url, error: eClave } = await admin.rpc('conta_crm_tareas_clave_secreto', { p_account: cuenta })
      if (eClave || typeof url !== 'string' || !url) return json(400, { error: 'Falta el webhook de tareas en «Copia de Bitrix24».' })
      const delChat = () => admin.from('conta_bitrix_chat_mensaje').select('mensaje_id', { count: 'exact' }).eq('account_id', cuenta).eq('chat_id', CHAT)
      // Sin «desde», se empieza unos mensajes antes del mayor guardado; con «todo» o sin nada guardado, por el principio.
      let desde = pedido
      if (desde === null) {
        const { data, error } = await delChat().order('mensaje_id', { ascending: false }).limit(RELEIDOS)
        if (error) throw new Error(`No se ha podido mirar lo guardado (${error.code}).`)
        desde = cuerpo.todo === true ? 1 : Number((data as { mensaje_id: number }[]).at(-1)?.mensaje_id ?? 1)
      }
      const tramo = await leerChat(fetch, url, {
        desde, esperar, hayTiempo: () => Date.now() < hasta,
        guardar: async (mensajes: Mensaje[]) => {
          const ahora = new Date().toISOString()
          const { error } = await admin.from('conta_bitrix_chat_mensaje')
            .upsert(mensajes.map((m) => ({ ...m, account_id: cuenta, chat_id: CHAT, leido_at: ahora })), { onConflict: 'account_id,chat_id,mensaje_id' })
          if (error) throw new Error(`No se ha podido guardar (${error.code}).`)
        },
      })
      const { count, error: eCuenta } = await delChat().limit(1)
      if (eCuenta) throw new Error(`No se ha podido contar lo guardado (${eCuenta.code}).`)
      return json(200, { ok: true, ...tramo, guardados: count ?? 0 })
    } catch (e) {
      const porque = e instanceof Error ? e.message : 'No se ha podido leer el chat.'
      console.error('[conta-bitrix-leer] chat', porque)
      return json(500, { error: porque })
    }
  }

  // BTAR (22/12) · Traer UNA tarea como tarea propia de Sumied. Con la clave de servicio, desde su workflow en main. De
  // Bitrix24 solo lee. «mirar» no escribe nada; «traer» la crea y sube sus archivos (se repite hasta que no quedan);
  // «quitar» archiva lo que creó; «lista» da los números de las tareas sin terminar, para el lote. Devuelve solo números: el registro del workflow es público.
  if (cuerpo.accion === 'tarea_traer') {
    const clave = revisarClave(req.headers.get('x-internal-key'), {
      antigua: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', nuevas: Deno.env.get('SUPABASE_SECRET_KEYS') ?? '',
    })
    if (!clave.vale) return json(403, { error: `Una tarea solo se trae desde su workflow, con la clave de servicio: ${clave.porque}.` })
    const tarea = Number(cuerpo.tarea)
    const modo = String(cuerpo.modo ?? 'mirar')
    if (modo !== 'lista' && (!Number.isInteger(tarea) || tarea <= 0)) return json(400, { error: '«tarea» es el número de la tarea en Bitrix24.' })
    if (!['lista', 'mirar', 'traer', 'quitar'].includes(modo)) return json(400, { error: '«modo» es lista, mirar, traer o quitar.' })
    try {
      if (modo === 'quitar') {
        // Antes, parar su copia espejo: si no, archivarla aquí la daría por terminada en Bitrix24.
        const { error: eParar } = await admin.from('conta_crm_tarea_espejo').update({ encendido: false }).eq('account_id', cuenta).eq('bitrix_id', String(tarea))
        if (eParar) throw new Error(`No se ha podido parar la copia espejo: ${eParar.message}`)
        const { data, error } = await admin.rpc('conta_crm_tarea_traida_quitar', { p_cuenta: cuenta, p_externo_id: String(tarea) })
        if (error) throw new Error(`No se ha podido quitar: ${error.message}`)
        return json(200, { ok: true, numeros: data })
      }
      const hasta = Date.now() + 90_000
      const { data: sec, error: secErr } = await admin.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: CRM })
      if (secErr) throw new Error(`No se ha podido leer la conexión: ${secErr.message}`)
      const s = (sec as { entorno: Entorno; url: string }[] | null)?.[0]
      if (!s?.url) return json(400, { error: 'Esta cuenta no tiene conectado Bitrix24.' })
      const puerta = await puedeLeer(admin, cuenta, s.entorno)
      if (!puerta.lee) return json(400, { error: puerta.porque })
      const { data: url, error: eClave } = await admin.rpc('conta_crm_tareas_clave_secreto', { p_account: cuenta })
      if (eClave) throw new Error(`No se ha podido leer la clave de tareas: ${eClave.message}`)
      if (typeof url !== 'string' || !url) return json(400, { error: 'Falta el webhook de tareas en «Copia de Bitrix24».' })

      if (modo === 'lista') {
        // Quien puede llevarla en Sumied, como lo mira la traída (_conta_crm_usuario_de_bitrix): por su ficha de equipo o por la copia de usuarios.
        const usuarios = new Set<string>()
        for (const tabla of ['conta_crm_persona', 'conta_crm_bitrix_usuario'] as const) {
          const { data, error } = await admin.from(tabla).select('bitrix_id').eq('account_id', cuenta).not('user_id', 'is', null).not('bitrix_id', 'is', null)
          if (error) throw new Error(`No se han podido leer los usuarios: ${error.message}`)
          for (const u of (data ?? []) as { bitrix_id: string }[]) usuarios.add(u.bitrix_id)
        }
        const cuantas = contarAbiertas(Date.now(), usuarios)
        const ids = await tareasSinTerminar(fetch, url, esperar, () => Date.now() < hasta, cuantas.ver)
        return json(200, { ok: true, ids, viejas: cuantas.viejas, numeros: cuantas.numeros })
      }

      if (modo === 'traer') {
        // Nació en Sumied y la copia espejo la llevó a Bitrix24: traerla sería tenerla dos veces.
        const { data: suya, error: eSuya } = await admin.from('conta_crm_tarea_espejo').select('tarea_id, conta_crm_tarea!inner(externo_id)').eq('account_id', cuenta).eq('bitrix_id', String(tarea)).maybeSingle()
        if (eSuya) throw new Error(`No se ha podido mirar si ya está en espejo: ${eSuya.message}`)
        if (suya && !(suya as unknown as { conta_crm_tarea: { externo_id: string | null } }).conta_crm_tarea.externo_id) return json(200, { ok: true, numeros: { nueva: false, de_sumied: 1, en_espejo: 1 } })
      }

      const leida = await leerTarea(fetch, url, esperar, tarea)
      const t = leida.tarea as { titulo: string; puntos: { hecho: boolean }[]; mensajes: { sistema: boolean }[]; gente: unknown[] }
      const embudo = cuerpo.embudo ? embudoDe(t.titulo, String(cuerpo.embudo), String(cuerpo.paso ?? ''), cuerpo.paso_desde ? String(cuerpo.paso_desde) : null) : null
      const leido = {
        pasos: t.puntos.length, pasos_hechos: t.puntos.filter((p) => p.hecho).length, mensajes: t.mensajes.filter((m) => !m.sistema).length,
        mensajes_de_sistema: t.mensajes.filter((m) => m.sistema).length, mensajes_cortados: leida.mensajesCortados ? 1 : 0, participantes: t.gente.length,
        archivos: leida.archivos.length, segundos_apuntados: leida.tiempo,
      }
      if (modo === 'mirar') {
        let seBajan = 0; let grandes = 0
        for (const a of leida.archivos) {
          if (Date.now() > hasta) break
          const b = await dondeSeBaja(fetch, url, esperar, a.id)
          if (b && b.bytes > BYTES_MAX) grandes++
          else if (b) seBajan++
        }
        return json(200, { ok: true, numeros: { ...leido, archivos_que_se_bajan: seBajan, archivos_demasiado_grandes: grandes } })
      }

      const { data: creada, error: eTraer } = await admin.rpc('conta_crm_tarea_traer', { p_cuenta: cuenta, p: { ...leida.tarea, embudo, nota: String(cuerpo.nota ?? '') } })
      if (eTraer) throw new Error(`No se ha podido crear la tarea: ${eTraer.message}`)
      const { tarea: id, ...hecho } = creada as { tarea: string } & Record<string, unknown>

      // Los archivos, cada uno en su mensaje. Los ya subidos se saltan por su ruta.
      const { data: coms, error: eComs } = await admin.from('conta_crm_comentario').select('id, datos').eq('account_id', cuenta).eq('objeto', 'tarea').eq('objeto_id', id).limit(5000)
      if (eComs) throw new Error(`No se han podido leer los mensajes: ${eComs.message}`)
      const comentario = new Map((coms as { id: string; datos: { bitrix_id?: string } }[]).filter((c) => c.datos?.bitrix_id).map((c) => [c.datos.bitrix_id!, c.id]))
      const { data: subidos, error: eSub } = await admin.from('conta_crm_archivo').select('ruta').eq('account_id', cuenta).eq('objeto', 'tarea').eq('objeto_id', id).limit(5000)
      if (eSub) throw new Error(`No se han podido leer los archivos: ${eSub.message}`)
      const prefijo = `${cuenta}/tarea/${id}/b24-`
      const ya = new Set((subidos as { ruta: string }[]).filter((x) => x.ruta.startsWith(prefijo)).map((x) => x.ruta.slice(prefijo.length).split('-')[0]))
      const { data: us, error: eUs } = await admin.from('conta_crm_bitrix_usuario').select('bitrix_id, user_id').eq('account_id', cuenta).not('user_id', 'is', null)
      if (eUs) throw new Error(`No se han podido leer los usuarios: ${eUs.message}`)
      const usuario = new Map((us as { bitrix_id: string; user_id: string }[]).map((u) => [u.bitrix_id, u.user_id]))
      const n = { archivos_subidos: 0, archivos_ya_estaban: 0, archivos_sin_poder: 0, archivos_demasiado_grandes: 0, archivos_pendientes: 0 }
      const grandes: string[] = []
      for (const a of leida.archivos) {
        if (ya.has(a.id)) { n.archivos_ya_estaban++; continue }
        if (Date.now() > hasta) { n.archivos_pendientes++; continue }
        const b = await dondeSeBaja(fetch, url, esperar, a.id)
        if (!b) { n.archivos_sin_poder++; continue }
        if (b.bytes > BYTES_MAX) { n.archivos_demasiado_grandes++; grandes.push(b.nombre); continue }
        const r = await fetch(b.url)
        const cuerpoArchivo = r.ok ? new Uint8Array(await r.arrayBuffer()) : null
        // Si el tamaño no es el que dice Bitrix24, no es el archivo (una página de error, por ejemplo): no se guarda.
        if (!cuerpoArchivo || (b.bytes > 0 && cuerpoArchivo.byteLength !== b.bytes)) { n.archivos_sin_poder++; continue }
        const ruta = rutaDe(cuenta, id, a.id, b.nombre)
        const tipo = tipoDe(b.nombre)
        const { error: eSubir } = await admin.storage.from('conta-crm').upload(ruta, cuerpoArchivo, { contentType: tipo, upsert: true })
        if (eSubir) throw new Error(`No se ha podido guardar un archivo: ${eSubir.message}`)
        const { error: eApuntar } = await admin.from('conta_crm_archivo').insert({
          account_id: cuenta, objeto: 'tarea', objeto_id: id, comentario_id: a.mensaje ? comentario.get(a.mensaje) ?? null : null,
          ruta, nombre: b.nombre.slice(0, 255), tipo_mime: tipo, bytes: cuerpoArchivo.byteLength, subido_por: a.autor ? usuario.get(a.autor) ?? null : null,
        })
        if (eApuntar) throw new Error(`No se ha podido apuntar un archivo: ${eApuntar.message}`)
        n.archivos_subidos++
      }
      // Los que no caben se dicen en el chat de la tarea, una sola vez.
      if (grandes.length && !(coms as { datos: { accion?: string } }[]).some((c) => c.datos?.accion === 'archivos_grandes')) {
        const { error: eGrandes } = await admin.from('conta_crm_comentario').insert({ account_id: cuenta, objeto: 'tarea', objeto_id: id, tipo: 'sistema',
          texto: `Siguen solo en Bitrix24, porque pesan más de 25 MB: ${grandes.join(', ')}`.slice(0, 20000), datos: { accion: 'archivos_grandes' } })
        if (eGrandes) throw new Error(`No se ha podido apuntar qué archivos no caben: ${eGrandes.message}`)
      }
      // En espejo, solo con todos los archivos dentro: los que faltaran se darían por nuevos.
      const espejo: Record<string, number> = {}
      if (cuerpo.espejo === true && !n.archivos_pendientes) {
        const x = leida.tarea as { responsable: string | null; creador: string | null; gente: { id: string }[] }
        const gente = [x.responsable, await duenoDeLaClave(fetch, url, esperar), x.creador, ...x.gente.map((g) => g.id)].filter((g): g is string => !!g)
        const { data: puesta, error: eEspejo } = await admin.rpc('conta_crm_tarea_espejo_adoptar', { p_tarea: id, p_gente: gente })
        if (eEspejo) throw new Error(`No se ha podido poner en espejo: ${eEspejo.message}`)
        const r = puesta as { puesta: boolean; porque?: string }
        espejo.en_espejo = r.puesta || r.porque === 'ya la tenía' ? 1 : 0
      }
      // Quién lleva allí las que se quedan sin responsable: su número de usuario de Bitrix24, nunca su nombre.
      const sinUsuario = hecho.con_responsable === false ? Number((leida.tarea as { responsable: string | null }).responsable ?? 0) : 0
      return json(200, { ok: true, numeros: { ...leido, ...hecho, ...n, ...espejo, ...(sinUsuario ? { responsable_sin_usuario: sinUsuario } : {}) } })
    } catch (e) {
      console.error('[conta-bitrix-leer] tarea_traer', e instanceof Error ? e.message : String(e))
      return json(500, { error: e instanceof Error ? e.message : 'No se ha podido traer la tarea.' })
    }
  }

  const secreto = Deno.env.get('CRON_SECRET') ?? ''
  const esCron = secreto !== '' && req.headers.get('x-cron-secret') === secreto
  let quien: string | null = null
  let quienId: string | null = null
  if (!esCron) {
    const persona = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
    const { data: u } = await persona.auth.getUser()
    if (!u?.user) return json(401, { error: 'Hay que entrar para leer Bitrix24.' })
    const { data: puede } = await persona.rpc('current_user_is_admin_or_manager_of', { p_account_id: cuenta })
    if (puede !== true) return json(403, { error: 'Solo un administrador o un encargado de la cuenta conecta o lee Bitrix24.' })
    const { data: perfil } = await admin.from('user_profiles').select('display_name').eq('user_id', u.user.id).eq('account_id', cuenta).maybeSingle()
    quienId = u.user.id
    quien = (perfil as { display_name?: string } | null)?.display_name ?? 'Una persona de la cuenta'
  }

  try {
    if (cuerpo.accion === 'conectar') {
      if (esCron) return json(403, { error: 'Conectar lo hace una persona.' })
      const entorno: Entorno | null = cuerpo.entorno === 'pruebas' ? 'pruebas' : cuerpo.entorno === 'real' ? 'real' : null
      const url = String(cuerpo.url ?? '').trim()
      const portal = portalDe(url)
      if (!entorno) return json(400, { error: 'Di si es el Bitrix24 real o el de pruebas.' })
      if (!portal) return json(400, { error: 'La dirección es como https://<tu portal>/rest/<número>/<clave>/ (Bitrix24 › Aplicaciones › Webhooks › Webhook entrante).' })
      const puerta = await puedeLeer(admin, cuenta, entorno)
      if (!puerta.lee) return json(400, { error: puerta.porque })
      // Se miden los campos (también comprueba que la dirección vale) y se propone el mapa.
      const medidos = await medirCampos(fetch, url)
      const { data: emp } = await admin.from('company').select('id, legal_name, trade_name').eq('account_id', cuenta)
      const emisores = ((emp ?? []) as { id: string; legal_name: string | null; trade_name: string | null }[]).map((e) => ({ id: e.id, nombre: e.legal_name || e.trade_name || '' }))
      const { data: acc } = await admin.from('accounts').select('name').eq('id', cuenta).single()
      const propuesta = proponerMapa((acc as { name?: string } | null)?.name ?? 'Cuenta', medidos, emisores)
      const { error } = await admin.rpc('conta_crm_guardar_conexion', { p_account: cuenta, p_crm: CRM, p_entorno: entorno, p_url: url, p_portal: portal, p_quien: quien })
      if (error) return json(400, { error: error.message })
      // G01b · Lo medido y el mapa (con sus dudas) se guardan de verdad: si no se puede, se dice.
      const { error: eMapa } = await admin.from('conta_crm').update({ mapa: propuesta.mapa, campos_medidos: medidos, updated_at: new Date().toISOString() }).eq('account_id', cuenta).eq('crm', CRM)
      if (eMapa) return json(500, { error: `Conectado, pero no se ha podido guardar el mapa de los campos: ${eMapa.message}` })
      const res = await leer(admin, cuenta, 'conexion', quien)
      await leerGocardlessDeLaCuenta(admin, cuenta, supabaseUrl)
      return json(200, { ok: true, ...res, portal, queEsCadaUno: propuesta.queEsCadaUno, sinUsar: propuesta.sinUsar })
    }
    if (cuerpo.accion === 'clave_tareas') {
      // BTAR (21/12) · El webhook aparte para leer las tareas: se comprueba en Bitrix24 y solo entonces se guarda, en Vault.
      // No toca la conexión ni su mapa.
      if (esCron) return json(403, { error: 'La clave de tareas la pega una persona.' })
      const url = String(cuerpo.url ?? '').trim()
      const portal = portalDe(url)
      if (!portal) return json(400, { error: 'La dirección es como https://<tu portal>/rest/<número>/<clave>/ (la da Bitrix24 al crear el webhook entrante).' })
      const { data: sec, error: secErr } = await admin.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: CRM })
      if (secErr) throw new Error(`No se ha podido leer la conexión: ${secErr.message}`)
      const s = (sec as { entorno: Entorno; url: string }[] | null)?.[0]
      if (!s?.url) return json(400, { error: 'Primero conecta Bitrix24.' })
      // Antes de llamar a ningún sitio: solo al portal ya conectado.
      if (portal.toLowerCase() !== portalDe(s.url)?.toLowerCase()) return json(400, { error: `Esa dirección es de otro portal (${portal}), no del conectado (${portalDe(s.url)}).` })
      const puerta = await puedeLeer(admin, cuenta, s.entorno)
      if (!puerta.lee) return json(400, { error: puerta.porque })
      const permisos = await permisosDeTareas(fetch, url, esperar)
      const noVale = porQueNoVale(permisos)
      if (noVale) return json(400, { error: noVale })
      const { error } = await admin.rpc('conta_crm_tareas_clave_guardar', { p_account: cuenta, p_url: url, p_permisos: permisos.permisos, p_quien: quien })
      if (error) return json(400, { error: error.message })
      return json(200, { ok: true, frase: 'Guardado: Sumied ya puede leer todas las tareas de Bitrix24, con sus comentarios y archivos. Todavía no se ha traído ninguna.' })
    }
    if (cuerpo.accion === 'clave_directos') {
      // CHB6 (29/12) · La clave de quien quiere sus mensajes directos en Sumied. Tiene que ser suya: lo dice Bitrix24 (profile) y lo
      // comprueba la base contra el usuario que la pega. No toca la conexión ni la clave de las tareas.
      if (esCron || !quienId) return json(403, { error: 'La clave la pega su dueño.' })
      const url = String(cuerpo.url ?? '').trim()
      const portal = portalDe(url)
      if (!portal) return json(400, { error: 'La dirección es como https://<tu portal>/rest/<número>/<clave>/ (la da Bitrix24 al crear el webhook entrante).' })
      const { data: sec, error: secErr } = await admin.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: CRM })
      if (secErr) throw new Error(`No se ha podido leer la conexión: ${secErr.message}`)
      const s = (sec as { entorno: Entorno; url: string }[] | null)?.[0]
      if (!s?.url) return json(400, { error: 'Primero conecta Bitrix24.' })
      // Antes de llamar a ningún sitio: solo al portal ya conectado.
      if (portal.toLowerCase() !== portalDe(s.url)?.toLowerCase()) return json(400, { error: `Esa dirección es de otro portal (${portal}), no del conectado (${portalDe(s.url)}).` })
      const puerta = await puedeLeer(admin, cuenta, s.entorno)
      if (!puerta.lee) return json(400, { error: puerta.porque })
      const noVale = porQueNoValeParaDirectos(await permisosDeTareas(fetch, url, esperar))
      if (noVale) return json(400, { error: noVale })
      const { error } = await admin.rpc('conta_bitrix_directos_guardar', { p_cuenta: cuenta, p_user: quienId, p_url: url, p_bitrix: await duenoDeLaClave(fetch, url, esperar) })
      if (error) return json(400, { error: error.message })
      return json(200, { ok: true, frase: 'Guardado: esa clave es tuya. Tus conversaciones empiezan a entrar en el chat en unos minutos, sin avisar a nadie.' })
    }
    if (cuerpo.accion === 'ensayo_union') {
      // G01b · Lo que haría la unión, para el PDF que descarga quien está dentro de la cuenta. No escribe nada ni lo registra.
      if (esCron) return json(403, { error: 'El ensayo lo pide una persona.' })
      const { data: sec, error: secErr } = await admin.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: CRM })
      if (secErr) throw new Error(`No se ha podido leer la conexión: ${secErr.message}`)
      const s = (sec as { entorno: Entorno; url: string; mapa: MapaBitrix | null }[] | null)?.[0]
      if (!s?.url || !s.mapa) return json(400, { error: 'Esta cuenta no tiene conectado Bitrix24.' })
      if (!s.mapa.confirmado) return json(400, { error: 'Primero hay que confirmar el mapa en «Qué es cada campo»: sin él no se sabe la situación de cada ficha.' })
      const puerta = await puedeLeer(admin, cuenta, s.entorno)
      if (!puerta.lee) return json(400, { error: puerta.porque })
      // G01c · Con los contactos que entran como clientes (con su mapa confirmado): un contacto con el NIF de una empresa se une a ella.
      const { lectura: leido } = await leerDeBitrix(admin, cuenta, s.url, s.mapa)
      const { fichas } = fichasDeClientes(leido)
      // Qué cliente de Sumied es hoy cada ficha: para decir cuántos clientes ya creados se juntan.
      const clienteDeFicha = new Map<string, string>()
      for (let desde = 0; ; desde += 1000) {
        const { data, error } = await admin.from('conta_gestoria_ficha').select('tipo_ficha, id_externo, party_id').eq('account_id', cuenta).eq('crm', CRM).eq('de_empresa', '')
          .order('id_externo').range(desde, desde + 999)
        if (error) throw new Error(`No se han podido leer las fichas de Sumied: ${error.message}`)
        for (const x of (data ?? []) as { tipo_ficha: 'empresa' | 'contacto'; id_externo: string; party_id: string }[]) clienteDeFicha.set(claveDeFicha({ tipoFicha: x.tipo_ficha, idExterno: x.id_externo }), x.party_id)
        if ((data ?? []).length < 1000) break
      }
      const { data: acc } = await admin.from('accounts').select('name').eq('id', cuenta).single()
      return json(200, { ok: true, empresa: (acc as { name?: string } | null)?.name ?? 'La cuenta', portal: portalDe(s.url), leido: new Date().toISOString(),
        aplicada: leido.unir, ...ensayoDeUnion(fichas, clienteDeFicha) })
    }
    if (cuerpo.accion === 'leer') {
      const res = await leer(admin, cuenta, esCron ? 'cada_noche' : 'persona', quien)
      await leerGocardlessDeLaCuenta(admin, cuenta, supabaseUrl)
      return json(200, { ok: true, ...res })
    }
    return json(400, { error: 'Acción: conectar, leer o ensayo_union.' })
  } catch (e) {
    // En el registro, el qué y nunca la dirección con su clave (T11).
    console.error('[conta-bitrix-leer]', e instanceof Error ? e.message : String(e))
    return json(500, { error: e instanceof Error ? e.message : 'No se ha podido leer Bitrix24.' })
  }
})
