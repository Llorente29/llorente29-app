// supabase/functions/conta-bitrix-pestana/index.ts
//
// GB · La pestaña «Sumied» en la ficha de Bitrix24 (primera parte: solo ver).
// verify_jwt = false: quien llama es Bitrix24 o la página de la pestaña, sin
// sesión de Sumied. La seguridad la da la comprobación con Bitrix24.
//
//   · POST ?paso=pestana (formulario de Bitrix24, al abrir la pestaña): no lee
//     nada; redirige (303) a bitrix-pestana.html con el token y la ficha detrás
//     del «#». Vercel no acepta un POST sobre una página fija.
//   · POST ?paso=instalar (formulario de Bitrix24, al instalar la aplicación,
//     con el token del administrador): engancha la pestaña a la ficha de la
//     empresa y del contacto (placement.bind) y redirige a la página, que
//     termina la instalación (BX24.installFinish).
//   · POST JSON { paso: 'leer', a, p, t, id } (de la página): comprueba con
//     Bitrix24 que el token es de la aplicación de Sumied (app.info) y de quién
//     es (user.current, su correo), y SOLO ENTONCES llama a
//     conta_bitrix_pestana_leer, que busca la persona de Sumied con ese correo
//     en la cuenta de ese portal y lee como ella. Nunca se enseña nada sin eso.
//   · POST JSON { paso: 'hacer', a, p, t, id, accion, datos } (nº 9): la misma
//     comprobación; Sumied hace el cambio con las funciones de la ficha del G04,
//     como la persona (conta_bitrix_pestana_hacer), y después se actualiza la
//     «Cuota mensual» de la ficha en Bitrix24 sin pisar un dato cambiado allí.
//
// La aplicación local necesita los permisos crm, placement y user_basic (con
// user_brief, user.current no trae el correo y nadie pasa: nº 6, 09/11). Cómo
// se instala: docs/conta/encargos/encargo_GB_pestana_sumied_en_bitrix.md.
//
// Lee, y con «hacer» escribe en Sumied (con las funciones de la ficha) y la
// cuota en Bitrix24. Engancha la pestaña al instalar. No guarda ningún token. Solo en los portales de puro.ts · PORTALES.
//
// R18 (24/11) · El portal es el de QBO (crm.asesoriaqbo.es); el de pruebas de antes deja de usarse. Cada
// llamada a Bitrix24 pasa por puro.ts · puedeLlamar: leer, sí; escribir, solo con el interruptor «Actualizar
// Bitrix24» encendido y solo en la ficha de prueba (FICHAS_ESCRIBIBLES: la 1495). Hoy el interruptor está
// apagado siempre: Sumied no escribe en ninguna ficha de QBO.

import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  correoDelIntento, decidirBloqueo, direccionDeLaPagina, FRASES, HUECOS, leerLlegada, necesitaInterruptor, NO_DISPONIBLE, pasoDelIntento, portalLimpio, portalPermitido, personaDeBitrix, porqueApp, porqueUsuario, puedeLlamar, TITULO_PESTANA, usuarioDeBitrix,
  type TipoFicha,
} from './puro.ts'
import { camposDeSumied, ponerSeccionSumied, seccionEnEstePortal } from './seccion.ts'
import { correoDeLaRed, cuandoEnMadrid, decidirRed, enlaceDeLaFicha, notaDeLaRed, quienDeLaRed, redEnEstePortal, resultadoDelCorreo } from './red.ts'
import { BUZON_FACTURAS } from '../_shared/facturaVentaCorreo.ts'
import { conCobrosNuevos, leerBs1 } from './bs1.ts'
import { choquesDe, cuotaEnBitrix, estadoDelCobro, mesEnPalabras, mesSiguiente, notaDelCambio, queHacerConElTexto, queHacerConLaCuota, totalDelRecibo, trabajadoresDelRecibo } from './escribir.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const irA = (donde: string) => new Response(null, { status: 303, headers: { Location: donde, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })

const PAGINA = Deno.env.get('BITRIX_PESTANA_PAGINA') ?? 'https://app.sumied.com/bitrix-pestana.html'
/** Se lee en cada llamada: un cambio del secreto vale desde la siguiente, sin depender de que la función arranque de nuevo. */
const clientId = () => (Deno.env.get('BITRIX_PESTANA_CLIENT_ID') ?? '').trim()

