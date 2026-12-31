// supabase/functions/conta-cobro-aviso/index.ts
//
// C2 (16/12) · EL AVISO DE CARGO: manda por el Gmail de la empresa el correo con la nota de cargo (NC-AAAA-nnnnn, C1) antes del
// cargo. Lo llama una persona (administrador o encargado de la cuenta) desde «Revisar el cobro». Lo de dentro, puro y probado:
// _shared/cobro/avisoDeCargo.ts. Sin migración: el envío se apunta como evento del recibo (conta_recibo_evento, tipo 'aviso_cargo').
//
//   { accion: 'prueba', empresa, mes, recibo? }  → UN correo al correo de quien pulsa («[PRUEBA]»); no cuenta ni se apunta como enviado.
//   { accion: 'enviar', empresa, mes }            → a cada cliente con nota numerada, aprobada y sin parar que no tenga ya su aviso.
//   TE3b · { accion: 'extra_prueba' | 'extra_enviar', empresa, nota, confirmar? } → el aviso de la nota de un trabajo extra (./extra.ts).
//   PAU1 (24/12) · Ya no hay un correo aparte del cambio (cambio_prueba / cambio_enviar): el mes en que Sumied pasa a cobrar, este mismo
//        aviso explica la pausa de GoCardless (./pausas.ts). Por eso se manda ANTES de pausar.
//
// CUATRO CERROJOS para un cliente de verdad (Julio, 16/12: «nada a clientes sin mi OK»; los reales salen el 29/12 tras su sí):
//   1) la empresa tiene que estar en el secreto AVISO_CARGO_REAL (ids separados por comas; lo pone Julio);
//   2) lo pulsa una persona con su sesión, con «confirmar: true» (la pantalla lo pide con su confirmación): ningún proceso programado puede, salvo
//      con una orden (UB1): el «Sí» del cobro del mes, que dice a quién y por cuánto. La pide conta-cobro-mes con x-cron-secret y { orden, ids };
//      solo salen los avisos de ese «Sí», cada uno con su permiso apuntado antes de mandarlo (_shared/cobro/permisoOrden.ts);
//   3) esa persona (o quien dijo el «Sí») es Julio (./autoriza.ts; 24/12: «antes de cualquier correo al cliente tengo que autorizar ese envío»);
//   4) la cuenta no es de demo (cuentaPuedeSalir; en la demo, solo al buzón de pruebas).
// Contesta siempre 200 con { ok, texto, enviados, ... } en palabras (regla 8), salvo sesión (401), permiso (403) o datos (400).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { credencialesGoogle, enviarPorGmail, nombreVisible } from '../_shared/gmail/gmail.ts'
import { accesoDeLaEmpresa, type Piezas as PiezasGmail } from '../_shared/gmail/conexion.ts'
import { CID_LOGO, logoDeLaFirma, viasDeCatalogo, type LogoAviso } from '../_shared/cobros/avisoCorreo.ts'
import { hoyEnMadrid, plantillaDe } from '../_shared/cobros/plantillaAviso.ts'
import { clasificar } from '../_shared/cobros/impagados.ts'
import { recargoDevuelto } from '../_shared/cobros/recobro.ts'
import { cuotasDeLaBase, desgloseDelCliente, leerExtrasDesglose, pagadasOtraViaDe, type LectorBd } from '../_shared/cobros/desgloseCarta.ts'
import { avisoRealAbierto, cantidadYPrecio, componerAvisoDeCargo, ddmm, domiciliacionEnUso, errorDeCuadre, euros, fechaDeCargo, lineaAparte, type DatosAviso, type LineaAviso } from '../_shared/cobro/avisoDeCargo.ts'
import { tratoDe } from '../_shared/cobro/periodoServicios.ts'
import { MANDATO_QUE_COBRA } from '../_shared/cobro/gocardless.ts'
import { AVISO_DUDOSO } from '../_shared/cobro/ordenUnica.ts'
import { apuntar, ordenQueImpide, ordenQueManda, permiso, queHacerConElAviso, type OrdenEnMarcha, type Que } from '../_shared/cobro/permisoOrden.ts'
import { SOLO_JULIO, puedeAutorizar } from './autoriza.ts'
import { avisoDelExtra } from './extra.ts'
import { deudaDelAviso, suscripcionesQueSePausan } from './pausas.ts'
import { notasRepetidas } from './repetidos.ts'
import { segundasDirecciones } from './segundaDireccion.ts'
import { conVariasCuotas, cuotasDelRecibo } from './variasCuotas.ts'

const URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const WEB = 'https://app.sumied.com'
const MES = /^\d{4}-(0[1-9]|1[0-2])$/
const UUID = /^[0-9a-f-]{36}$/i
type Fila = Record<string, unknown>

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const cent = (v: unknown) => Math.round(Number(v ?? 0))

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'usa POST' }, 405)
  const persona = createClient(URL, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
  let c: Fila = {}
  try { c = (await req.json()) as Fila } catch { /* vacío */ }
  // UB1 · Con el secreto del servidor solo se hace una cosa: enviar los avisos de una orden. Lo demás lo pide una persona.
  const secreto = Deno.env.get('CRON_SECRET') ?? ''
  const esServidor = secreto !== '' && req.headers.get('x-cron-secret') === secreto
  if (esServidor && (c.accion !== 'enviar' || !c.orden || !Array.isArray(c.ids))) return json({ error: 'El servidor solo manda los avisos de un cobro confirmado.' }, 403)
  if (!esServidor && c.orden) return json({ error: 'Los avisos de un cobro confirmado los manda el servidor.' }, 403)
  const { data: u } = esServidor ? { data: { user: null } } : await persona.auth.getUser()
  if (!u?.user && !esServidor) return json({ error: 'Hay que entrar para mandar los avisos de cargo.' }, 401)
  // PAU1 · Una pantalla abierta de antes todavía puede pedirlo: no sale nada.
  if (c.accion === 'cambio_prueba' || c.accion === 'cambio_enviar') {
    return json({ ok: false, texto: 'No ha salido nada: el aviso del cambio ya no se manda aparte. Lo explica el aviso de cargo del mes. Actualiza la página.', enviados: 0 })
  }
  // TE3b · El aviso de cargo de la nota de un trabajo extra (./extra.ts): mismos cerrojos, nada del mes.
  if (u?.user && (c.accion === 'extra_prueba' || c.accion === 'extra_enviar') && UUID.test(String(c.empresa ?? ''))) {
    const empresaX = String(c.empresa)
    const adminX = createClient(URL, SERVICIO, { auth: { persistSession: false } })
    const { data: empX } = await adminX.from('company').select('account_id, legal_name, trade_name, color, logo_path, fiscal_city').eq('id', empresaX).maybeSingle()
    if (!empX) return json({ error: 'No se encuentra la empresa.' }, 400)
    const { data: puedeX } = await persona.rpc('current_user_is_admin_or_manager_of', { p_account_id: String(empX.account_id) })
    if (puedeX !== true) return json({ error: 'Solo un administrador o un encargado de la cuenta manda el aviso de cargo.' }, 403)
    try { return json(await avisoDelExtra(adminX, persona, u.user, empresaX, empX as Fila, c)) }
    catch (e) { return json({ ok: false, texto: `No se sabe si ha salido: ${e instanceof Error ? e.message : String(e)}. Mira en «Enviados» del Gmail de la empresa antes de repetirlo.`, enviados: 0 }) }
  }
  const accion = c.accion === 'enviar' ? 'enviar' : c.accion === 'prueba' ? 'prueba' : ''
  const empresa = String(c.empresa ?? ''), mes = String(c.mes ?? ''), reciboPedido = typeof c.recibo === 'string' ? c.recibo : ''
  if (!accion || !UUID.test(empresa) || !MES.test(mes) || (reciboPedido && !UUID.test(reciboPedido))) return json({ error: 'Falta la acción (prueba o enviar), la empresa o el mes (AAAA-MM).' }, 400)

  const idsMarcados = Array.isArray(c.ids) ? (c.ids as unknown[]).map(String).filter((x) => UUID.test(x)) : null
  if (accion === 'enviar' && !idsMarcados) return json({ ok: false, texto: 'Falta la lista de recibos marcados: actualiza la página y vuelve a intentarlo. No se ha mandado ningún aviso.', enviados: 0 })
  if (idsMarcados && idsMarcados.length === 0) return json({ ok: false, texto: 'No hay ningún recibo marcado: no se ha mandado ningún aviso.', enviados: 0 })

  const admin = createClient(URL, SERVICIO, { auth: { persistSession: false } })
  const { data: emp, error: eEmp } = await admin.from('company').select('account_id, legal_name, trade_name, color, logo_path, fiscal_city').eq('id', empresa).maybeSingle()
  if (eEmp || !emp) return json({ error: 'No se encuentra la empresa.' }, 400)
  const cuenta = String(emp.account_id)
  let orden: OrdenEnMarcha | null = null
  if (esServidor) {
    const o = await ordenQueManda(admin, c.orden, empresa, cuenta, mes)
    if ('porque' in o) return json({ ok: false, texto: o.porque, enviados: 0 })
    orden = o
  } else {
    const { data: puede } = await persona.rpc('current_user_is_admin_or_manager_of', { p_account_id: cuenta })
    if (puede !== true) return json({ error: 'Solo un administrador o un encargado de la cuenta manda los avisos de cargo.' }, 403)
  }
  const quienId = orden ? orden.porId : u!.user!.id
  // Lo que lee la persona con su sesión, en una orden lo lee el servidor.
  const lector = orden ? admin : persona
  const correoDeQuien = txt(u?.user?.email)
  const prueba = accion === 'prueba'
  const dilo = (texto: string, extra: Fila = {}) => json({ ok: false, texto, enviados: 0, ...extra })

  // PAU4 · Las copias a la dirección de GoCardless que no consta que hayan salido: se dicen aunque después falle otra cosa.
  const sinCopia: string[] = []
  // Los que SÍ salieron y no quedaron apuntados: repetirlos los mandaría dos veces, así que se dicen todos y siempre.
  const sinApunte: string[] = []
  const fraseSinApunte = () => (sinApunte.length ? ` OJO, no repitas estos: SÍ salieron, pero no han quedado apuntados: ${sinApunte.join('; ')}. Avisa a quien lleve el sistema.` : '')
  const fraseSinCopia = () => (sinCopia.length ? ` El aviso salió, pero no consta su copia a la dirección de GoCardless de: ${sinCopia.join('; ')}. Míralo en «Enviados» y, si no está, reenvíaselo a mano.` : '')
  try {
    // Cerrojos de un envío de verdad.
    const deVerdad = await cuentaPuedeSalir(admin, cuenta)
    const buzon = txt(Deno.env.get('CORREO_BUZON_PRUEBAS'))
    if (!prueba) {
      if (!orden && c.confirmar !== true) return dilo('No ha salido nada: falta la confirmación de una persona.')
      const enMarcha = orden ? null : await ordenQueImpide(admin, empresa)
      if (enMarcha) return dilo(enMarcha)
      if (deVerdad && !avisoRealAbierto(Deno.env.get('AVISO_CARGO_REAL'), empresa)) return dilo('No ha salido nada: los avisos de cargo a clientes de esta empresa aún están cerrados (los abre Julio). Puedes mandarte una prueba.')
      if (deVerdad && !(await puedeAutorizar(admin, quienId))) return dilo(SOLO_JULIO)
    }
    if (prueba && !correoDeQuien) return dilo('No ha salido: no consta tu correo para mandarte la prueba.')
    if (!deVerdad && !buzon) return dilo('No ha salido: en la demo solo va al buzón de pruebas, y no hay ninguno puesto.')

    // Por dónde sale: el Gmail de la empresa, conectado y con su dirección comprobada.
    const { data: g } = await admin.from('conta_envio_gmail').select('estado, desde, desde_comprobado_at, nombre_remitente').eq('company_id', empresa).maybeSingle()
    if (g?.estado !== 'conectada') return dilo('No ha salido nada: el Gmail de la empresa no está conectado. Se conecta en Ajustes › Ejercicio.')
    const desde = txt(g.desde)
    if (!desde || !g.desde_comprobado_at) return dilo('No ha salido nada: falta comprobar desde qué dirección sale el correo de la empresa (Ajustes › Ejercicio).')

    // La cara: plantilla, color, logo (el de la firma del envío y, si no, el de Ajustes), formas de pago, cuenta para transferir.
    const { data: aj } = await admin.from('conta_recobro_ajuste').select('plantilla').eq('company_id', empresa).maybeSingle()
    const plantilla = plantillaDe(aj?.plantilla)
    const { data: fi } = await admin.from('conta_envio_firma').select('activa, logo_tipo, logo_b64, direccion, lema').eq('company_id', empresa).maybeSingle()
    let logo: LogoAviso | null = logoDeLaFirma(fi)
    const ruta = txt(emp.logo_path)
    if (!logo && ruta) {
      const { data: b, error: eL } = await admin.storage.from('company-logos').download(ruta)
      if (eL || !b) throw new Error(`no se ha podido bajar el logo de la empresa${eL ? `: ${eL.message}` : ''}`)
      logo = { bytes: new Uint8Array(await b.arrayBuffer()), tipo: b.type || (/\.jpe?g$/i.test(ruta) ? 'image/jpeg' : 'image/png') }
    }
    const { data: formas, error: eF } = await lector.rpc('conta_formas_pago', { p_company: empresa })
    if (eF) throw new Error(`No se han podido leer las formas de pago: ${eF.message}`)
    const vias = viasDeCatalogo(formas)
    // La domiciliación no depende de «En el aviso» (eso es del recobro): si la empresa la usa, el cliente con mandato tiene que saberlo.
    const domicilia = domiciliacionEnUso(formas)
    const { data: bancos } = await admin.from('treasury_account').select('iban, is_default').eq('company_id', empresa).eq('kind', 'bank').eq('is_active', true).not('iban', 'is', null).order('is_default', { ascending: false })
    const iban = txt((bancos ?? [])[0]?.iban)
    const nombreEmpresa = txt(emp.trade_name) ?? txt(emp.legal_name) ?? 'la empresa'

    // Los recibos: con nota numerada, aprobados y sin parar.
    let q = admin.from('conta_recibo').select('id, party_id, mes, lineas, total_cent, cobrar_cent, numero, estado, decision, parado, cargo_el').eq('company_id', empresa).eq('mes', mes)
      .not('numero', 'is', null).eq('decision', 'aprobado').in('estado', ['preparado', 'enviado', 'en_el_banco'])
    if (reciboPedido) q = q.eq('id', reciboPedido)
    // SEL2 · La selección manda: con «ids» solo se avisa a los recibos marcados; los demás quedan pendientes, sin aviso.
    if (idsMarcados) q = q.in('id', idsMarcados)
    const { data: recibos, error: eR } = await q.order('numero')
    if (eR) throw new Error(`No se han podido leer las notas de cargo: ${eR.message}`)
    let lista = ((recibos ?? []) as Fila[]).filter((r) => Array.isArray(r.parado) ? r.parado.length === 0 : true)
    if (lista.length === 0) return dilo('No hay notas de cargo numeradas, aprobadas y sin parar de ese mes: primero «Emitir notas».')
    if (prueba && !reciboPedido) lista = lista.slice(0, 1)

    const { data: mesFila } = await admin.from('conta_cobro_mes').select('cargo_el').eq('company_id', empresa).eq('mes', mes).maybeSingle()
    // Ya avisados (un envío de verdad se apunta una vez por nota).
    const ids = lista.map((r) => String(r.id))
    const { data: yaAvisados } = await admin.from('conta_recibo_evento').select('recibo_id').eq('tipo', 'aviso_cargo').in('recibo_id', ids)
    const ya = new Set(((yaAvisados ?? []) as Fila[]).map((x) => String(x.recibo_id)))

    // La situación de la cuenta de cada cliente (lo que deben de antes), una sola lectura.
    const { data: imp, error: eI } = await lector.rpc('conta_impagados', { p_company: empresa, p_hoy: null })
    if (eI) throw new Error(`No se ha podido leer lo pendiente: ${eI.message}`)
    const b = (imp ?? {}) as { hoy?: string; cuotas?: Fila[]; cobros_sin_cuota?: Fila[]; ajustes?: { recargo_cent?: number | null } }
    const { cuotas, sinCuota } = cuotasDeLaBase(b.cuotas ?? [], b.cobros_sin_cuota ?? [])
    const cs = clasificar(cuotas, sinCuota, b.hoy ?? hoyEnMadrid(), recargoDevuelto(b.ajustes?.recargo_cent).totalCent)

    const gmail: PiezasGmail = {
      f: fetch, cred: credencialesGoogle(Deno.env.get('GOOGLE_GMAIL_CLIENT_ID'), Deno.env.get('GOOGLE_GMAIL_CLIENT_SECRET')),
      ahora: () => new Date(), aleatorio: () => crypto.randomUUID().replace(/-/g, ''), sha256: async () => '',
      leer: async () => null, porHuella: async () => null, guardar: async () => {}, ponerSecreto: async () => {},
      secreto: async (e) => {
        const { data, error } = await admin.rpc('conta_envio_gmail_secreto', { p_company: e })
        if (error) throw new Error(`No se ha podido leer el permiso de Google: ${error.message}`)
        return typeof data === 'string' && data ? data : null
      },
      quitar: async (e, estado, motivo, qn) => { await admin.rpc('conta_envio_gmail_quitar', { p_company: e, p_estado: estado, p_motivo: motivo, p_quien_nombre: qn }) },
    }
    const acceso = await accesoDeLaEmpresa(gmail, empresa)
    if (!acceso.ok) return dilo(`No ha salido nada: ${acceso.texto}`, { reconectar: acceso.reconectar })

    const quien = txt((await admin.from('user_profiles').select('display_name').eq('user_id', quienId).eq('account_id', cuenta).maybeSingle()).data?.display_name) ?? 'Una persona de la cuenta'
    const hoy = hoyEnMadrid()
    const resultado: { numero: string; cliente: string; ok: boolean; texto: string }[] = []
    // CUO2 · Lo aprobado manda: no se avisa de una nota cuyo cliente no está en lo aprobado, con otro importe u otros conceptos, o con una cuota cambiada tras aprobar.
    const { data: frenaCuo, error: eCuo } = await admin.rpc('conta_cuota_frenan_mapa', { p_company: empresa, p_mes: mes })
    // Tras una vuelta atrás de CUO2 la función ya no existe: entonces no hay candado que mirar (como antes de CUO2).
    if (eCuo && !/conta_cuota_frenan_mapa/.test(eCuo.message)) throw new Error(`no se ha podido comprobar lo aprobado: ${eCuo.message}`)
    const frenaCuota = (frenaCuo ?? {}) as Record<string, string>
    // EP1 · Ni de una nota cuya cuota ya repite un cargo suelto de GoCardless.
    const repetidas = prueba ? new Map<string, string>() : await notasRepetidas(admin, empresa, mes, lista)
    // PAU1 · A quién se le van a pausar ahora sus suscripciones de GoCardless: su aviso lo explica, y en el evento
    // queda de qué suscripciones (la pantalla de pausar lo mira antes de pausar).
    const sePausan = await suscripcionesQueSePausan(admin, empresa, mes, lista.map((r) => String(r.party_id)))
    let explican = 0, copias = 0
    // UB1 · En una orden, lo que no sale queda apuntado en ese cliente: «reintentar» si solo fue un fallo de lectura, «fuera» si no se le puede avisar.
    const enOrden = async (party: string, que: Que, porque: string) => { if (orden) await apuntar(admin, orden, party, 'aviso', que, porque) }
    let deLaOrden: { party: string; que: Que; porque: string } | null = null
    const apuntaElAnterior = async () => { if (deLaOrden) { const x = deLaOrden; deLaOrden = null; await enOrden(x.party, x.que, x.porque) } }

    for (const r of lista) {
      await apuntaElAnterior()
      const recibo = String(r.id), numero = String(r.numero), party = String(r.party_id)
      // Si ya tuviera el suyo por lo confirmado, la orden no lo pediría: es otro aviso, por otro importe.
      if (orden && ya.has(recibo)) { deLaOrden = { party, que: 'fuera', porque: 'ya tenía un aviso de cargo por otro importe' }; continue }
      if (!prueba && ya.has(recibo)) { resultado.push({ numero, cliente: '', ok: true, texto: 'ya tenía su aviso' }); continue }
      const { data: p } = await admin.from('party').select('name, tax_id').eq('id', party).maybeSingle()
      const { data: cf } = await admin.from('customer_fiscal').select('legal_name, tax_id_type, entity_kind').eq('party_id', party).maybeSingle()
      const cliente = txt(cf?.legal_name) ?? txt(p?.name) ?? 'cliente'
      const falla = (texto: string, que: Que = 'fuera') => { resultado.push({ numero, cliente, ok: false, texto }); deLaOrden = { party, que, porque: `su aviso no ha salido: ${texto.replace(/^no sale: /, '')}` } }
      if (!prueba && frenaCuota[party]) { falla(`no sale: ${frenaCuota[party]}`); continue }
      const repetida = repetidas.get(recibo)
      if (repetida) { falla(`no sale: ${repetida}`); continue }

      // El correo del cliente: el de la ficha, GoCardless o Bitrix (el mismo de los avisos de impagado).
      const { data: cor, error: eCor } = await admin.rpc('_conta_recobro_correo_de', { p_party: party, p_company: empresa })
      if (eCor) { falla(`no se ha podido leer su correo: ${eCor.message}`, 'reintentar'); continue }
      const correoCliente = txt((cor as Fila | null)?.correo)
      if (!prueba && !correoCliente) { falla('el cliente no tiene correo (ni en su ficha, ni en GoCardless ni en Bitrix)'); continue }

      // Las líneas y lo fiscal de la nota (C0), tal como se guardaron.
      const filas = (Array.isArray(r.lineas) ? r.lineas : []) as Fila[]
      const lineas: LineaAviso[] = []
      // Los trabajos sueltos sumados al recibo no llevan marca en la línea: se reconocen por su conta_linea.
      const idsLinea = filas.map((l) => String(l.asignacionId ?? '').replace(/^linea:/, '')).filter((x) => UUID.test(x))
      const { data: sl, error: eS } = idsLinea.length ? await admin.from('conta_linea').select('id').eq('company_id', empresa).eq('tipo', 'suelto').in('id', idsLinea) : { data: [], error: null }
      if (eS) { falla(`no se han podido leer sus conceptos: ${eS.message}`, 'reintentar'); continue }
      const sueltos = new Set(((sl ?? []) as Fila[]).map((x) => String(x.id)))
      let ivaPct = 0, retPct = 0, base = 0, iva = 0, ret = 0, conFiscal = 0
      for (const l of filas) {
        const f = (l.fiscal ?? null) as Fila | null
        const importe = f ? cent(f.baseCent) : cent(l.importeCent)
        const { cantidad, precioCent } = cantidadYPrecio(txt(l.cuenta), importe)
        lineas.push({ texto: String(l.texto ?? 'Servicio'), cantidad, precioCent, importeCent: importe, ...(lineaAparte(l, sueltos) ? { aparte: true } : {}) })
        if (f) { conFiscal++; base += cent(f.baseCent); iva += cent(f.ivaCent); ret += cent(f.retencionCent); ivaPct = Number(f.ivaPct ?? ivaPct); if (cent(f.retencionCent) > 0) retPct = Number(f.retencionPct ?? 0) }
      }
      if (conFiscal > 0 && conFiscal !== filas.length) { falla('la nota mezcla líneas con y sin IVA desglosado'); continue }
      const totalCent = cent(r.cobrar_cent ?? r.total_cent)
      const { data: dc, error: eD } = await admin.from('conta_cobro_dia_cargo').select('dia').eq('company_id', empresa).eq('party_id', party).maybeSingle()
      if (eD) { falla(`no se ha podido leer su día de cargo: ${eD.message}`, 'reintentar'); continue }
      const fechaComun = txt(r.cargo_el) ?? txt(mesFila?.cargo_el)
      // En una nota que ya tiene cargo manda la fecha que dio GoCardless: el día propio solo vale para la que está por cargar.
      const porCargar = r.estado === 'preparado'
      const cargoEl = fechaDeCargo(mes, porCargar ? Number(dc?.dia ?? 0) : 0, fechaComun)
      if (!cargoEl) { falla('la nota no tiene fecha de cargo (se pone al preparar el cobro)'); continue }

      // Lo que ya debía de antes.
      const x = await leerExtrasDesglose(lector as unknown as LectorBd, empresa, party, pagadasOtraViaDe(cs, party))
      const des = desgloseDelCliente(cs, party, x)
      // RS4 · Con un plan de pagos (o un pago a cuenta sin registrar), el correo del mes no pide la deuda entera. Si no se puede
      // saber, este aviso no sale.
      const { data: plan, error: eP } = await admin.rpc('_conta_recobro_plan_freno', { p_company: empresa, p_party: party })
      if (eP) { falla(`no se ha podido mirar su pago a plazos: ${eP.message}`, 'reintentar'); continue }
      const conPlan = !!plan
      const pendientes = des.lineas.filter((l) => l.pendienteCent > 0).map((l) => ({
        concepto: l.concepto, situacion: l.devuelto ? `Recibo devuelto el ${ddmm(l.devuelto)}` : 'Pendiente', importeCent: l.pendienteCent,
      }))

      // La cuenta domiciliada: las últimas cifras del mandato vivo del cliente (GoCardless da 2). Sin mandato vivo no se promete cargo.
      // Si no se puede leer, este aviso no sale: callar la domiciliación haría que pagara dos veces.
      let cuentaFinal: string | null = null
      let conMandato = false
      if (domicilia) {
        const { data: cc, error: eC } = await admin.from('conta_cobro_cliente').select('gc_cliente_id').eq('company_id', empresa).eq('party_id', party).maybeSingle()
        if (eC) { falla(`no se ha podido leer su ficha de cobro: ${eC.message}`, 'reintentar'); continue }
        if (cc?.gc_cliente_id) {
          const { data: m, error: eM } = await admin.from('conta_gc_mandato').select('cuenta_final').eq('company_id', empresa).eq('gc_cliente_id', String(cc.gc_cliente_id))
            .in('estado', [...MANDATO_QUE_COBRA]).order('creado', { ascending: false, nullsFirst: false }).limit(1).maybeSingle()
          if (eM) { falla(`no se ha podido leer su mandato: ${eM.message}`, 'reintentar'); continue }
          conMandato = !!m
          cuentaFinal = txt(m?.cuenta_final)
        }
      }
      const esPersona = tratoDe(cf?.entity_kind) === 'tu'
      // El saludo con nombre de pila no se adivina de un nombre fiscal (a veces va «apellidos nombre»): «Hola:» hasta que haya un campo.
      const primerNombre: string | null = null
      const datos: DatosAviso = {
        empresa: plantilla.nombre || nombreEmpresa, firma: plantilla.firma || nombreEmpresa, actividad: txt(fi?.lema), telefonos: plantilla.telefonos || null,
        correoContacto: plantilla.correo || null, direccion: txt(fi?.direccion), color: plantilla.color || txt(emp.color) || '#17324A',
        logo: logo ? `cid:${CID_LOGO}` : null, lugar: txt(emp.fiscal_city) ?? 'Madrid', hoy, numero, mes,
        cliente: { nombre: cliente, nif: txt(p?.tax_id), atencion: null, primerNombre },
        trato: esPersona ? 'tu' : 'vosotros', lineas,
        fiscal: conFiscal > 0 ? { baseCent: base, ivaCent: iva, retencionCent: ret, retencionPct: retPct, ivaPct } : null,
        totalCent, cargoEl, cuentaFinal,
        ...deudaDelAviso(conPlan || sePausan.has(party), pendientes, des.recargoCent > 0 ? { n: des.devueltosConRecargo, importeCent: des.recargoCent } : null),
        pago: { domiciliacion: conMandato, transferencia: vias.transferencia && !!iban, iban, titular: nombreEmpresa, tarjeta: false, bizum: false, enlace: null },
        sePausa: sePausan.has(party),
      }
      const mal = errorDeCuadre(datos)
      if (mal) { falla(`no cuadra: ${mal}`); continue }
      if (orden && !conMandato) { falla('no sale: ya no tiene domiciliación que cobre'); continue }
      if (!datos.pago.domiciliacion && !datos.pago.transferencia) { falla('no tiene mandato vivo ni otra forma de pago que decirle'); continue }

      const explicaPausa = conMandato ? sePausan.get(party) ?? [] : []
      // PAU3 · A quien le van a llegar varios correos de GoCardless, su párrafo con sus cuotas una a una.
      let corr = componerAvisoDeCargo(datos)
      if (explicaPausa.length > 1) {
        try { corr = conVariasCuotas(corr, { trato: datos.trato, mes, cuotas: cuotasDelRecibo(filas), totalCent, pausas: explicaPausa.length }) }
        catch (e) { falla(`no sale: ${e instanceof Error ? e.message : String(e)}`); continue }
      }
      // PAU4 · El mes del cambio, el mismo aviso también a la dirección que tiene GoCardless, si es otra. En pruebas solo se dice.
      let segundas: string[] = []
      if (explicaPausa.length && correoCliente) {
        try { segundas = await segundasDirecciones(admin, empresa, explicaPausa, correoCliente) }
        catch (e) { falla(`no sale: ${e instanceof Error ? e.message : String(e)}`); continue }
      }
      const para = prueba || !deVerdad ? (prueba ? correoDeQuien! : buzon!) : correoCliente!
      const asunto = prueba ? `[PRUEBA] ${corr.asunto}` : corr.asunto
      const aviso = prueba ? `<p style="margin:0 0 12px;padding:8px 12px;background:#FFF4D6;border-radius:6px;font-family:Arial,sans-serif;font-size:13px">PRUEBA: este correo solo te llega a ti. De verdad iría a ${correoCliente ?? 'el correo de su ficha'}${segundas.length ? ` y, en otro correo igual, a ${segundas.join(' y a ')}` : ''}.</p>` : ''
      // El candado del cargo compara el día avisado con el de la nota: si este cliente tiene día propio, se apunta en la nota
      // ANTES de mandar; si no se puede, no se le promete un cargo que después se pararía.
      if (!prueba && porCargar && cargoEl !== fechaComun) {
        const { error: eF2 } = await admin.from('conta_recibo').update({ cargo_el: cargoEl }).eq('id', recibo).eq('estado', 'preparado')
        if (eF2) { falla(`no se ha podido apuntar su día de cargo: ${eF2.message}`, 'reintentar'); continue }
      }
      const correo = {
        desde, desdeNombre: nombreVisible(txt(g.nombre_remitente) ?? nombreEmpresa) ?? nombreEmpresa, para, responderA: desde, asunto,
        texto: prueba ? `PRUEBA: este correo solo te llega a ti.\n\n${corr.texto}` : corr.texto, html: aviso + corr.html, adjunto: null,
        clave: `c2-${recibo}-${prueba ? `p${Date.now()}` : 'a'}`,
        imagenes: logo ? [{ cid: CID_LOGO, tipo: logo.tipo, bytes: logo.bytes }] : undefined,
      }
      if (orden) {
        // UB1 · El último cerrojo, con el correo ya hecho: la base mira que este cliente y este importe están en el «Sí» y lo apunta ANTES de que salga.
        const no = await permiso(admin, orden, party, 'aviso', totalCent)
        if (no) { falla(no.porque); if (no.todo) { deLaOrden = null; break } continue }
      }
      const envio = enviarPorGmail(fetch, acceso.acceso, correo)
      // En una orden, un corte de red no puede parar a los demás: no se sabe si este salió, y se dice.
      const r2 = orden ? await envio.catch((e: unknown) => ({ ok: false as const, tipo: 'otro' as const, dudoso: true, porque: e instanceof Error ? e.message : String(e) })) : await envio
      if (!r2.ok) {
        falla(`Gmail: ${r2.porque}`, queHacerConElAviso(r2))
        if (orden && r2.dudoso) deLaOrden = { party, que: 'fuera', porque: AVISO_DUDOSO }
        if (r2.tipo === 'limite' || r2.tipo === 'permiso') break
        continue
      }
      if (!prueba) {
        const { error: eE } = await admin.rpc('_conta_cobro_evento', { p_recibo: recibo, p_tipo: 'aviso_cargo', p_texto: `Aviso de cargo ${numero} enviado a ${para} (${euros(totalCent)}, cargo el ${ddmm(cargoEl)})`, p_detalle: { para, desde, asunto, gmail: r2.id, total_cent: totalCent, cargo_el: cargoEl, ...(explicaPausa.length ? { explica_pausa: explicaPausa } : {}) }, p_quien: quien })
        // Sin su apunte, al repetir saldría otra vez: se dice, y no se le manda nada más.
        if (eE) { console.error(`conta-cobro-aviso · apuntar ${numero} · ${eE.message}`); deLaOrden = { party, que: 'fuera', porque: 'su aviso SÍ salió, pero no ha quedado apuntado: no se le carga hasta mirarlo' }; sinApunte.push(`${numero} ${cliente}, a ${para}${segundas.length ? ` (sin copia a ${segundas.join(' y a ')})` : ''}`); resultado.push({ numero, cliente, ok: true, texto: `enviado a ${para}` }); continue }
      }
      if (explicaPausa.length) explican++
      // PAU4 · Primero queda apuntado el aviso, que es el que cuenta para cargar; la copia va después y con su propio apunte. Si no sale, el
      // aviso no se repite: se dice a quién le falta.
      if (!prueba && deVerdad) for (const [i, segunda] of segundas.entries()) {
        // Un corte de red aquí no puede parar los avisos de los demás ni hacer creer que este no ha salido.
        const r3 = await enviarPorGmail(fetch, acceso.acceso, { ...correo, para: segunda, clave: `c2-${recibo}-g${i}` })
          .catch((e: unknown) => ({ ok: false as const, porque: e instanceof Error ? e.message : String(e) }))
        if (!r3.ok) { sinCopia.push(`${cliente}, a ${segunda} (${r3.porque})`); continue }
        copias++
        const { error: eC3 } = await admin.rpc('_conta_cobro_evento', { p_recibo: recibo, p_tipo: 'aviso_cargo_copia', p_texto: `Copia del aviso de cargo ${numero} enviada a ${segunda}, su dirección en GoCardless`, p_detalle: { para: segunda, desde, asunto, gmail: r3.id }, p_quien: quien })
        if (eC3) console.error(`conta-cobro-aviso · apuntar la copia de ${numero} · ${eC3.message}`)
      }
      resultado.push({ numero, cliente, ok: true, texto: `enviado a ${para}` })
    }
    await apuntaElAnterior()

    const bien = resultado.filter((x) => x.ok && x.texto !== 'ya tenía su aviso').length
    const yaTenian = resultado.filter((x) => x.texto === 'ya tenía su aviso').length
    const mal = resultado.filter((x) => !x.ok)
    const texto = prueba
      ? (bien ? `Prueba enviada a ${correoDeQuien} (${resultado[0].numero}, desde ${desde}).${explican ? ' Explica la pausa de GoCardless.' : ''} No le ha llegado nada al cliente.` : `No ha salido la prueba: ${mal[0]?.texto ?? 'sin motivo'}.`)
      : `Avisos de cargo de ${mes}: ${bien} enviados${explican ? ` (${explican} explican la pausa de GoCardless)` : ''}${yaTenian ? `, ${yaTenian} ya tenían el suyo` : ''}${mal.length ? `, ${mal.length} sin enviar (${mal.slice(0, 5).map((x) => `${x.numero}: ${x.texto}`).join('; ')}${mal.length > 5 ? '…' : ''})` : ''}.${copias ? ` Además, ${copias === 1 ? '1 copia' : `${copias} copias`} a la dirección de GoCardless.` : ''}${fraseSinApunte()}${fraseSinCopia()}`
    return json({ ok: mal.length === 0 && sinApunte.length === 0 && bien + yaTenian > 0, texto, enviados: bien, ya_tenian: yaTenian, fallos: mal, prueba })
  } catch (e) {
    return json({ ok: false, texto: `No se sabe si ha salido: ${e instanceof Error ? e.message : String(e)}. Mira en «Enviados» del Gmail de la empresa antes de repetirlo.${fraseSinApunte()}${fraseSinCopia()}`, enviados: 0 })
  }
})