/** Una llamada a la API de Bitrix24 del portal, con el token del usuario. Solo a portales permitidos. */
async function bitrix(portal: string, metodo: string, auth: string, cuerpo: Record<string, unknown> = {}): Promise<unknown> {
  // R18 · Todo pasa por la guarda: en un portal permitido, leer sí; escribir, solo con el interruptor y en la ficha de prueba.
  // BQ1 · El interruptor se lee solo si la llamada escribe: comprobar quién mira no toca la base.
  const puede = puedeLlamar({ portal, metodo, cuerpo, actualizar: necesitaInterruptor(metodo) ? await actualizarBitrix(portal) : false })
  if (!puede.ok) {
    if (puede.porque === 'portal no permitido') throw new Error('portal no permitido')
    console.warn(JSON.stringify({ r18: 'no_escribe', metodo, porque: puede.porque }))
    return { error: 'NO_SE_ESCRIBE', error_description: puede.porque }
  }
  // El token va en la dirección (?auth=), como lo documenta Bitrix24; el resto, en el cuerpo.
  const r = await fetch(`https://${portal}/rest/${metodo}.json?auth=${encodeURIComponent(auth)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(4000),
  })
  return await r.json().catch(() => null)
}

/**
 * R18 · El interruptor «Actualizar Bitrix24» de la conexión con ese portal (Ajustes › Cobros, lo enciende
 * Julio; apagado de serie): conta_crm_escribir_de_portal (R18b). Si no se puede leer, apagado.
 */
async function actualizarBitrix(portal: string): Promise<boolean> {
  try {
    const { data, error } = await baseDeDatos().rpc('conta_crm_escribir_de_portal', { p_portal: portal })
    if (error) return false
    return ((data ?? []) as { actualizar?: boolean }[]).some((f) => f.actualizar === true)
  } catch {
    return false
  }
}

async function formulario(req: Request): Promise<URLSearchParams> {
  const tipo = req.headers.get('content-type') ?? ''
  if (tipo.includes('application/x-www-form-urlencoded')) return new URLSearchParams(await req.text())
  if (tipo.includes('multipart/form-data')) {
    const f = await req.formData()
    const u = new URLSearchParams()
    f.forEach((v, k) => { if (typeof v === 'string') u.set(k, v) })
    return u
  }
  return new URLSearchParams()
}

/** Al instalar: la pestaña, en la ficha de la empresa y en la del contacto. «Ya estaba» vale. */
async function engancharPestana(portal: string, auth: string, aqui: string): Promise<string[]> {
  const fallos: string[] = []
  for (const hueco of Object.keys(HUECOS)) {
    const r = await bitrix(portal, 'placement.bind', auth, { PLACEMENT: hueco, HANDLER: `${aqui}?paso=pestana`, TITLE: TITULO_PESTANA }) as
      { result?: unknown; error?: string; error_description?: string } | null
    const yaEstaba = /already/i.test(String(r?.error_description ?? '')) || r?.error === 'ERROR_PLACEMENT_HANDLER_ALREADY_BINDED'
    if (!r?.result && !yaEstaba) fallos.push(`${hueco}: ${r?.error_description ?? r?.error ?? 'sin respuesta'}`)
  }
  return fallos
}

type Mira = { ok: false; respuesta: Response } | { ok: true; auth: string; portal: string; tipo: TipoFicha; id: string; correo: string; usuario: string; nombre: string }

/**
 * Quién mira y qué ficha: lo comprueba con Bitrix24 (app.info y user.current). Lo usan leer y hacer: nunca se lee
 * ni se cambia nada sin esto. R18d · Para LEER basta con que Bitrix24 diga quién es (su número y su nombre): sin
 * usuario de Sumied, se lee como el portal (paraLeer). Para todo lo demás hace falta su correo, como siempre; sin
 * él, «Desde aquí solo se puede mirar».
 */
async function quienMira(cuerpo: Record<string, unknown>, paraLeer = false): Promise<Mira> {
  const auth = typeof cuerpo.a === 'string' && /^[A-Za-z0-9._-]{8,200}$/.test(cuerpo.a) ? cuerpo.a : null
  const portal = portalLimpio(cuerpo.p)
  const tipo = cuerpo.t === 'empresa' || cuerpo.t === 'contacto' ? (cuerpo.t as TipoFicha) : null
  const id = typeof cuerpo.id === 'string' && /^[0-9]{1,18}$/.test(cuerpo.id) ? cuerpo.id : null
  if (!tipo || !id) return { ok: false, respuesta: json(200, { estado: 'ficha_rara', frase: FRASES.ficha_rara }) }
  if (!auth || !portal) return { ok: false, respuesta: json(200, { estado: 'no_es_sumied', frase: FRASES.no_es_sumied }) }
  if (!portalPermitido(portal)) return { ok: false, respuesta: json(200, { estado: 'portal_no_permitido', frase: FRASES.portal_no_permitido }) }

  // Quién mira, y con qué aplicación: las dos preguntas a la vez.
  let app: unknown, yo: unknown
  try {
    ;[app, yo] = await Promise.all([bitrix(portal, 'app.info', auth), bitrix(portal, 'user.current', auth)])
  } catch (e) {
    console.warn(JSON.stringify({ gb: 'no_es_sumied', porque: `Bitrix24 no contesta: ${e instanceof Error ? e.name : 'error'}` }))
    return { ok: false, respuesta: json(200, { estado: 'no_es_sumied', frase: FRASES.no_es_sumied }) }
  }
  const persona = personaDeBitrix(yo)
  // BQ1 (30/11) · Un usuario bloqueado en este portal no recibe nada: ni datos, ni el nombre de Sumied, ni por qué. Se
  // mira nada más saber quién es y ANTES de leer nada de la base de la cuenta; el intento queda apuntado (sin nombre).
  if (persona && await bloqueado(portal, persona.id, pasoDelIntento(cuerpo), tipo, id)) return { ok: false, respuesta: json(200, NO_DISPONIBLE) }
  const usuario = usuarioDeBitrix(yo)
  const porque = [porqueApp(app, clientId()), persona ? null : porqueUsuario(yo)].filter(Boolean)
  if (porque.length || !persona) {
    // Sin datos personales ni secretos (puro.ts): solo códigos y nombres de campo.
    console.warn(JSON.stringify({ gb: 'no_es_sumied', porque }))
    return { ok: false, respuesta: json(200, { estado: 'no_es_sumied', frase: FRASES.no_es_sumied }) }
  }
  if (!usuario && !paraLeer) return { ok: false, respuesta: json(200, { estado: 'solo_lectura', frase: FRASES.solo_lectura }) }
  return { ok: true, auth, portal, tipo, id, correo: usuario?.correo ?? '', usuario: persona.id, nombre: persona.nombre }
}

/**
 * BQ1 · ¿Está este usuario de Bitrix24 en la lista de bloqueados del portal (conta_bitrix_pestana_bloqueado)? Si lo
 * está, la base apunta el intento (con la ficha y el paso) y, si toca (uno por usuario cada 15 minutos), sale el correo
 * de aviso a la dirección del ajuste «aviso_para», con Resend, y su resultado queda en el intento. Si no se puede
 * preguntar, se trata como bloqueado (puro.ts · decidirBloqueo).
 */
async function bloqueado(portal: string, usuario: string, paso: string, tipo: TipoFicha, id: string): Promise<boolean> {
  const db = baseDeDatos()
  const r: { data: unknown; error: unknown } | null = await Promise.resolve()
    .then(() => db.rpc('conta_bitrix_pestana_bloqueo', { p_portal: portal, p_usuario: usuario, p_paso: paso, p_ficha: `${tipo} ${id}` }))
    .then((x) => ({ data: x.data as unknown, error: x.error as unknown }), () => null)
  const d = decidirBloqueo(r)
  if (d.hacer === 'sigue') return false
  let correo = 'no toca'
  if (d.aviso) {
    const c = correoDelIntento({ portal, usuario, cuando: cuandoEnMadrid(new Date()), tipo, id, paso })
    const resend = Deno.env.get('RESEND_API_KEY')
    let resultado: { correo: string; porque: string | null }
    if (!resend) resultado = { correo: 'no_enviado', porque: 'falta la clave de Resend' }
    else {
      try {
        const e = await fetch('https://api.resend.com/emails', {
          method: 'POST', headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: `Sumied <${BUZON_FACTURAS}>`, to: [d.aviso.para], subject: c.asunto, html: c.html, text: c.texto }),
          signal: AbortSignal.timeout(4000),
        })
        resultado = resultadoDelCorreo(e.status, await e.json().catch(() => null))
      } catch (e) {
        resultado = { correo: 'no_enviado', porque: `Resend no contesta (${e instanceof Error ? e.name : 'error'}).` }
      }
    }
    correo = resultado.correo
    await Promise.resolve()
      .then(() => db.rpc('conta_bitrix_pestana_bloqueo_avisado', { p_intento: d.aviso!.intento, p_resultado: resultado.correo === 'enviado' ? 'enviado' : 'no_enviado', p_porque: resultado.porque }))
      .catch(() => null)
  }
  // Sin datos personales: ni el número de usuario ni el nombre; solo qué pasó.
  console.warn(JSON.stringify({ bq1: 'no_disponible', paso, porque: r && !r.error ? 'en la lista' : 'no se ha podido preguntar', correo }))
  return true
}

const baseDeDatos = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

/** La lectura de la pestaña (conta_bitrix_pestana_leer), ya comprobado quién mira. */
async function lectura(db: ReturnType<typeof baseDeDatos>, m: Extract<Mira, { ok: true }>): Promise<{ ok: true; d: Record<string, unknown> } | { ok: false; respuesta: Response }> {
  // Con usuario de Sumied (su correo), como siempre; si no lo tiene, R18d: como el portal, solo leyendo.
  let { data, error } = m.correo
    ? await db.rpc('conta_bitrix_pestana_leer', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id })
    : { data: { estado: 'sin_acceso' }, error: null }
  if (!error && (data as Record<string, unknown> | null)?.estado === 'sin_acceso') {
    ;({ data, error } = await db.rpc('conta_bitrix_pestana_leer_portal', { p_portal: m.portal, p_usuario: m.usuario, p_nombre: m.nombre, p_tipo: m.tipo, p_id: m.id }))
  }
  if (error) return { ok: false, respuesta: json(500, { estado: 'error', frase: 'No se ha podido leer Sumied. Vuelve a abrir la pestaña en un momento.' }) }
  const d = (data ?? {}) as Record<string, unknown>
  const estado = String(d.estado ?? 'error')
  if (estado !== 'ok') return { ok: false, respuesta: json(200, { estado, frase: FRASES[estado] ?? 'No se puede enseñar nada.', cuenta_nombre: estado === 'sin_enlazar' ? d.cuenta_nombre ?? null : null }) }
  // C0 · Lo fiscal del cobro dentro de «clientes»: con tarifas sin IVA, la cuota es lo que se cobra (base + IVA − retención).
  const cl = d.clientes && typeof d.clientes === 'object' ? (d.clientes as Record<string, unknown>) : null
  const cuenta = d.cuenta
  if (cl && typeof cuenta === 'string') {
    const { data: fiscal, error: eFis } = await db.rpc('_conta_fiscal_del_cobro', { p_cuenta: cuenta })
    if (eFis) return { ok: false, respuesta: json(500, { estado: 'error', frase: 'No se ha podido leer Sumied. Vuelve a abrir la pestaña en un momento.' }) }
    d.clientes = { ...cl, fiscal }
  }
  // BS1 · En la ficha de prueba, además, lo que hace falta para enseñar los cobros como la ficha de Sumied. Si falla, en el
  // sitio del recibo lo dice (no se enseña una cifra que puede no ser la que se cobra) y el resto de la pestaña sale igual.
  if (cl && typeof cuenta === 'string' && conCobrosNuevos(m.portal, m.tipo, m.id)) {
    try {
      d.bs1 = await leerBs1({ db, cuenta, cliente: String(d.cliente), hoy: hoyEnMadrid(), pantalla: d.clientes,
        leerFicha: () => bitrix(m.portal, 'crm.company.get', m.auth, { id: m.id }) })
    } catch (e) {
      console.warn(JSON.stringify({ bs1: 'no_leido', porque: e instanceof Error ? e.message.slice(0, 120) : 'error' }))
      d.bs1 = { fallo: 'No se ha podido leer el próximo cobro como en la ficha de Sumied. Vuelve a abrir la pestaña.' }
    }
  }
  return { ok: true, d: { ...d, portal: m.portal } }
}

async function leer(cuerpo: Record<string, unknown>): Promise<Response> {
  const m = await quienMira(cuerpo, true)
  if (!m.ok) return m.respuesta
  const l = await lectura(baseDeDatos(), m)
  return l.ok ? json(200, l.d) : l.respuesta
}

/**
 * GBd · El plan B, en PRUEBAS: la red de la «Cuota mensual». La llama el aviso
 * de cambios (conta-crm-aviso, G01d) con la clave del servidor, ANTES de meter
 * la ficha en Sumied: si la cuota de Bitrix24 no es la de Sumied, se devuelve
 * (con el webhook de la conexión), se apunta en el historial de la ficha y se
 * avisa por correo a quien la cambió y a la persona responsable. Todo queda en
 * conta_bitrix_red. Solo en el Bitrix24 de pruebas (red.ts) y con la conexión
 * en entorno «pruebas» (conta_bitrix_red_leer). Nada de cobros ni recibos.
 */
async function red(cuerpo: Record<string, unknown>, req: Request): Promise<Response> {
  const clave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!clave || req.headers.get('x-sumied-red') !== clave) return json(401, { estado: 'no' })
  const cuenta = typeof cuerpo.cuenta === 'string' && /^[0-9a-f-]{36}$/i.test(cuerpo.cuenta) ? cuerpo.cuenta : null
  const id = typeof cuerpo.id === 'string' && /^[0-9]{1,18}$/.test(cuerpo.id) ? cuerpo.id : null
  if (!cuenta || !id) return json(400, { estado: 'no', porque: 'falta la cuenta o la ficha' })
  const db = baseDeDatos()
  const { data: leido, error } = await db.rpc('conta_bitrix_red_leer', { p_account: cuenta, p_id: id })
  const l = (leido ?? {}) as Record<string, unknown>
  if (error || l.estado !== 'ok') return json(200, { estado: 'ok', hecho: 'nada', porque: String(l.estado ?? 'error') })
  const portal = String(l.portal ?? '')
  if (!redEnEstePortal(portal)) return json(200, { estado: 'ok', hecho: 'nada', porque: 'no es el Bitrix24 de pruebas' })
  const { data: sec } = await db.rpc('conta_crm_secreto', { p_account: cuenta, p_crm: 'bitrix24' })
  const url = ((sec ?? []) as { url?: string }[])[0]?.url
  if (!url) return json(200, { estado: 'ok', hecho: 'nada', porque: 'sin conexión con Bitrix24' })
  const llamar = async (metodo: string, c: Record<string, unknown>) => {
    // R18 · La misma guarda que el resto (la red solo actúa en el portal de pruebas de antes, que ya no está permitido).
    const puede = puedeLlamar({ portal, metodo, cuerpo: c, actualizar: await actualizarBitrix(portal) })
    if (!puede.ok) return { error: 'NO_SE_ESCRIBE', error_description: puede.porque } as { result?: unknown; error?: string }
    const r = await fetch(`${url.trim().replace(/\/?$/, '/')}${metodo}.json`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })
    return await r.json().catch(() => null) as { result?: unknown; error?: string } | null
  }

  const campo = String(l.campo)
  const clienteId = String(l.cliente)
  const filas = ((l.clientes as { clientes?: unknown[] } | null)?.clientes ?? []) as Record<string, unknown>[]
  const empresaId = String(filas.find((f) => String(f.cliente_id) === clienteId)?.empresa_id ?? '')
  // C0 · Con lo fiscal del cobro: la cuota es lo que se cobra (tarifas sin IVA: base + IVA − retención).
  const { data: fiscal, error: eFis } = await db.rpc('_conta_fiscal_del_cobro', { p_cuenta: cuenta })
  // Sin lo fiscal, la cuota de Sumied saldría sin IVA ni retención y se «corregiría» Bitrix24 a mal: no se toca nada.
  if (eFis) return json(200, { estado: 'ok', hecho: 'nada', porque: 'no se ha podido leer lo fiscal del cobro' })
  const conFiscal = { ...((l.clientes ?? {}) as Record<string, unknown>), fiscal }
  const sumiedCent = empresaId ? totalDelRecibo(conFiscal, clienteId, empresaId, mesSiguiente(hoyEnMadrid())) : null
  const ficha = await llamar('crm.company.get', { id }) as { result?: Record<string, unknown> } | null
  if (!ficha?.result) return json(200, { estado: 'ok', hecho: 'nada', porque: 'Bitrix24 no ha dejado leer la ficha' })
  const d = decidirRed({ actual: ficha.result[campo], sumiedCent, recientes: Number(l.recientes ?? 0) })
  if (d.hacer === 'nada') return json(200, { estado: 'ok', hecho: 'nada', porque: d.porque })
  if (d.hacer === 'parar') {
    console.warn(JSON.stringify({ gbd: 'red_parada', ficha: id }))
    return json(200, { estado: 'ok', hecho: 'parada', porque: 'ya se ha devuelto varias veces en 10 minutos' })
  }

  const u = await llamar('crm.company.update', { id, fields: { [campo]: d.despues } })
  if (!u?.result) {
    console.warn(JSON.stringify({ gbd: 'red_no_escribe', ficha: id, porque: String(u?.error ?? 'sin respuesta').slice(0, 40) }))
    return json(200, { estado: 'ok', hecho: 'no_se_pudo' })
  }
  // Quién: el último que modificó la empresa. Y la persona responsable. Con sus correos de Bitrix24 (permiso «Usuarios»).
  const persona = async (x: unknown) => {
    const pid = String(x ?? '')
    if (!/^[0-9]+$/.test(pid)) return { id: null, nombre: null, correo: null }
    const r = await llamar('user.get', { FILTER: { ID: pid } }).catch(() => null) as { result?: Record<string, unknown>[] } | null
    const u0 = (r?.result ?? [])[0]
    const nombre = u0 ? [u0.NAME, u0.LAST_NAME].filter((v) => typeof v === 'string' && v.trim()).join(' ') || null : null
    const correo = u0 && typeof u0.EMAIL === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u0.EMAIL.trim()) ? u0.EMAIL.trim().toLowerCase() : null
    return { id: pid, nombre, correo }
  }
  const [quien, responsable] = await Promise.all([persona(ficha.result.MODIFY_BY_ID), persona(ficha.result.ASSIGNED_BY_ID)])
  const nota = await llamar('crm.timeline.comment.add', { fields: { ENTITY_ID: Number(id), ENTITY_TYPE: 'company', COMMENT: notaDeLaRed(d.antes, d.despues) } }).catch(() => null)

  const para = [...new Set([quien.correo, responsable.correo].filter((x): x is string => !!x))]
  let correo: { correo: 'enviado' | 'cupo' | 'no_enviado' | 'sin_correo'; porque: string | null } = { correo: 'sin_correo', porque: 'Bitrix24 no ha dado ningún correo' }
  const resend = Deno.env.get('RESEND_API_KEY')
  if (para.length && !resend) correo = { correo: 'no_enviado', porque: 'falta la clave de Resend' }
  else if (para.length) {
    const c = correoDeLaRed({ empresa: String(ficha.result.TITLE ?? 'la empresa'), antes: d.antes, despues: d.despues,
      quien: quienDeLaRed(quien.nombre), cuando: cuandoEnMadrid(new Date()), enlace: enlaceDeLaFicha(portal, id) })
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: `Sumied <${BUZON_FACTURAS}>`, to: para, subject: c.asunto, html: c.html, text: c.texto }),
      })
      correo = resultadoDelCorreo(r.status, await r.json().catch(() => null))
    } catch (e) {
      correo = { correo: 'no_enviado', porque: `Resend no contesta (${e instanceof Error ? e.name : 'error'}).` }
    }
  }
  await db.rpc('conta_bitrix_red_apuntar', { p_account: cuenta, p_fila: {
    id_externo: id, campo, antes: d.antes, despues: d.despues, quien_id: quien.id, quien: quienDeLaRed(quien.nombre),
    correo: correo.correo, correo_a: para, correo_porque: correo.porque, nota: (nota as { result?: unknown } | null)?.result ? 'escrita' : 'no',
  } })
  console.log(JSON.stringify({ gbd: 'red_devuelta', ficha: id, correo: correo.correo }))
  return json(200, { estado: 'ok', hecho: 'devuelta', correo: correo.correo })
}

/** nº 9, punto 5 · «Su portal»: quién entra, lo que pide el cliente y los mensajes sin leer (conta_portal_ficha, de Code 3, como la persona). */
async function portal(cuerpo: Record<string, unknown>): Promise<Response> {
  const m = await quienMira(cuerpo)
  if (!m.ok) return m.respuesta
  const db = baseDeDatos()
  // nº 17, A · Con su portal, en la misma petición, sus recibos devueltos y lo que se puede hacer con cada uno (Code 1).
  // nº 17, B · Y, si la página dice la empresa, sus trabajos sueltos y lo que se puede facturar (Code 1).
  const empresa = typeof cuerpo.empresa === 'string' && /^[0-9a-f-]{36}$/.test(cuerpo.empresa) ? cuerpo.empresa : null
  // nº 17, C · Y los últimos mensajes de su portal, con su texto, para «Contestar».
  const [p, d, su, me] = await Promise.all([
    db.rpc('conta_bitrix_pestana_portal', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id }),
    db.rpc('conta_bitrix_pestana_devueltos', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id }),
    empresa ? db.rpc('conta_bitrix_pestana_sueltos', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id, p_empresa: empresa }) : Promise.resolve({ data: null }),
    db.rpc('conta_bitrix_pestana_mensajes', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id }),
  ])
  if (p.error) return json(200, { estado: 'error', frase: 'No se ha podido leer su portal.' })
  return json(200, { ...((p.data ?? { estado: 'error' }) as Record<string, unknown>), devueltos: devueltosDe(d.data), sueltos: su.data ?? null, mensajes: mensajesDe(me.data) })
}

/** nº 17, C · Lo que llega de conta_bitrix_pestana_mensajes, para la pestaña. */
function mensajesDe(x: unknown): Record<string, unknown> | null {
  const d = (x ?? {}) as Record<string, unknown>
  return d.estado === 'ok' ? { total: d.total, lista: Array.isArray(d.mensajes) ? d.mensajes : [] } : null
}

/**
 * nº 17, G · «+ Añadir servicio o paquete»: lo añade la función de siempre de la
 * ficha del G04 (conta_tarifa_servicio_anadir), como la persona. Con «ensayo»,
 * solo la frase («Se añadirá …»); sin él, lo añade, Bitrix24 se pone al día y,
 * si es lo último de hoy, se puede deshacer.
 */
async function anadir(cuerpo: Record<string, unknown>): Promise<Response> {
  const m = await quienMira(cuerpo)
  if (!m.ok) return m.respuesta
  const datos = (cuerpo.datos ?? {}) as Record<string, unknown>
  const uuid = (x: unknown) => (typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x) ? x : null)
  const empresa = uuid(datos.empresa)
  const desde = typeof datos.desde === 'string' && /^\d{4}-\d{2}-01$/.test(datos.desde) ? datos.desde : null
  const ensayo = datos.ensayo !== false
  if (!empresa || !desde || (!uuid(datos.servicio) && !uuid(datos.paquete))) return json(400, { estado: 'no_se_pudo', frase: 'No se sabe qué añadir.' })
  const db = baseDeDatos()
  const { data, error } = await db.rpc('conta_bitrix_pestana_anadir', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id,
    p_empresa: empresa, p_servicio: uuid(datos.servicio), p_nivel: uuid(datos.nivel), p_paquete: uuid(datos.paquete), p_desde: desde, p_ensayo: ensayo })
  if (error) return json(500, { estado: 'error', frase: 'No se ha podido guardar en Sumied. No ha cambiado nada.' })
  const r = (data ?? {}) as Record<string, unknown>
  if (r.estado !== 'ok') return json(200, { estado: r.estado ?? 'no_se_pudo', frase: typeof r.frase === 'string' ? r.frase : FRASES[String(r.estado)] ?? 'No se ha podido añadir.' })
  if (ensayo) return json(200, { estado: 'ok', ensayo: true, frase: r.frase })
  const inicio = Date.now()
  const nota = `Sumied · ${String(r.frase ?? '').replace(/^Añadido /, 'añadido ').replace(/\.$/, '')}`
  const { enBitrix, pestana } = await despuesDelCambio(db, m, r, nota)
  const deshacer = await loQueSePuedeDeshacer(db, m, r, 'alta', inicio)
  return json(200, { estado: 'ok', frase: r.frase, cambio: r.cambio, bitrix: enBitrix, pestana, deshacer })
}

/**
 * nº 17, C · «Invitar» a su portal: lo hace conta-portal («bitrix_invitar», con
 * la clave de servicio), que llama a la de Code 3 como la persona (solo un
 * administrador o un encargado) y manda el correo, como desde Sumied.
 */
async function invitar(cuerpo: Record<string, unknown>, origen: string | null): Promise<Response> {
  const m = await quienMira(cuerpo)
  if (!m.ok) return m.respuesta
  const datos = (cuerpo.datos ?? {}) as Record<string, unknown>
  const invitado = typeof datos.correo === 'string' ? datos.correo.trim().slice(0, 200) : ''
  if (!invitado) return json(400, { estado: 'no', frase: 'Escribe un correo que valga.' })
  const servicio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/conta-portal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${servicio}`, ...(origen ? { origin: origen } : {}) },
    body: JSON.stringify({ accion: 'bitrix_invitar', portal: m.portal, correo: m.correo, tipo: m.tipo, id: m.id, invitado,
      nombre: typeof datos.nombre === 'string' ? datos.nombre.trim().slice(0, 120) || null : null,
      permiso: datos.permiso === 'facturas_documentos' ? 'facturas_documentos' : 'todo', origen }),
  })
  const c = (await r.json().catch(() => ({}))) as { ok?: boolean; estado?: string; frase?: string }
  if (!c.ok) return json(200, { estado: c.estado && c.estado !== 'ok' ? c.estado : 'no', frase: c.frase ?? 'No se ha podido invitar ahora. Prueba en unos minutos.' })
  const db = baseDeDatos()
  const { data } = await db.rpc('conta_bitrix_pestana_portal', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id })
  return json(200, { estado: 'ok', frase: c.frase, portal: data ?? null })
}

/** nº 17, C · «Contestar» un mensaje de su portal, con la de Code 3, como la persona; el aviso al cliente lo manda el cron, como desde Sumied. */
async function contestar(cuerpo: Record<string, unknown>): Promise<Response> {
  const m = await quienMira(cuerpo)
  if (!m.ok) return m.respuesta
  const datos = (cuerpo.datos ?? {}) as Record<string, unknown>
  const texto = typeof datos.texto === 'string' ? datos.texto.trim() : ''
  if (!texto) return json(400, { estado: 'no', frase: 'Escribe la respuesta.' })
  const db = baseDeDatos()
  const { data, error } = await db.rpc('conta_portal_bitrix_contestar', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id, p_texto: texto })
  if (error) return json(500, { estado: 'error', frase: 'No se ha podido mandar en Sumied. No ha cambiado nada.' })
  const r = (data ?? {}) as Record<string, unknown>
  if (r.estado !== 'ok') return json(200, { estado: r.estado ?? 'no', frase: typeof r.frase === 'string' ? r.frase : FRASES[String(r.estado)] ?? 'No se ha podido mandar.' })
  const [{ data: me }, { data: pt }] = await Promise.all([
    db.rpc('conta_bitrix_pestana_mensajes', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id }),
    db.rpc('conta_bitrix_pestana_portal', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id }),
  ])
  return json(200, { estado: 'ok', frase: 'Mandado. Le llega un aviso de que tiene respuesta en su portal.', mensajes: mensajesDe(me), portal: pt ?? null })
}

/** nº 17, A · Lo que llega de conta_bitrix_pestana_devueltos, para la pestaña (sin el usuario). */
function devueltosDe(x: unknown): Record<string, unknown> | null {
  const d = (x ?? {}) as Record<string, unknown>
  if (d.estado !== 'ok') return null
  return { puede: d.puede === true, lista: Array.isArray(d.devueltos) ? d.devueltos.map((o: Record<string, unknown>) => ({
    recibo: o.recibo_id, mes: o.mes, importe_cent: o.importe_cent, estado: o.estado, enlace: o.enlace, pasar: o.pasar, veces: o.veces_pasado,
  })) : [] }
}

/**
 * nº 17, B · «Facturar un trabajo»: lo suma al próximo recibo la función de
 * Code 1 (conta_trabajo_suelto_poner), como la persona; Bitrix24 se pone al día
 * y, si es lo último de hoy, se puede deshacer.
 */
async function suelto(cuerpo: Record<string, unknown>): Promise<Response> {
  const m = await quienMira(cuerpo)
  if (!m.ok) return m.respuesta
  const datos = (cuerpo.datos ?? {}) as Record<string, unknown>
  const empresa = typeof datos.empresa === 'string' ? datos.empresa : null
  const servicio = typeof datos.servicio === 'string' ? datos.servicio : null
  const importe = typeof datos.importe === 'number' && Number.isFinite(datos.importe) ? datos.importe : null
  if (!empresa || !servicio) return json(400, { estado: 'no_se_pudo', frase: 'No se sabe qué trabajo facturar.' })
  const db = baseDeDatos()
  const { data, error } = await db.rpc('conta_bitrix_pestana_suelto_poner', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id,
    p_empresa: empresa, p_servicio: servicio, p_concepto: typeof datos.concepto === 'string' ? datos.concepto : null, p_importe: importe })
  if (error) return json(500, { estado: 'error', frase: 'No se ha podido guardar en Sumied. No ha cambiado nada.' })
  const r = (data ?? {}) as Record<string, unknown>
  if (r.estado !== 'ok') return json(200, { estado: r.estado ?? 'no_se_pudo', frase: typeof r.frase === 'string' ? r.frase : FRASES[String(r.estado)] ?? 'No se ha podido facturar.' })
  const inicio = Date.now()
  const nota = `Sumied · trabajo suelto: ${String(r.concepto ?? '')}, ${cuotaEnBitrix(Math.round(Number(r.importe ?? 0) * 100))} € en el recibo de ${mesEnPalabras(r.mes) ?? 'su mes'}`
  const { enBitrix, pestana } = await despuesDelCambio(db, m, r, nota)
  const deshacer = await loQueSePuedeDeshacer(db, m, r, 'alta', inicio)
  const { data: su } = await db.rpc('conta_bitrix_pestana_sueltos', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id, p_empresa: empresa })
  return json(200, { estado: 'ok', frase: r.frase, cambio: r.cambio, bitrix: enBitrix, pestana, deshacer, sueltos: su ?? null })
}

/**
 * nº 17, A · «Enviarle el enlace para pagar» o «Que lo pasen de nuevo»: lo hace
 * conta-cobro (Code 1), con la clave de servicio y en nombre de la persona, que
 * vuelve a comprobar que puede; después se apunta y Bitrix24 se pone al día.
 */
async function devuelto(cuerpo: Record<string, unknown>, origen: string | null): Promise<Response> {
  const m = await quienMira(cuerpo)
  if (!m.ok) return m.respuesta
  const datos = (cuerpo.datos ?? {}) as Record<string, unknown>
  const que = datos.que === 'enlace' || datos.que === 'pasar' ? datos.que : null
  const recibo = typeof datos.recibo === 'string' ? datos.recibo : null
  if (!que || !recibo) return json(400, { estado: 'no_se_pudo', frase: 'No se sabe qué hacer con el recibo.' })
  const db = baseDeDatos()
  const { data: dv } = await db.rpc('conta_bitrix_pestana_devueltos', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id })
  const d = (dv ?? {}) as { estado?: string; usuario?: string; puede?: boolean; devueltos?: Record<string, unknown>[] }
  if (d.estado !== 'ok') return json(200, { estado: d.estado ?? 'error', frase: FRASES[String(d.estado)] ?? 'No se ha podido leer el recibo.' })
  if (!d.puede) return json(200, { estado: 'sin_permiso', frase: 'Puedes ver, pero no cambiar lo que se cobra: pídeselo a un administrador o a un encargado de la cuenta.' })
  const o = (d.devueltos ?? []).find((x) => x.recibo_id === recibo)
  if (!o) return json(200, { estado: 'no_se_pudo', frase: 'Ese recibo no es de este cliente o ya no está devuelto.' })
  const servicio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/conta-cobro`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${servicio}`, ...(origen ? { origin: origen } : {}) },
    body: JSON.stringify({ accion: que === 'enlace' ? 'enlace_para_pagar' : 'pasar_de_nuevo', empresa: o.empresa_id, recibo, usuario: d.usuario }),
  })
  const c = (await r.json().catch(() => ({}))) as { ok?: boolean; frase?: string; error?: string }
  if (!c.ok) return json(200, { estado: 'no_se_pudo', frase: c.error ?? 'No se ha podido hacer ahora. Prueba en unos minutos.' })
  const { data: h } = await db.rpc('conta_bitrix_pestana_devuelto_hecho', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id,
    p_recibo: recibo, p_que: que, p_frase: c.frase ?? '' })
  const hecho = (h ?? {}) as Record<string, unknown>
  if (hecho.estado !== 'ok') return json(200, { estado: 'ok', frase: c.frase, bitrix: { hecho: 'nada', texto: 'Hecho en Sumied; no se ha podido apuntar para Bitrix24.' } })
  const mes = mesEnPalabras(hecho.mes) ?? 'ese mes'
  const nota = que === 'enlace' ? `Sumied · enviado el enlace para pagar el recibo de ${mes}` : `Sumied · el recibo de ${mes} se pasa de nuevo`
  const { enBitrix, pestana } = await despuesDelCambio(db, m, hecho, nota)
  const { data: dv2 } = await db.rpc('conta_bitrix_pestana_devueltos', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id })
  return json(200, { estado: 'ok', frase: c.frase, bitrix: enBitrix, pestana, devueltos: devueltosDe(dv2) })
}

const ACCIONES = new Set(['alta', 'baja', 'tarifa', 'solicitud'])
const hoyEnMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())

/**
 * GB (nº 9) · Un cambio desde la pestaña: lo hace Sumied (conta_bitrix_pestana_hacer,
 * con las funciones de la ficha del G04, como la persona) y DESPUÉS se
 * actualiza la ficha en Bitrix24 (la «Cuota mensual» y, desde el nº 13,
 * «Trabajadores» y «Estado del cobro»), con el token de quien
 * mira (sus permisos de Bitrix24), sin pisar un dato cambiado allí.
 */
async function hacer(cuerpo: Record<string, unknown>): Promise<Response> {
  const m = await quienMira(cuerpo)
  if (!m.ok) return m.respuesta
  const accion = typeof cuerpo.accion === 'string' && ACCIONES.has(cuerpo.accion) ? cuerpo.accion : null
  const datos = cuerpo.datos && typeof cuerpo.datos === 'object' && !Array.isArray(cuerpo.datos) ? cuerpo.datos as Record<string, unknown> : null
  if (!accion || !datos) return json(400, { estado: 'no_se_pudo', frase: 'No se sabe qué cambiar.' })
  // BS2 · Un precio de un mes o de unos meses cambia lo que paga el cliente: hasta BS6, solo en la ficha de prueba (la 1495). Lo dice
  // el servidor, no la pantalla: una petición a mano a otra ficha no pasa.
  if (accion === 'tarifa' && datos.duracion !== undefined && !['siempre', 'mes', 'meses'].includes(String(datos.duracion))) {
    return json(200, { estado: 'no_se_pudo', frase: 'No se sabe cuánto dura ese precio.' })
  }
  if (accion === 'tarifa' && (datos.duracion === 'mes' || datos.duracion === 'meses') && !conCobrosNuevos(m.portal, m.tipo, m.id)) {
    return json(200, { estado: 'no_se_pudo', frase: 'Un precio de un mes o de unos meses, por ahora, solo se puede poner en la ficha de prueba.' })
  }

  const db = baseDeDatos()
  // nº 9, punto 5 · «Hacerla» (lo que pide el cliente en su portal): con la función de Code 3.
  const { data, error } = accion === 'solicitud'
    ? await db.rpc('conta_bitrix_pestana_portal', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id,
        p_solicitud: typeof datos.solicitud === 'string' ? datos.solicitud : null, p_servicio: typeof datos.servicio === 'string' ? datos.servicio : null })
    : await db.rpc('conta_bitrix_pestana_hacer', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id, p_accion: accion, p_datos: datos })
  if (error) return json(500, { estado: 'error', frase: 'No se ha podido guardar en Sumied. No ha cambiado nada.' })
  const r = (data ?? {}) as Record<string, unknown>
  if (r.estado !== 'ok') return json(200, { estado: r.estado ?? 'no_se_pudo', frase: typeof r.frase === 'string' ? r.frase : FRASES[String(r.estado)] ?? 'No se ha podido hacer.' })

  const inicio = Date.now()
  const { enBitrix, pestana } = await despuesDelCambio(db, m, r, notaDelCambio(accion, accion === 'solicitud' ? { ...datos, nombre: r.nombre, tipo: r.tipo } : datos, String(r.frase ?? '')),
    accion === 'tarifa' && (datos.duracion === 'mes' || datos.duracion === 'meses'))
  // nº 13 · «Deshacer»: si lo último de hoy con las líneas del cliente es justo este cambio (Code 1, #562).
  const deshacer = await loQueSePuedeDeshacer(db, m, r, OPERACION_DE[accion === 'solicitud' ? String(r.tipo ?? 'alta') : accion], inicio)
  return json(200, { estado: 'ok', frase: r.frase, cambio: r.cambio, id: r.id ?? null, bitrix: enBitrix, pestana, deshacer })
}

/** Qué operación de las líneas (conta_linea_operaciones_hoy) es cada acción de la pestaña; un precio especial no toca líneas. */
const OPERACION_DE: Record<string, string | undefined> = { alta: 'alta', baja: 'baja', tarifa: 'nivel' }

/** nº 13 · Lo último de hoy, si es este cambio y se puede deshacer; si no, null. */
async function loQueSePuedeDeshacer(db: ReturnType<typeof baseDeDatos>, m: Extract<Mira, { ok: true }>, r: Record<string, unknown>, tipo: string | undefined, inicio: number) {
  if (!tipo || !r.empresa) return null
  const { data } = await db.rpc('conta_bitrix_pestana_deshacer', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id, p_empresa: r.empresa, p_cuando: null })
  const d = (data ?? {}) as { estado?: string; operaciones?: { cuando: string; tipo: string; frase: string; puede: boolean }[] }
  const ultima = d.estado === 'ok' ? d.operaciones?.[0] : undefined
  if (!ultima || !ultima.puede || ultima.tipo !== tipo || Date.parse(ultima.cuando) < inicio - 60_000) return null
  return { cuando: ultima.cuando, frase: ultima.frase }
}

/** nº 13 · «Deshacer» desde la pestaña: lo deshace Sumied (con la función de Code 1, como la persona) y Bitrix24 se pone al día, igual que al guardar. */
async function deshacer(cuerpo: Record<string, unknown>): Promise<Response> {
  const m = await quienMira(cuerpo)
  if (!m.ok) return m.respuesta
  const empresa = typeof cuerpo.empresa === 'string' ? cuerpo.empresa : null
  const cuando = typeof cuerpo.cuando === 'string' && !Number.isNaN(Date.parse(cuerpo.cuando)) ? cuerpo.cuando : null
  if (!empresa || !cuando) return json(400, { estado: 'no_se_pudo', frase: 'No se sabe qué deshacer.' })
  const db = baseDeDatos()
  const { data, error } = await db.rpc('conta_bitrix_pestana_deshacer', { p_portal: m.portal, p_correo: m.correo, p_tipo: m.tipo, p_id: m.id, p_empresa: empresa, p_cuando: cuando })
  if (error) return json(500, { estado: 'error', frase: 'No se ha podido deshacer en Sumied. No ha cambiado nada.' })
  const r = (data ?? {}) as Record<string, unknown>
  if (r.estado !== 'ok') return json(200, { estado: r.estado ?? 'no_se_pudo', frase: typeof r.frase === 'string' ? r.frase : FRASES[String(r.estado)] ?? 'No se ha podido deshacer.' })
  const { enBitrix, pestana } = await despuesDelCambio(db, m, r, notaDelCambio('deshacer', {}, String(r.frase ?? '')))
  return json(200, { estado: 'ok', frase: r.frase, cambio: r.cambio, bitrix: enBitrix, pestana })
}

/**
 * Después de un cambio en Sumied (hacer o deshacer): la ficha de Bitrix24 al
 * día (cuota, Trabajadores, Estado del cobro), la nota en el historial, los
 * choques a «Pendiente de revisar» y lo apuntado.
 */
async function despuesDelCambio(db: ReturnType<typeof baseDeDatos>, m: Extract<Mira, { ok: true }>, r: Record<string, unknown>, nota: string, sinCuota = false) {
  // Lo de Sumied, otra vez (con el cambio): para la pestaña y para la cuota del mes que viene.
  const l = await lectura(db, m)
  const pestana = l.ok ? l.d : null
  const b = (r.bitrix ?? {}) as { campo?: string | null; conocida?: string | null; escrita?: string | null }
  let enBitrix: Record<string, unknown>
  if (m.tipo !== 'empresa') {
    enBitrix = { hecho: 'nada', texto: 'En la ficha de un contacto no se tocan los campos de la empresa.' }
  } else if (!pestana) {
    enBitrix = { hecho: 'nada', texto: 'No se ha podido leer el recibo nuevo: Bitrix24 no se ha tocado.' }
  } else {
    const mes = mesSiguiente(hoyEnMadrid())
    // nº 13 · Los campos que rellena Sumied (Trabajadores, Estado del cobro): cuáles son en el mapa y lo último escrito.
    const { data: campos } = await db.rpc('conta_bitrix_pestana_campos', { p_cambio: r.cambio })
    enBitrix = await fichaEnBitrix(m, b, (campos ?? {}) as Campos, {
      // BS2 · Un precio de un mes o de unos meses no es la cuota de siempre: la casilla no se toca (de ella se ocupa BS4).
      cuotaCent: sinCuota ? null : totalDelRecibo(pestana.clientes, String(r.cliente), String(r.empresa), mes),
      trabajadores: trabajadoresDelRecibo(pestana.clientes, String(r.cliente), String(r.empresa), mes),
      estado: estadoDelCobro(pestana.ficha, String(r.empresa)),
    })
  }
  // nº 13, punto 3 · Una nota corta en el historial de la ficha de Bitrix24 (empresa o contacto), con el token de quien mira.
  enBitrix.nota = await notaEnLaFicha(m, nota)
  if ((enBitrix.nota as { hecho?: string }).hecho === 'escrita') enBitrix.texto = `${enBitrix.texto} · Nota en el historial de la ficha.`

  // nº 13, punto 2 · Un choque con Bitrix24 (un dato cambiado allí, que no se pisa) va a «Pendiente de revisar» del cliente.
  const { choques, escritos } = choquesDe(enBitrix)
  if ((choques.length || escritos.length) && r.empresa) {
    const { data: pend } = await db.rpc('conta_bitrix_pestana_choque', { p_cambio: r.cambio, p_empresa: r.empresa, p_choques: choques, p_escritos: escritos })
    const p = (pend ?? {}) as { apuntadas?: number; porque?: string }
    if (choques.length && !p.apuntadas) enBitrix.texto = `${enBitrix.texto} (No se ha podido llevar a «Pendiente de revisar»${p.porque ? `: ${p.porque}` : ''}.)`
  }
  await db.rpc('conta_bitrix_pestana_bitrix', { p_cambio: r.cambio, p_resultado: enBitrix })
  return { enBitrix, pestana }
}

/** nº 13, punto 3 · La nota en el historial de la ficha (crm.timeline.comment.add): si Bitrix24 no la deja, se dice y no pasa nada más. */
async function notaEnLaFicha(m: Extract<Mira, { ok: true }>, texto: string): Promise<{ hecho: 'escrita' | 'no'; texto: string; id?: unknown; porque?: string }> {
  try {
    const r = await bitrix(m.portal, 'crm.timeline.comment.add', m.auth, {
      fields: { ENTITY_ID: Number(m.id), ENTITY_TYPE: m.tipo === 'empresa' ? 'company' : 'contact', COMMENT: texto },
    }) as { result?: unknown; error?: string } | null
    return r?.result ? { hecho: 'escrita', texto, id: r.result } : { hecho: 'no', texto, porque: String(r?.error ?? 'sin respuesta').slice(0, 40) }
  } catch (e) {
    return { hecho: 'no', texto, porque: e instanceof Error ? e.name : 'error' }
  }
}

type Campos = Record<string, { campo?: string | null; escrita?: string | null }>
const NOMBRE_DEL_CAMPO: Record<string, string> = { trabajadores: 'Trabajadores', estado_cobro: 'Estado del cobro' }

/**
 * La ficha de la empresa en Bitrix24 después de un cambio: la «Cuota mensual»
 * (nº 9) y, desde el nº 13, «Trabajadores» y «Estado del cobro». Una lectura
 * (crm.company.get) y una escritura (crm.company.update) con los que tocan.
 * Cada campo se decide solo: nunca se pisa un dato cambiado en Bitrix24.
 */
async function fichaEnBitrix(m: Extract<Mira, { ok: true }>, b: { campo?: string | null; conocida?: string | null; escrita?: string | null },
  campos: Campos, nuevo: { cuotaCent: number | null; trabajadores: number | null; estado: string }): Promise<Record<string, unknown>> {
  try {
    const codigos = [b.campo, ...Object.values(campos).map((c) => c.campo)].filter((x): x is string => !!x)
    if (!codigos.length) return { hecho: 'nada', texto: 'Bitrix24 no se ha tocado: el mapa de Bitrix24 no tiene la «Cuota mensual» ni los campos de Sumied.' }
    const ficha = await bitrix(m.portal, 'crm.company.get', m.auth, { id: m.id }) as { result?: Record<string, unknown>; error?: string } | null
    if (!ficha?.result) return { hecho: 'nada', campo: b.campo ?? null, texto: `Bitrix24 no ha dejado leer la ficha${ficha?.error ? ` (${String(ficha.error).slice(0, 40)})` : ''}: no se ha tocado.` }
    const actual = ficha.result
    const escribir: Record<string, string> = {}
    const escritos: string[] = []
    const choques: string[] = []
    const out: Record<string, unknown> = { campo: b.campo ?? null, campos: {} as Record<string, unknown> }

    const q = nuevo.cuotaCent === null ? { hacer: 'nada' as const, porque: 'un precio de unos meses no cambia la cuota de siempre' }
      : queHacerConLaCuota({ campo: b.campo ?? null, actual: actual[b.campo ?? ''], conocida: b.conocida ?? null, escrita: b.escrita ?? null, nuevoCent: nuevo.cuotaCent })
    if (q.hacer === 'escribir') { escribir[b.campo!] = q.valor; out.escrito = q.valor; escritos.push(`Cuota del mes ${q.valor} €`) }
    if (q.hacer === 'choque') {
      Object.assign(out, { en_bitrix: q.enBitrix, sumied: q.sumied })
      choques.push(`En Bitrix24 alguien ha cambiado la cuota a ${q.enBitrix}: no se ha pisado. Sumied dice ${q.sumied}; queda en «Pendiente de revisar».`)
    }
    const valores: Record<string, string | null> = { trabajadores: nuevo.trabajadores === null ? null : String(nuevo.trabajadores), estado_cobro: nuevo.estado }
    for (const [clave, c] of Object.entries(campos)) {
      const valor = valores[clave]
      if (!c.campo || valor === null || valor === undefined) continue
      const t = queHacerConElTexto({ campo: c.campo, actual: actual[c.campo], escrita: c.escrita ?? null, nuevo: valor })
      const nombre = NOMBRE_DEL_CAMPO[clave] ?? clave
      if (t.hacer === 'escribir') {
        escribir[c.campo] = t.valor
        ;(out.campos as Record<string, unknown>)[clave] = { hecho: 'escrito', campo: c.campo, escrito: t.valor }
        escritos.push(`${nombre} ${t.valor}`)
      } else if (t.hacer === 'choque') {
        ;(out.campos as Record<string, unknown>)[clave] = { hecho: 'choque', campo: c.campo, en_bitrix: t.enBitrix, sumied: t.sumied }
        choques.push(`En Bitrix24 alguien ha cambiado «${nombre}» a «${t.enBitrix}»: no se ha pisado. Sumied dice «${t.sumied}»; queda en «Pendiente de revisar».`)
      }
    }
    if (Object.keys(escribir).length) {
      const u = await bitrix(m.portal, 'crm.company.update', m.auth, { id: m.id, fields: escribir }) as { result?: unknown; error?: string } | null
      if (!u?.result) {
        return { hecho: choques.length ? 'choque' : 'nada', campo: b.campo ?? null,
          texto: [`Bitrix24 no ha dejado guardar${u?.error ? ` (${String(u.error).slice(0, 40)})` : ''}.`, ...choques].join(' ') }
      }
    }
    const hecho = choques.length ? 'choque' : escritos.length ? 'escrito' : 'nada'
    const texto = [escritos.join(' · '), ...choques].filter(Boolean).join(' ') || `Bitrix24 no se ha tocado: ${q.hacer === 'nada' ? q.porque : 'ya lo tiene'}.`
    return { ...out, hecho, texto }
  } catch (e) {
    return { hecho: 'nada', texto: `Bitrix24 no contesta (${e instanceof Error ? e.name : 'error'}): no se ha tocado.` }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { estado: 'error', frase: 'Solo POST.' })
  const url = new URL(req.url)
  const paso = url.searchParams.get('paso')
  try {
    if (paso === 'pestana' || paso === 'instalar') {
      const l = leerLlegada(await formulario(req), url.searchParams)
      if (paso === 'instalar') {
        if (l.auth && l.portal && portalPermitido(l.portal)) {
          const aqui = `${Deno.env.get('SUPABASE_URL')}/functions/v1/conta-bitrix-pestana`
          const fallos = await engancharPestana(l.portal, l.auth, aqui)
          // R18d · El portal queda unido a su cuenta de Sumied (una sola vez): todas sus personas ven la pestaña, solo leyendo.
          if (!fallos.length) {
            const yo = usuarioDeBitrix(await bitrix(l.portal, 'user.current', l.auth).catch(() => null))
            const { data: u } = await baseDeDatos().rpc('conta_bitrix_portal_unir', { p_portal: l.portal, p_quien: yo?.nombre ?? null })
            console.log(JSON.stringify({ r18d: 'portal_unido', estado: (u as { estado?: string } | null)?.estado ?? 'error' }))
          }
          // GBd · El plan B, en pruebas: la ficha común con la sección «Cuota y facturación (la pone Sumied)» (seccion.ts).
          if (seccionEnEstePortal(l.portal)) {
            const portal = l.portal, auth = l.auth
            const { data: con } = await baseDeDatos().from('conta_crm').select('mapa, campos_medidos').eq('crm', 'bitrix24').eq('portal', portal).maybeSingle()
            const c0 = (con ?? {}) as { mapa?: unknown; campos_medidos?: unknown }
            const seccion = await ponerSeccionSumied(portal, camposDeSumied(c0.mapa, c0.campos_medidos), (metodo, c) => bitrix(portal, metodo, auth, c))
            console.log(JSON.stringify({ gbd: 'seccion_sumied', fallos: seccion }))
            fallos.push(...seccion)
          }
          if (fallos.length) return irA(`${PAGINA}#instalar=fallo&que=${encodeURIComponent(fallos.join(' · '))}`)
        }
        return irA(direccionDeLaPagina(PAGINA, { ...l, tipo: null, id: null }, true))
      }
      return irA(direccionDeLaPagina(PAGINA, l))
    }
    const cuerpo = await req.json().catch(() => null) as Record<string, unknown> | null
    if (cuerpo?.paso === 'leer') return await leer(cuerpo)
    if (cuerpo?.paso === 'red') return await red(cuerpo, req)
    if (cuerpo?.paso === 'hacer' && cuerpo.accion === 'devuelto') return await devuelto(cuerpo, req.headers.get('origin'))
    if (cuerpo?.paso === 'hacer' && cuerpo.accion === 'suelto') return await suelto(cuerpo)
    if (cuerpo?.paso === 'hacer' && cuerpo.accion === 'servicio') return await anadir(cuerpo)
    if (cuerpo?.paso === 'hacer' && cuerpo.accion === 'invitar') return await invitar(cuerpo, req.headers.get('origin'))
    if (cuerpo?.paso === 'hacer' && cuerpo.accion === 'contestar') return await contestar(cuerpo)
    if (cuerpo?.paso === 'hacer') return await hacer(cuerpo)
    if (cuerpo?.paso === 'portal') return await portal(cuerpo)
    if (cuerpo?.paso === 'deshacer') return await deshacer(cuerpo)
    return json(400, { estado: 'error', frase: 'No se sabe qué hacer.' })
  } catch (e) {
    console.error('conta-bitrix-pestana', e instanceof Error ? e.message : e)
    return json(500, { estado: 'error', frase: 'No se ha podido abrir la pestaña. Vuelve a intentarlo en un momento.' })
  }
})
