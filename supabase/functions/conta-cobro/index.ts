// supabase/functions/conta-cobro/index.ts
//
// G05 · Tarea 3 (09/11/2026) · EL COBRO DEL MES: preparar los recibos y
// enviarlos a GoCardless. Lo llama «Revisar el cobro» con la sesión de una
// persona (administrador o encargado de la cuenta).
//
//   · { accion: 'preparar', empresa, mes }: el SERVIDOR calcula el recibo de
//     cada cliente que paga por domiciliación, con los núcleos de _shared/cobro
//     (el cálculo único del G04) y los datos que ve esa persona
//     (conta_pantalla_clientes), y los guarda (conta_cobro_guardar). Lo que
//     se cobra nunca viene del navegador. El mes anterior: el recibo guardado
//     o, si aún no hay, lo que cobraba GoCardless (la prueba previa de QBO).
//   · CUO2/CUO4 · { accion: 'aprobar_vista' | 'aprobar', empresa, mes[, n, total_cent] }: todo lo que se cobra en el
//     mes (cuotas calculadas como «preparar», cargos sueltos y trabajos extra), por cliente frente a GoCardless; «aprobar» lo guarda (_conta_cuota_aprobar).
//   · CUO3 · { accion: 'vigilar_cuotas', empresa, mes, noche } con x-cron-secret: la vigilancia de cada noche (aprobado = avisado = GoCardless);
//     calcula como «aprobar_vista» y deja la comparación y el correo interno a conta_cuotas_vigilar_guardar.
//   · { accion: 'enviar', empresa, mes }: cada recibo aprobado, un cobro en
//     GoCardless contra su mandato, con la clave del recibo para no repetir
//     (POST /payments). SOLO con una conexión del entorno de PRUEBAS (sandbox)
//     mientras Julio no encienda otra cosa (ENVIAR_A_REAL), y por la puerta de
//     las demos (_shared/puertaDePruebas.ts). En pruebas el cargo va «lo antes
//     posible», para ver el flujo entero en la demo; en real, con su fecha.
//   · { accion: 'seguir', empresa }: poner al día los recibos con lo leído de
//     GoCardless (lo hace también conta-gocardless-leer después de cada lectura).
//   · { accion: 'cambiar_cuenta', empresa, cliente, mandato } (G05 · nº 55): lo
//     llama el servidor del portal (Code 3) con la clave de servicio cuando la
//     domiciliación nueva del cliente está activa. Comprueba en GoCardless que
//     lo está, cancela las viejas (solo con una conexión de pruebas, como
//     enviar) y guarda el cambio (conta_cobro_cuenta_cambiada): los recibos
//     siguientes van contra la nueva.
//   · { accion: 'simular', empresa, recibo, como } (nº 71, punto 4): SOLO en el
//     sandbox y por la puerta de las demos, provoca en GoCardless lo que haría el
//     banco con ese cobro (sin_fondos, reclamado, tarde o cobrado: los «scenario
//     simulators»). Para probar las devoluciones de punta a punta; después,
//     «Leer GoCardless» y «seguir» hacen lo de siempre.
//   · nº 71 · Un recibo devuelto, desde la gestoría (la ficha o la pestaña de
//     Bitrix24 de Code 4), con { recibo } y sin mes:
//       { accion: 'enlace_para_pagar' }: el correo «Tu recibo no se ha podido
//         cobrar» con el botón para pagarlo en su espacio, a quien del cliente
//         puede pagar («todo»). Por la puerta de las demos (al buzón de pruebas)
//         y el freno del portal en las de verdad (lo abre Julio).
//       { accion: 'pasar_de_nuevo' }: GoCardless lo vuelve a presentar (POST
//         /payments/{id}/actions/retry). SOLO con una conexión de pruebas.
//     Antes, conta_recibo_devuelto_opciones dice si se puede y por qué no. Las
//     llama una persona (administradora o encargada) o el servidor de la
//     pestaña con la clave de servicio y { usuario }: el id de esa persona.
//
//   · TE3b (20/12/2026) · { accion: 'extra_comprobar' | 'extra_enviar', empresa, nota[, confirmar: { cent, cargo_el }] }: el cargo de la nota de un
//     trabajo extra «ahora, aparte» (./extra.ts), con su candado y los mismos cerrojos del real; no toca el cobro del mes.
//
//   · C3 (16/12/2026) · El cobro REAL, por empresa y con frenos:
//       { accion: 'comprobar', empresa, mes }: lee EN VIVO en GoCardless las
//         suscripciones y los cargos de cada cliente y dice, nota a nota, si su
//         cargo sale, se une a uno que ya estaba o se para y por qué
//         (_shared/cobro/frenos.ts). No crea nada.
//       { accion: 'enviar', …, confirmar: { salen, cargos_cent } }: con una
//         conexión real hacen falta tres cerrojos: el interruptor de la empresa
//         (conta_cobro_gocardless.cobro_real, que enciende Julio con la clave de
//         cobro guardada), la empresa en el secreto COBRO_GC_REAL y que lo que
//         confirmó la persona sea lo mismo que sale ahora. Con la clave de cobro
//         (lectura y escritura, aparte de la de solo lectura). Los frenos van
//         también en pruebas.
//       { accion: 'clave_cobro', empresa, token }: comprueba en GoCardless que la
//         clave es de la MISMA cuenta que la conexión y que escribe, y la guarda
//         en Vault. Solo la administradora o la encargada.
//
//   · CAN1 (25/12/2026) · { accion: 'volver_a_cobrar', empresa, recibo }: una nota cuyo cargo se CANCELÓ en GoCardless vuelve a estar por enviar
//     (./reabrir.ts). Lo mira allí en vivo y no crea ningún cargo; el siguiente va con el intento en la clave de repetición.
//
//   · C4 (16/12/2026) · Pausar y reanudar las suscripciones de GoCardless por
//     tandas (./pausa.ts): { accion: 'pausar' | 'reanudar', empresa,
//     suscripciones, comprobar? | confirmar: { n, cent } }. Comprobar solo lee.
//     En real, además de los tres cerrojos del C3, solo un administrador de la
//     plataforma (Julio): la pausa real necesita su OK.
//
//   · UB1 (31/12/2026) · El cobro con un solo botón: conta-cobro-mes pide aquí las pausas y los cargos de una orden, con x-cron-secret y
//     { accion: 'pausar' | 'enviar', empresa, mes, orden, clientes }. Los cerrojos del real no cambian; en vez de la confirmación de la tanda manda el «Sí»:
//     solo ese cliente, ese mes y ese importe, con su permiso justo antes de cada uno (_shared/cobro/permisoOrden.ts). Con una orden en marcha,
//     a mano no se prepara, ni se aprueba, ni se pausa ni se carga nada de esa empresa.
//
// Cambiar la cuenta de cargo y volver a pasar un devuelto siguen solo en
// pruebas. En el registro, nunca el token (T11).

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { salirA } from '../_shared/puertaDePruebas.ts'
import { calcularDelMes, todoLoQueSeAprueba } from '../_shared/cobro/calculoDelMes.ts'
import { conexionDeCobro } from '../_shared/cobro/conexion.ts'
import type { LineaDeRecibo, Recibo } from '../_shared/cobro/recibo.ts'
import { leerCancelacion, leerCargo, leerMandatoNuevo, leerReintento, leerRespuestaDeCobro, leerSimulacion, mandatosACancelar, peticionDeCobro, peticionDeReintento, peticionDeSimulacion, type Simulacion } from '../_shared/cobro/gocardless.ts'
import { correoAviso, PLANTILLA_AVISO, type Pendiente } from '../_shared/portal/avisos.ts'
import { mandar, marcaDe, portalBase } from '../_shared/portal/enviar.ts'
import { conceptoDelCargo, LETRAS_DEL_CARGO } from '../_shared/cobro/conceptoDelCargo.ts'
import { euros } from '../_shared/tarifa/precio.ts'
import { BASES, cabeceras, type Entorno } from '../conta-gocardless-leer/lector.ts'
import { confirmacionCuadra, frenoDeLaNota, leerCargos, leerSuscripciones, limitesDelMes, resumenDeFrenos, type Veredicto } from '../_shared/cobro/frenos.ts'
import { despuesDeContestar, pedirSiguiente } from '../_shared/cadena.ts'
import { apuntar as apuntarEnOrden, comoQuedaLaPausa, ordenQueImpide, ordenQueManda, permiso, type OrdenEnMarcha } from '../_shared/cobro/permisoOrden.ts'
import { pausarOReanudar, type ConexionPausa } from './pausa.ts'
import { volverACobrar } from './reabrir.ts'
import { diaDeReintento, reintentoConfirmado } from '../_shared/cobro/reintento.ts'
import { cargoDeLaNotaExtra } from './extra.ts'

/** Cambiar la cuenta de cargo (cancela mandatos) sigue solo en pruebas: el C3 enciende crear cargos, no cancelar. */
const CANCELAR_EN_REAL = false
/** C3 · Hoy, en Madrid (AAAA-MM-DD). */
const hoyEnMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())

type Fila = Record<string, unknown>
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f-]{36}$/i
const MES = /^\d{4}-(0[1-9]|1[0-2])$/

/**
 * nº 55 · Cambiar de cuenta: la domiciliación nueva tiene que estar activa en
 * GoCardless; se cancelan las viejas del cliente (solo con una conexión de
 * pruebas, como «enviar», y por la puerta de las demos) y se guarda el cambio.
 */
// deno-lint-ignore no-explicit-any
async function cambiarCuenta(admin: any, empresa: string, cuenta: string, cuerpo: Fila): Promise<Response> {
  const cliente = String(cuerpo.cliente ?? ''), nuevo = String(cuerpo.mandato ?? '').trim()
  const quien = typeof cuerpo.quien === 'string' ? cuerpo.quien.slice(0, 120) : 'El cliente, desde el portal'
  if (!UUID.test(cliente)) return json(400, { error: 'Falta el cliente.' })
  if (!/^[A-Z0-9]{2,40}$/i.test(nuevo)) return json(400, { error: 'Falta el mandato nuevo.' })
  try {
    const { data: sec, error: e1 } = await admin.rpc('conta_gocardless_secreto', { p_company: empresa })
    if (e1) throw new Error(`No se ha podido leer la conexión: ${e1.message}`)
    const s = (sec as { entorno: Entorno; token: string }[] | null)?.[0]
    if (!s?.token) return json(400, { error: 'Esta empresa no tiene conectada su cuenta de GoCardless.' })
    if (s.entorno !== 'pruebas' && !CANCELAR_EN_REAL) return json(400, { error: 'Por ahora la cuenta de cargo solo se cambia con una conexión de pruebas de GoCardless (el sandbox). En la cuenta real no se cancela nada.' })
    const puerta = salirA(!(await cuentaPuedeSalir(admin, cuenta)), s.entorno)
    if (!puerta.sale) return json(400, { error: puerta.porque })
    // 1 · La nueva, activa en GoCardless.
    const rm = await fetch(`${BASES[s.entorno]}/mandates/${encodeURIComponent(nuevo)}`, { headers: cabeceras(s.token) })
    const m = leerMandatoNuevo(await rm.json().catch(() => null))
    if (!m.vale) return json(409, { error: m.porque })
    // 2 · Las viejas: las vivas de su cliente de GoCardless de antes y del de ahora, menos la nueva.
    const { data: cc } = await admin.from('conta_cobro_cliente').select('gc_cliente_id').eq('company_id', empresa).eq('party_id', cliente).maybeSingle()
    if (!cc) return json(404, { error: 'Ese cliente no se cobra en esta empresa.' })
    const antes = (cc as Fila).gc_cliente_id ? String((cc as Fila).gc_cliente_id) : null
    const { data: gm, error: e2 } = await admin.from('conta_gc_mandato').select('gc_id, gc_cliente_id, estado').eq('company_id', empresa)
      .in('gc_cliente_id', [antes, m.cliente].filter(Boolean))
    if (e2) throw new Error(`No se han podido leer los mandatos: ${e2.message}`)
    const viejos = mandatosACancelar(((gm ?? []) as Fila[]).map((x) => ({ gcId: String(x.gc_id), gcCliente: x.gc_cliente_id ? String(x.gc_cliente_id) : null, estado: x.estado ? String(x.estado) : null })), antes, m.cliente, nuevo)
    const cancelados: string[] = []
    for (const v of viejos) {
      const r = await fetch(`${BASES[s.entorno]}/mandates/${encodeURIComponent(v)}/actions/cancel`, {
        method: 'POST', headers: { ...cabeceras(s.token), 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { metadata: { motivo: 'cuenta_cambiada_portal' } } }),
      })
      const c = leerCancelacion(r.status, await r.json().catch(() => null))
      if (!c.cancelado) return json(502, { error: `No se ha podido cancelar en GoCardless la domiciliación vieja (${v}): ${c.porque}. No se ha cambiado nada en Sumied.`, cancelados })
      cancelados.push(v)
    }
    // 3 · El cambio, guardado: los recibos siguientes van contra la nueva.
    const { data, error } = await admin.rpc('conta_cobro_cuenta_cambiada', { p_company: empresa, p_party: cliente, p_mandato_nuevo: nuevo, p_cliente_gc: m.cliente, p_cancelados: cancelados, p_quien: quien })
    if (error) throw new Error(error.message)
    return json(200, { ok: true, ...(data as Fila) })
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) })
  }
}

/** nº 71, punto 4 · Simular en el sandbox lo que haría el banco con el cobro de un recibo. */
// deno-lint-ignore no-explicit-any
async function simular(admin: any, empresa: string, cuenta: string, cuerpo: Fila): Promise<Response> {
  const recibo = String(cuerpo.recibo ?? '')
  if (!UUID.test(recibo)) return json(400, { error: 'Falta el recibo.' })
  const { data: r } = await admin.from('conta_recibo').select('id, company_id, gc_cobro_id, entorno').eq('id', recibo).eq('company_id', empresa).maybeSingle()
  if (!r) return json(404, { error: 'Ese recibo no está en esta empresa.' })
  const p = peticionDeSimulacion(String(cuerpo.como ?? ''), String((r as Fila).gc_cobro_id ?? ''))
  if ('porque' in p) return json(400, { error: p.porque })
  const { data: sec, error: e1 } = await admin.rpc('conta_gocardless_secreto', { p_company: empresa })
  if (e1) return json(500, { error: `No se ha podido leer la conexión: ${e1.message}` })
  const s = (sec as { entorno: Entorno; token: string }[] | null)?.[0]
  if (!s?.token) return json(400, { error: 'Esta empresa no tiene conectada su cuenta de GoCardless.' })
  // Simular solo existe en el sandbox; aun así, ni se intenta con la conexión real.
  if (s.entorno !== 'pruebas' || (r as Fila).entorno !== 'pruebas') return json(400, { error: 'Simular solo se puede con una conexión de pruebas de GoCardless (el sandbox).' })
  const puerta = salirA(!(await cuentaPuedeSalir(admin, cuenta)), s.entorno)
  if (!puerta.sale) return json(400, { error: puerta.porque })
  const res = await fetch(`${BASES[s.entorno]}${p.ruta}`, { method: 'POST', headers: { ...cabeceras(s.token), 'Content-Type': 'application/json' }, body: JSON.stringify(p.cuerpo) })
  const l = leerSimulacion(res.status, await res.json().catch(() => null), String(cuerpo.como) as Simulacion)
  return json(l.hecho ? 200 : 409, l.hecho ? { ok: true, frase: l.frase } : { error: l.frase })
}

/**
 * nº 71 · Un recibo devuelto: enviarle el enlace para pagar o pasarlo de nuevo.
 * Quien llama ya está comprobado (persona o servidor en su nombre).
 */
// deno-lint-ignore no-explicit-any
async function devuelto(admin: any, req: Request, accion: string, empresa: string, cuenta: string, cuerpo: Fila, quien: string): Promise<Response> {
  const recibo = String(cuerpo.recibo ?? '')
  if (!UUID.test(recibo)) return json(400, { error: 'Falta el recibo.' })
  try {
    const { data: op, error: e0 } = await admin.rpc('_conta_recibo_devuelto_opciones', { p_recibo: recibo })
    if (e0) throw new Error(e0.message)
    const o = op as Fila | null
    if (!o || String(o.empresa_id) !== empresa) return json(404, { error: 'Ese recibo no está en esta empresa.' })
    const cliente = String(o.cliente ?? 'el cliente')
    if (accion === 'enlace_para_pagar') {
      const p = o.enlace as { puede: boolean; porque: string | null }
      if (!p.puede) return json(409, { error: p.porque, opciones: o })
      const marca = await marcaDe(admin, cuenta, String(o.cliente_id))
      const portal = portalBase(req.headers.get('origin'), Deno.env.get('SUPABASE_URL')!)
      const minuto = new Date().toISOString().slice(0, 16)
      const enviados: string[] = []
      const fallos: string[] = []
      for (const x of (o.personas as { acceso_id: string; para: string; nombre: string | null }[])) {
        const pendiente: Pendiente = { tipo: 'devuelto', clave: `devuelto:${recibo}:${x.para}:enlace:${minuto}`, acceso_id: x.acceso_id, account_id: cuenta,
          party_id: String(o.cliente_id), para: x.para, nombre: x.nombre, permiso: 'todo', datos: { id: recibo, mes: o.mes, importe_cent: o.importe_cent } }
        const r = await mandar(admin, { cuenta, cliente: String(o.cliente_id), para: x.para, plantilla: PLANTILLA_AVISO, marca,
          correo: correoAviso(pendiente, { ...marca, cliente, portal }), aviso: { tipo: 'devuelto', clave: pendiente.clave } })
        if (r.enviado) enviados.push(r.demo ? `${x.para} (demo: al buzón de pruebas)` : x.para)
        else fallos.push(`${x.para}: ${r.porque}`)
      }
      if (!enviados.length) return json(409, { error: `No se ha enviado: ${fallos.join(' · ')}` })
      const { data: h, error: e1 } = await admin.rpc('_conta_recibo_devuelto_hecho', { p_recibo: recibo, p_que: 'enlace', p_gc_estado: null,
        p_detalle: { a: enviados.join(', '), no: fallos }, p_quien: quien })
      if (e1) throw new Error(e1.message)
      return json(200, { ok: true, frase: (h as Fila).frase, enviados, fallos })
    }
    // pasar_de_nuevo
    const p = o.pasar as { puede: boolean; porque: string | null }
    if (!p.puede) return json(409, { error: p.porque, opciones: o })
    // C6 · Con la cuenta real, solo el cargo de una nota de cargo (lo dice ya _conta_recibo_devuelto_opciones), con la
    // conexión de cobro y sus tres cerrojos (C3), otro día (reintento.ts) y lo que confirmó la persona.
    const cx = await conexionDeCobro(admin, empresa)
    if ('porque' in cx) return json(409, { error: cx.porque })
    const puerta = salirA(!(await cuentaPuedeSalir(admin, cuenta)), cx.entorno)
    if (!puerta.sale) return json(400, { error: puerta.porque })
    let cargoEl: string | null = null
    if (cuerpo.dia !== undefined || cx.entorno === 'real') {
      const d = diaDeReintento({ dia: cuerpo.dia, hoy: hoyEnMadrid(), ocupados: ((o.ocupados ?? []) as string[]).map(String), cargadoEl: o.cargado_el ? String(o.cargado_el) : null })
      if (!d.ok) return json(400, { error: d.porque })
      cargoEl = d.dia
    }
    if (cx.entorno === 'real') {
      const nota = String(o.nota ?? '')
      if (!nota) return json(409, { error: 'Con la cuenta real solo se vuelve a pasar el cargo de una nota de cargo.' })
      if (!reintentoConfirmado(cuerpo.confirmar, { nota, dia: cargoEl!, cent: Number(o.importe_cent) })) {
        return json(409, { error: `Lo confirmado no es lo que saldría ahora (${nota}, ${euros(Number(o.importe_cent))} el ${cargoEl}). Vuelve a abrirlo y confírmalo de nuevo.` })
      }
    }
    const r = await fetch(`${BASES[cx.entorno]}/payments/${encodeURIComponent(String(o.gc_cobro_id))}/actions/retry`, {
      method: 'POST', headers: { ...cabeceras(cx.cobro), 'Content-Type': 'application/json' },
      body: JSON.stringify(peticionDeReintento(`gestoria: ${quien}${o.nota ? ` · ${o.nota}` : ''}`, cargoEl)),
    })
    const l = leerReintento(r.status, await r.json().catch(() => null))
    if (l.tipo === 'no') return json(409, { error: l.frase })
    const { data: h, error: e3 } = await admin.rpc('_conta_recibo_devuelto_hecho', { p_recibo: recibo, p_que: 'pasado', p_gc_estado: l.estado,
      p_detalle: { cargo_el: l.cargoEl, gocardless: l.estado }, p_quien: quien })
    if (e3) throw new Error(e3.message)
    return json(200, { ok: true, frase: `${(h as Fila).frase} ${o.nota ? `${o.nota} · ` : ''}${cliente}: ${euros(Number(o.importe_cent))}.`, estado: (h as Fila).estado, cargo_el: l.cargoEl })
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) })
  }
}

/** Una nota de la lista para enviar (conta_cobro_para_enviar). */
interface ParaEnviar { id: string; clave: string; numero: string; cliente: string; cobrarCent: number; cargoEl: string | null; mandato: string | null; gcCliente: string | null; intento: number; fila: Fila }
const paraEnviar = (x: Fila): ParaEnviar => ({ id: String(x.id), clave: String(x.clave), numero: String(x.numero ?? ''), cliente: String(x.cliente ?? ''),
  cobrarCent: Number(x.cobrar_cent), cargoEl: x.cargo_el ? String(x.cargo_el) : null, mandato: x.mandato_gc_id ? String(x.mandato_gc_id) : null,
  gcCliente: x.gc_cliente_id ? String(x.gc_cliente_id) : null, intento: Number(x.intento ?? 0), fila: x })

/** C3 · Lee en vivo de GoCardless lo de un cliente en el mes: sus suscripciones y sus cargos. */
async function leerEnVivo(entorno: Entorno, token: string, gcCliente: string, mes: string) {
  const { desde, hasta } = limitesDelMes(mes)
  const c = encodeURIComponent(gcCliente)
  const [rs, rp] = await Promise.all([
    fetch(`${BASES[entorno]}/subscriptions?customer=${c}&limit=500`, { headers: cabeceras(token) }),
    fetch(`${BASES[entorno]}/payments?customer=${c}&charge_date[gte]=${desde}&charge_date[lte]=${hasta}&limit=500`, { headers: cabeceras(token) }),
  ])
  if (!rs.ok || !rp.ok) throw new Error(`GoCardless no ha contestado al leer el cliente (${rs.status}/${rp.status})`)
  return { subs: leerSuscripciones(await rs.json()), cargos: leerCargos(await rp.json()) }
}

/** CAN1 · Cómo está ahora en GoCardless un cargo que ya existía; null si no se ha podido leer (la lectura siguiente lo pone al día). */
async function comoEsta(entorno: Entorno, token: string, cobro: string) {
  try {
    const r = await fetch(`${BASES[entorno]}/payments/${encodeURIComponent(cobro)}`, { headers: cabeceras(token) })
    return leerCargo(r.status, await r.json().catch(() => null), cobro)
  } catch { return null }
}

/** `sinLeer`: parada solo porque GoCardless no ha contestado; se puede volver a mirar. */
interface Frenada { n: ParaEnviar; veredicto: Veredicto; sinLeer?: boolean }

/** C3 · Los frenos de cada nota del mes, de cinco en cinco. Si no se puede leer a un cliente, su nota se para (nunca «sale» a ciegas). */
async function frenosDelMes(entorno: Entorno, token: string, lista: ParaEnviar[], mes: string, lineas: Map<string, LineaDeRecibo[]>): Promise<Frenada[]> {
  const hoy = hoyEnMadrid()
  const out: Frenada[] = []
  for (let i = 0; i < lista.length; i += 5) {
    out.push(...await Promise.all(lista.slice(i, i + 5).map(async (n) => {
      if (!n.mandato || !n.gcCliente) return { n, veredicto: { tipo: 'parado', porque: 'Sin mandato SEPA que cobre en GoCardless.' } as Veredicto }
      try {
        const v = await leerEnVivo(entorno, token, n.gcCliente, mes)
        return { n, veredicto: frenoDeLaNota({ clave: n.clave, numero: n.numero, mes, importeCent: n.cobrarCent, cargoEl: n.cargoEl, cliente: n.cliente, lineas: lineas.get(n.id) ?? [] }, v.subs, v.cargos, hoy, entorno === 'pruebas') }
      } catch (e) {
        return { n, veredicto: { tipo: 'parado', porque: `${e instanceof Error ? e.message : String(e)}: no se crea el cargo sin mirar antes.` } as Veredicto, sinLeer: true }
      }
    })))
  }
  return out
}

// deno-lint-ignore no-explicit-any
async function filasDe(q: any, que: string): Promise<Fila[]> {
  const { data, error } = await q
  if (error) throw new Error(`No se han podido leer ${que}: ${error.message}`)
  return (data ?? []) as Fila[]
}

/**
 * UB1 · Las pausas de los clientes que toca: sus suscripciones salen del «Sí» (no de quien llama), por su importe de entonces. A quien el candado
 * del cargo ya no dejaría cobrar no se le pausa: se quedaría sin que le cobrara nadie. Un cliente se da por pausado cuando lo están todas las suyas.
 */
// deno-lint-ignore no-explicit-any
async function pausarDeLaOrden(admin: any, orden: OrdenEnMarcha, clientes: string[], cx: ConexionPausa): Promise<Response> {
  const suyos = (await filasDe(admin.from('conta_cobro_orden_cliente').select('party_id, pausas').eq('orden_id', orden.id).in('party_id', clientes), 'las pausas de la orden'))
    .map((x) => ({ party: String(x.party_id), pausas: (x.pausas ?? []) as { gc_id: string; cent: number }[] })).filter((x) => x.pausas.length)
  const notas = new Map((await filasDe(admin.from('conta_recibo').select('id, party_id').eq('company_id', orden.empresa).eq('mes', orden.mes).in('party_id', clientes), 'las notas de la orden')).map((x) => [String(x.party_id), String(x.id)]))
  const candado = new Map((await filasDe(admin.rpc('conta_cobro_candado', { p_company: orden.empresa, p_mes: orden.mes }), 'el candado del cargo')).map((x) => [String(x.recibo_id), x]))
  // Cortado entre dos suscripciones del mismo cliente: el candado compara con lo que GoCardless aún cobra, que ya es solo una parte. Se acaba de pausar.
  const yaNoCobran = new Set((await filasDe(admin.from('conta_gc_suscripcion').select('gc_id').eq('company_id', orden.empresa).in('gc_id', suyos.flatMap((c) => c.pausas.map((p) => p.gc_id))).neq('estado', 'active'), 'las suscripciones de la orden')).map((x) => String(x.gc_id)))
  const van: typeof suyos = []
  for (const c of suyos) {
    const k = candado.get(notas.get(c.party) ?? '')
    if (k?.ok === true || c.pausas.some((p) => yaNoCobran.has(p.gc_id))) van.push(c)
    else await apuntarEnOrden(admin, orden, c.party, 'pausa', 'fuera', `no se le puede cargar: ${String(k?.motivo ?? 'su nota no tiene su aviso de cargo.')}`)
  }
  if (!van.length) return json(200, { ok: true, frase: 'Nada que pausar.' })
  const de = new Map(van.flatMap((c) => c.pausas.map((p) => [p.gc_id, { party: c.party, cent: p.cent }] as const)))
  const r = await pausarOReanudar(admin, orden.empresa, cx, { accion: 'pausar', suscripciones: [...de.keys()] }, orden.porNombre, orden.porId,
    { esperado: (sub) => de.get(sub)?.cent, permiso: (sub, cent) => permiso(admin, orden, de.get(sub)!.party, 'pausa', cent, sub) })
  if (r.status !== 200) return json(r.status, r.body)
  for (const c of van) {
    const q = comoQuedaLaPausa(c.pausas, r.body.filas as Parameters<typeof comoQuedaLaPausa>[1])
    if (q) await apuntarEnOrden(admin, orden, c.party, 'pausa', q.que, q.porque)
  }
  return json(200, r.body)
}

/**
 * C3 · Guardar la clave de cobro: tiene que ser de la MISMA cuenta de GoCardless que la conexión (el mismo acreedor) y
 * tener permiso para escribir. Para saberlo sin crear nada se pide un cargo vacío: con permiso, GoCardless contesta que
 * faltan datos (422); sin él, «insufficient_permissions» (403).
 */
// deno-lint-ignore no-explicit-any
async function guardarClaveCobro(admin: any, empresa: string, cuerpo: Fila, quien: string): Promise<Response> {
  const token = String(cuerpo.token ?? '').trim()
  if (token.length < 10) return json(400, { error: 'Pega la clave de cobro de GoCardless (lectura y escritura).' })
  const { data: sec, error: e1 } = await admin.rpc('conta_gocardless_secreto', { p_company: empresa })
  if (e1) return json(500, { error: `No se ha podido leer la conexión: ${e1.message}` })
  const s = (sec as { entorno: Entorno; token: string }[] | null)?.[0]
  if (!s?.token) return json(400, { error: 'Primero conecta la cuenta de GoCardless de la empresa (la de solo lectura).' })
  if (s.entorno !== 'real') return json(400, { error: 'La conexión de esta empresa es la de pruebas: allí Sumied ya cobra con ella, no hace falta otra clave.' })
  const acreedor = async (t: string) => {
    const r = await fetch(`${BASES.real}/creditors?limit=1`, { headers: cabeceras(t) })
    const j = await r.json().catch(() => null) as { creditors?: { id?: string }[] } | null
    return r.ok ? (j?.creditors?.[0]?.id ?? null) : null
  }
  const [deLectura, deCobro] = await Promise.all([acreedor(s.token), acreedor(token)])
  if (!deCobro) return json(400, { error: 'GoCardless no reconoce esa clave (¿es de la cuenta de verdad y está entera?). No se ha guardado.' })
  if (deLectura && deLectura !== deCobro) return json(400, { error: 'Esa clave es de otra cuenta de GoCardless, no de la conectada en esta empresa. No se ha guardado.' })
  const prueba = await fetch(`${BASES.real}/payments`, { method: 'POST', headers: { ...cabeceras(token), 'Content-Type': 'application/json' }, body: JSON.stringify({ payments: {} }) })
  const pj = await prueba.json().catch(() => null) as { error?: { errors?: { reason?: string }[] } } | null
  const razones = (pj?.error?.errors ?? []).map((x) => x.reason)
  if (prueba.status === 403 || razones.includes('insufficient_permissions')) return json(400, { error: 'Esa clave es de solo lectura: con ella no se puede cobrar. En GoCardless › Developers › Create › Access token, elige «Read-write access». No se ha guardado.' })
  if (prueba.status !== 422 && prueba.status !== 400) return json(400, { error: `No se ha podido comprobar que la clave escribe (GoCardless contestó ${prueba.status}). No se ha guardado.` })
  const { data, error } = await admin.rpc('conta_gocardless_guardar_clave_cobro', { p_company: empresa, p_token: token, p_quien: quien })
  if (error) return json(400, { error: error.message })
  return json(200, { ok: true, frase: (data as Fila).frase })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Solo POST.' })
  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  let cuerpo: Fila = {}
  try { cuerpo = await req.json() } catch { /* sin cuerpo */ }
  const empresa = String(cuerpo.empresa ?? '')
  const mes = String(cuerpo.mes ?? '')
  const accion = String(cuerpo.accion ?? '')
  if (!UUID.test(empresa)) return json(400, { error: 'Falta la empresa.' })

  const { data: co } = await admin.from('company').select('account_id').eq('id', empresa).maybeSingle()
  if (!co) return json(404, { error: 'La empresa no existe.' })
  const cuenta = String((co as Fila).account_id)

  // ¿Quién llama? El cron (solo para «seguir») o una persona administradora o encargada de la cuenta.
  const secreto = Deno.env.get('CRON_SECRET') ?? ''
  const esCron = secreto !== '' && req.headers.get('x-cron-secret') === secreto
  // nº 55 · El servidor del portal (Code 3), con la clave de servicio: solo para «cambiar_cuenta».
  const servicio = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const esServidor = servicio !== '' && req.headers.get('Authorization') === `Bearer ${servicio}`
  if (accion === 'cambiar_cuenta') {
    if (!esServidor) return json(403, { error: 'Cambiar la cuenta de cargo lo pide el servidor del portal.' })
    return await cambiarCuenta(admin, empresa, cuenta, cuerpo)
  }
  // nº 71 · El servidor de la pestaña de Bitrix24 (Code 4), en nombre de una persona de la cuenta.
  const DEVUELTO = ['enlace_para_pagar', 'pasar_de_nuevo']
  if (esServidor && DEVUELTO.includes(accion)) {
    const usuario = String(cuerpo.usuario ?? '')
    if (!UUID.test(usuario)) return json(400, { error: 'Falta la persona que lo pide.' })
    const { data: puede } = await admin.rpc('_conta_usuario_cobra', { p_usuario: usuario, p_account: cuenta })
    if (puede !== true) return json(403, { error: 'Solo un administrador o un encargado de la cuenta lo puede hacer.' })
    const { data: perfil } = await admin.from('user_profiles').select('display_name').eq('user_id', usuario).eq('account_id', cuenta).maybeSingle()
    return await devuelto(admin, req, accion, empresa, cuenta, cuerpo, (perfil as { display_name?: string } | null)?.display_name ?? 'Una persona de la cuenta')
  }
  const persona = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
  let quien = 'Sumied'
  let quienId: string | null = null
  // UB1 · Una orden del cobro con un botón: la pide el servidor en nombre de quien dijo el «Sí», y solo para pausar y cargar.
  let orden: OrdenEnMarcha | null = null
  if (cuerpo.orden !== undefined && (!esCron || (accion !== 'pausar' && accion !== 'enviar'))) return json(403, { error: 'Un cobro confirmado lo sigue el servidor, y solo para pausar y cargar.' })
  if (cuerpo.orden !== undefined) {
    try {
      const o = await ordenQueManda(admin, cuerpo.orden, empresa, cuenta, mes)
      if ('porque' in o) return json(409, { error: o.porque })
      orden = o; quien = o.porNombre; quienId = o.porId
    } catch (e) { return json(500, { error: e instanceof Error ? e.message : String(e) }) }
  } else if (!esCron) {
    const { data: u } = await persona.auth.getUser()
    if (!u?.user) return json(401, { error: 'Hay que entrar para preparar o enviar el cobro.' })
    const { data: puede } = await persona.rpc('current_user_is_admin_or_manager_of', { p_account_id: cuenta })
    if (puede !== true) return json(403, { error: 'Solo un administrador o un encargado de la cuenta prepara o envía el cobro.' })
    const { data: perfil } = await admin.from('user_profiles').select('display_name').eq('user_id', u.user.id).eq('account_id', cuenta).maybeSingle()
    quien = (perfil as { display_name?: string } | null)?.display_name ?? 'Una persona de la cuenta'
    quienId = u.user.id
  } else if (accion !== 'seguir' && accion !== 'vigilar_cuotas') {
    return json(403, { error: 'Preparar y enviar el cobro lo hace una persona.' })
  }

  const clientesPedidos = orden && Array.isArray(cuerpo.clientes) ? (cuerpo.clientes as unknown[]).map(String).filter((x) => UUID.test(x)) : []
  if (orden && !clientesPedidos.length) return json(400, { error: 'Falta a qué clientes les toca.' })

  try {
    if (!orden && cuerpo.comprobar !== true && ['preparar', 'aprobar', 'pausar', 'reanudar', 'enviar'].includes(accion)) {
      const enMarcha = await ordenQueImpide(admin, empresa)
      if (enMarcha) return json(409, { error: enMarcha })
    }
    if (accion === 'seguir') {
      const { data, error } = await admin.rpc('conta_cobro_seguir', { p_company: empresa })
      if (error) throw new Error(error.message)
      // TE3c · Las notas de los trabajos extra, después y aparte: su error se apunta y no rompe el seguimiento del mes.
      let extra: Fila | { error: string } = {}
      try {
        const x = await admin.rpc('conta_extra_nota_seguir', { p_company: empresa })
        extra = x.error ? { error: x.error.message } : ((x.data ?? {}) as Fila)
        if (x.error) console.error('[conta-cobro] seguir las notas extra:', x.error.message)
      } catch (e) { extra = { error: e instanceof Error ? e.message : String(e) }; console.error('[conta-cobro] seguir las notas extra:', extra.error) }
      // G05 · T4 · Las facturas emitidas: su PDF y su envío, en llamadas seguidas de conta-gocardless-leer (la misma tanda que la de la noche).
      const servidor = Deno.env.get('CRON_SECRET') ?? ''
      if (servidor) {
        despuesDeContestar((async () => {
          const porque = await pedirSiguiente({ url: `${url}/functions/v1/conta-gocardless-leer`, headers: { 'x-cron-secret': servidor }, cuerpo: { accion: 'facturas', empresa } })
          if (porque) console.error('[conta-cobro] las facturas de las notas no se han podido pedir:', porque)
        })(), 'conta-cobro')
      }
      return json(200, { ok: true, ...(data as Fila), extra, facturas: servidor ? 'Sus PDF y sus envíos se hacen ahora, seguidos.' : 'Falta el secreto del servidor: sus PDF y sus envíos salen en la lectura de la noche.' })
    }
    if (accion === 'simular') return await simular(admin, empresa, cuenta, cuerpo)
    if (DEVUELTO.includes(accion)) return await devuelto(admin, req, accion, empresa, cuenta, cuerpo, quien)
    // CAN1 · «Volver a cobrar» una nota cuyo cargo se canceló en GoCardless: solo lee allí; la nota queda por enviar.
    if (accion === 'volver_a_cobrar') {
      const recibo = String(cuerpo.recibo ?? '')
      if (!UUID.test(recibo)) return json(400, { error: 'Falta la nota.' })
      const { data: sec, error: eS } = await admin.rpc('conta_gocardless_secreto', { p_company: empresa })
      if (eS) throw new Error(`No se ha podido leer la conexión: ${eS.message}`)
      const s = (sec as { entorno: Entorno; token: string }[] | null)?.[0]
      if (!s?.token) return json(400, { error: 'Esta empresa no tiene conectada su cuenta de GoCardless.' })
      const puerta = salirA(!(await cuentaPuedeSalir(admin, cuenta)), s.entorno)
      if (!puerta.sale) return json(400, { error: puerta.porque })
      const r = await volverACobrar(admin, empresa, recibo, { entorno: s.entorno, base: BASES[s.entorno], cabeceras: cabeceras(s.token) }, quien)
      return json(r.status, r.body)
    }
    if (accion === 'clave_cobro') return await guardarClaveCobro(admin, empresa, cuerpo, quien)
    // TE3b · El cargo de la nota de un trabajo extra («ahora, aparte»): aparte del cobro del mes, con su candado y los cerrojos del real del C3.
    if (accion === 'extra_puede' || accion === 'extra_comprobar' || accion === 'extra_enviar') {
      const cx = await conexionDeCobro(admin, empresa)
      // Sin conexión de cobro (real apagado o sin clave): se puede comprobar el candado, pero no crear nada.
      const conexion: { entorno: Entorno; cobro: string } | { porque: string } = 'porque' in cx ? { porque: cx.porque } : { entorno: cx.entorno, cobro: cx.cobro }
      const esDemoX = !(await cuentaPuedeSalir(admin, cuenta))
      const r = await cargoDeLaNotaExtra(admin, empresa, cuerpo, quien, quienId, conexion, (entorno) => salirA(esDemoX, entorno))
      return json(r.status, r.body)
    }
    if (accion === 'pausar' || accion === 'reanudar') {
      const { data: sec } = await admin.rpc('conta_gocardless_secreto', { p_company: empresa })
      const s = (sec as { entorno: Entorno; token: string }[] | null)?.[0]
      if (!s?.token) return json(400, { error: 'Esta empresa no tiene conectada su cuenta de GoCardless.' })
      let conexion: ConexionPausa = { entorno: s.entorno, lectura: s.token, escritura: s.token }
      if (s.entorno === 'real' && cuerpo.comprobar !== true) {
        // C4 · Pausar o reanudar de verdad: los tres cerrojos del C3 (con su clave de cobro) y lo pulsa Julio.
        const cx = await conexionDeCobro(admin, empresa)
        if ('porque' in cx) return json(400, { error: `No se ha tocado nada: ${cx.porque}` })
        const { data: pa } = await admin.from('platform_admins').select('user_id').eq('user_id', quienId ?? '').eq('active', true).maybeSingle()
        if (!pa) return json(403, { error: 'Pausar o reanudar las suscripciones de verdad lo hace Julio (un administrador de la plataforma). Puedes comprobar la tanda.' })
        conexion = { entorno: 'real', lectura: cx.lectura, escritura: cx.cobro }
      }
      if (orden) return await pausarDeLaOrden(admin, orden, clientesPedidos, conexion)
      const r = await pausarOReanudar(admin, empresa, conexion, cuerpo, quien, quienId)
      return json(r.status, r.body)
    }
    if (!MES.test(mes)) return json(400, { error: 'Falta el mes (AAAA-MM).' })

    if (accion === 'preparar') {
      const { recibos, sinRecibo } = await calcularDelMes(admin, persona, empresa, cuenta, mes)
      const { data, error } = await admin.rpc('conta_cobro_guardar', { p_company: empresa, p_mes: mes, p_recibos: recibos, p_sin_recibo: sinRecibo, p_quien: quien })
      if (error) throw new Error(error.message)
      return json(200, { ok: true, ...(data as Fila) })
    }

    // CUO3 · La vigilancia de la noche (solo el cron): calcula las cuotas con la MISMA vara que la aprobación y deja la comparación y el correo interno a la base.
    // No escribe nada de cobro: solo la foto de la noche y un aviso a Julio.
    if (accion === 'vigilar_cuotas') {
      if (!esCron) return json(403, { error: 'La vigilancia de cuotas la pasa solo el cron.' })
      const noche = /^\d{4}-\d{2}-\d{2}$/.test(String(cuerpo.noche ?? '')) ? String(cuerpo.noche) : new Date().toISOString().slice(0, 10)
      try {
        const servicioPantalla = { rpc: (_nombre: string, _args: unknown) => admin.rpc('conta_pantalla_clientes_servicio', { p_company: empresa }) }
        const a = await todoLoQueSeAprueba(admin, servicioPantalla, empresa, cuenta, mes)
        const { data, error } = await admin.rpc('conta_cuotas_vigilar_guardar', { p_company: empresa, p_mes: mes, p_noche: noche, p_clientes: a.clientes, p_problemas: a.problemas, p_pausada: !a.comparada, p_fuera: a.fuera })
        if (error) throw new Error(error.message)
        return json(200, { ok: true, ...(data as Fila) })
      } catch (e) {
        // El silencio no es «bien»: si la vara falla, se dice (solo un código, nunca datos).
        await admin.rpc('conta_cuotas_vigilar_fallo', { p_company: empresa, p_mes: mes, p_noche: noche, p_codigo: e instanceof Error ? e.message.slice(0, 40) : 'error' })
        return json(500, { error: 'No se pudo vigilar las cuotas esta noche.' })
      }
    }

    // CUO2 · Aprobar el cobro del mes: las cuotas las calcula la MISMA función que prepara la nota (una vara), por cliente, frente a GoCardless; CUO4 · y con
    // ellas, los cargos sueltos y los trabajos extra.
    // «aprobar_vista» solo lo enseña; «aprobar» lo guarda en nombre de la persona (la base comprueba su permiso, lo confirmado y que no haya problemas).
    if (accion === 'aprobar_vista' || accion === 'aprobar') {
      const a = await todoLoQueSeAprueba(admin, persona, empresa, cuenta, mes)
      if (accion === 'aprobar_vista') {
        return json(200, { ok: true, n: a.n, n_cargos: a.nCargos, n_cuotas: a.nCuotas, total_cent: a.totalCent, problemas: a.problemas, fuera: a.fuera, avisos: a.avisos, pausada: a.pausada, comparada: a.comparada,
          desglose: a.desglose, extras_esperan: a.extrasEsperan,
          clientes: a.clientes.map((c) => ({ party_id: c.party_id, cliente: c.cliente, cobrar_cent: c.cobrar_cent, gc_cent: c.gc_cent, pausada: c.pausada, conceptos: c.lineas.map((l) => l.texto),
            sueltos: c.gc.filter((g) => g.tipo !== 'cuota'), extras: c.extras, total_cent: c.total_cent })) })
      }
      const n = Number(cuerpo.n), total = Number(cuerpo.total_cent)
      if (!Number.isInteger(n) || !Number.isInteger(total)) return json(400, { error: 'Falta lo que confirmaste (número de clientes y total): vuelve a abrir la pantalla. No se ha aprobado nada.' })
      const { data, error } = await admin.rpc('_conta_cuota_aprobar', { p_company: empresa, p_mes: mes, p_user: quienId, p_quien: quien, p_n: n, p_total_cent: total,
        p_clientes: a.clientes, p_problemas: a.problemas })
      if (error) return json(400, { error: error.message })
      return json(200, { ok: true, ...(data as Fila) })
    }

    if (accion === 'comprobar' || accion === 'enviar') {
      const cx = await conexionDeCobro(admin, empresa)
      // Comprobar se puede siempre que haya conexión (solo lee); enviar, solo con los tres cerrojos del real.
      let lectura: { entorno: Entorno; token: string }
      if ('porque' in cx) {
        if (accion === 'enviar') return json(400, { error: cx.porque })
        const { data: sec } = await admin.rpc('conta_gocardless_secreto', { p_company: empresa })
        const s = (sec as { entorno: Entorno; token: string }[] | null)?.[0]
        if (!s?.token) return json(400, { error: cx.porque })
        lectura = { entorno: s.entorno, token: s.token }
      } else lectura = { entorno: cx.entorno, token: cx.lectura }
      const esDemo = !(await cuentaPuedeSalir(admin, cuenta))
      const puerta = salirA(esDemo, lectura.entorno)
      if (!puerta.sale) return json(400, { error: puerta.porque })
      // SEL2 · La selección manda: con «ids» (los recibos marcados en pantalla) solo esas notas se comprueban y se cargan, y no se numera
      // nada aquí (las notas se emiten antes, con su lista y su total). Sin «ids» (llamadas de antes), como siempre.
      const deOrden = orden ? new Map(((await filasDe(admin.from('conta_recibo').select('id, party_id').eq('company_id', empresa).eq('mes', mes).in('party_id', clientesPedidos), 'las notas de la orden'))).map((x) => [String(x.id), String(x.party_id)])) : null
      const ids = deOrden ? new Set(deOrden.keys()) : Array.isArray(cuerpo.ids) ? new Set((cuerpo.ids as unknown[]).map(String)) : null
      // La emisión de las notas se hace antes, con su lista y su total (conta_notas_emitir); aquí no se numera nada.
      if (accion === 'enviar' && !ids) return json(400, { error: 'Falta la lista de notas marcadas: actualiza la página y vuelve a intentarlo. No se ha creado ningún cargo.' })
      const { data: lista, error: e2 } = await admin.rpc('conta_cobro_para_enviar', { p_company: empresa, p_mes: mes })
      if (e2) throw new Error(e2.message)
      const notas = ((lista ?? []) as Fila[]).map(paraEnviar).filter((n) => !ids || ids.has(n.id))
      // SEL2 · El candado del cargo: solo sale lo avisado, por el importe avisado (y por el de GoCardless mientras su suscripción viva).
      const { data: cand, error: eC } = await admin.rpc('conta_cobro_candado', { p_company: empresa, p_mes: mes })
      if (eC) throw new Error(`No se ha podido leer el candado del cargo: ${eC.message}`)
      const candado = new Map(((cand ?? []) as Fila[]).map((x) => [String(x.recibo_id), x]))
      // EP1 · Las líneas de cada nota: para ver si un cargo suelto de GoCardless repite la cuota.
      const { data: conLineas, error: eL } = await admin.from('conta_recibo').select('id, lineas').eq('company_id', empresa).eq('mes', mes).not('numero', 'is', null)
      if (eL) throw new Error(`No se han podido leer las líneas de las notas: ${eL.message}`)
      const lineas = new Map(((conLineas ?? []) as Fila[]).map((x) => [String(x.id), (x.lineas as LineaDeRecibo[]) ?? []]))
      // C3 · Los frenos, leyendo en vivo lo que GoCardless tiene de cada cliente en el mes.
      const frenos = (await frenosDelMes(lectura.entorno, lectura.token, notas, mes, lineas)).map((f) => {
        const c = candado.get(f.n.id)
        // Si el servidor ya sabe que el cargo existe en GoCardless, se une como siempre; lo que se bloquea es CREAR uno nuevo sin aviso o con otro importe.
        if (f.veredicto.tipo === 'sale' && (!c || c.ok !== true)) return { n: f.n, veredicto: { tipo: 'parado', porque: String(c?.motivo ?? 'La nota no tiene su aviso de cargo.') } as Veredicto }
        return f
      })
      // UB1 · En una orden, lo que pasa con cada cargo queda apuntado en su cliente.
      const enOrden = async (n: ParaEnviar, que: 'reintentar' | 'esperar' | 'fuera', porque: string) => { if (orden) await apuntarEnOrden(admin, orden, deOrden!.get(n.id)!, 'cargo', que, `su cargo no se ha creado: ${porque}`) }
      const resumen = resumenDeFrenos(frenos.map((f) => ({ veredicto: f.veredicto, importeCent: f.n.cobrarCent })))
      const detalle = frenos.map((f) => ({ id: f.n.id, numero: f.n.numero, cliente: f.n.cliente, importe_cent: f.n.cobrarCent, cargo_el: f.n.cargoEl, veredicto: f.veredicto.tipo,
        porque: f.veredicto.tipo === 'parado' ? f.veredicto.porque : f.veredicto.tipo === 'sale' ? null : `Ya está en GoCardless (${f.veredicto.cargo.id}): se une a la nota, no se crea otro.`,
        // GC1 · Los cargos sueltos ya creados en GoCardless se cobran aparte, tal cual: se dicen, no se repiten.
        aparte: f.veredicto.aparte?.length ? `Además, GoCardless cobra aparte ${f.veredicto.aparte.map((c) => `${euros(c.importeCent)} el ${c.fecha ? `${c.fecha.slice(8, 10)}/${c.fecha.slice(5, 7)}` : '—'} (${c.id})`).join(', ')}: es un cargo suelto ya creado; no se repite.` : null }))
      if (accion === 'comprobar') {
        return json(200, { ok: true, entorno: lectura.entorno, cobro_real: !('porque' in cx), falta: 'porque' in cx ? cx.porque : null, resumen, notas: detalle, frase: `Comprobado: ${resumen.frase}` })
      }
      if ('porque' in cx) return json(400, { error: cx.porque })
      // En real, lo que confirmó la persona tiene que ser lo que sale ahora: si algo cambió, no se crea nada. Con una orden, se mira cliente a cliente (permiso).
      if (!orden && cx.entorno === 'real' && !confirmacionCuadra(resumen, cuerpo.confirmar as Fila | null)) {
        return json(409, { error: `Desde que comprobaste ha cambiado algo: ahora serían ${resumen.frase} No se ha creado ningún cargo: vuelve a comprobar y confirma.`, resumen })
      }
      // Los trabajos sueltos sumados a la nota no llevan marca en la línea: se reconocen por su conta_linea. Se lee antes de crear ningún cargo.
      const idsLinea = [...new Set(frenos.flatMap((f) => (lineas.get(f.n.id) ?? []).map((l) => String(l.asignacionId ?? '').replace(/^linea:/, ''))))].filter((x) => /^[0-9a-f-]{36}$/i.test(x))
      const sueltos = new Set<string>()
      for (let i = 0; i < idsLinea.length; i += 100) {
        const { data: sl, error: eS } = await admin.from('conta_linea').select('id').eq('company_id', empresa).eq('tipo', 'suelto').in('id', idsLinea.slice(i, i + 100))
        if (eS) throw new Error(`No se han podido leer los conceptos de las notas: ${eS.message}`)
        for (const x of (sl ?? []) as Fila[]) sueltos.add(String(x.id))
      }
      let enviados = 0; let unidos = 0; let euroCent = 0
      const fallos: string[] = []
      const apuntar = async (rpc: 'conta_cobro_enviado' | 'conta_cobro_unido', n: ParaEnviar, cobro: string, estado: string | null, cargoEl: string | null) => {
        const { error } = await admin.rpc(rpc, { p_recibo: n.id, p_gc_cobro: cobro, p_gc_estado: estado, p_cargo_el: cargoEl, p_mandato: n.mandato,
          p_entorno: cx.entorno, p_por: quienId, p_por_name: quien })
        if (error) { fallos.push(error.message); return false }
        return true
      }
      for (const { n, veredicto: v, sinLeer } of frenos) {
        if (v.tipo === 'parado') { await admin.rpc('conta_cobro_no_enviado', { p_recibo: n.id, p_frase: v.porque, p_por_name: quien }); fallos.push(v.porque); await enOrden(n, sinLeer ? 'reintentar' : 'fuera', v.porque); continue }
        if (orden) {
          // UB1 · El último cerrojo: este cliente, este mes y este importe están en el «Sí», ya avisado y con sus suscripciones pausadas.
          const no = await permiso(admin, orden, deOrden!.get(n.id)!, 'cargo', n.cobrarCent)
          if (no) { fallos.push(no.porque); if (no.todo) break; await enOrden(n, 'fuera', no.porque); continue }
        }
        if (v.tipo === 'ya_esta' || v.tipo === 'se_une') {
          if (await apuntar(v.tipo === 'ya_esta' ? 'conta_cobro_enviado' : 'conta_cobro_unido', n, v.cargo.id, v.cargo.estado, v.cargo.fecha)) { unidos++; euroCent += n.cobrarCent } else await enOrden(n, 'reintentar', fallos.at(-1)!)
          continue
        }
        const recibo = { clave: n.clave, mes, totalCent: Number(n.fila.total_cent), parado: [] as string[] } as unknown as Recibo
        let p
        try {
          // En pruebas, «lo antes posible»: la demo ve el cobro entero sin esperar al día de cargo. En real, el día de su cliente.
          // El texto, el de la nota y la factura: los mismos conceptos y el mes de los servicios.
          const concepto = conceptoDelCargo(lineas.get(n.id) ?? [], sueltos, mes, LETRAS_DEL_CARGO - `${n.numero} · `.length)
          p = peticionDeCobro(recibo, n.cobrarCent, String(n.mandato), cx.entorno === 'pruebas' ? null : n.cargoEl, concepto, n.numero, n.intento)
        } catch (e) {
          await admin.rpc('conta_cobro_no_enviado', { p_recibo: n.id, p_frase: e instanceof Error ? e.message : String(e), p_por_name: quien }); fallos.push('no cuadra'); await enOrden(n, 'fuera', 'su nota no cuadra'); continue
        }
        let respuesta = null
        for (let intento = 0; intento < 2; intento++) {
          const r = await fetch(`${BASES[cx.entorno]}${p.ruta}`, {
            method: 'POST', body: JSON.stringify(p.cuerpo),
            headers: { Authorization: `Bearer ${cx.cobro}`, 'Content-Type': 'application/json', Accept: 'application/json', ...p.cabeceras },
          })
          respuesta = leerRespuestaDeCobro(r.status, await r.json().catch(() => ({})))
          if (respuesta.tipo !== 'reintentar') break
        }
        if (respuesta && (respuesta.tipo === 'creado' || respuesta.tipo === 'ya_estaba')) {
          // CAN1 · «Ya estaba»: el cargo se creó antes y la respuesta se perdió. Puede haberse cancelado entre medias: se mira cómo está, y no se cuenta como enviado.
          const ya = respuesta.tipo === 'ya_estaba' ? await comoEsta(cx.entorno, cx.cobro, respuesta.cobroId) : null
          const hecho = await apuntar('conta_cobro_enviado', n, respuesta.cobroId, respuesta.tipo === 'creado' ? respuesta.estado : ya?.estado ?? null, respuesta.tipo === 'creado' ? respuesta.cargoEl : ya?.cargoEl ?? null)
          if (hecho && ya?.estado === 'cancelled') {
            const porque = 'Su cargo está cancelado en GoCardless: no se cobra. Para cobrarla, pulsa «Volver a cobrar» en «Cómo va cada recibo».'
            await admin.rpc('conta_cobro_no_enviado', { p_recibo: n.id, p_frase: porque, p_por_name: quien }); fallos.push(porque); await enOrden(n, 'fuera', porque)
          } else if (hecho) { enviados++; euroCent += n.cobrarCent } else await enOrden(n, 'reintentar', fallos.at(-1)!)
        } else if (respuesta) {
          await admin.rpc('conta_cobro_no_enviado', { p_recibo: n.id, p_frase: respuesta.frase, p_por_name: quien })
          fallos.push(respuesta.frase)
          await enOrden(n, respuesta.tipo === 'reintentar' ? 'reintentar' : respuesta.tipo === 'solo_lectura' ? 'esperar' : 'fuera', respuesta.frase)
          if (respuesta.tipo === 'solo_lectura') break
        }
      }
      const frase = `Creados ${enviados} ${enviados === 1 ? 'cargo' : 'cargos'} en GoCardless`
        + (unidos ? ` y ${unidos} ${unidos === 1 ? 'nota unida a un cargo' : 'notas unidas a cargos'} que ya estaba${unidos === 1 ? '' : 'n'}` : '')
        + `, por ${euros(euroCent)}.`
        + (fallos.length ? ` ${fallos.length} no se ${fallos.length === 1 ? 'ha' : 'han'} podido enviar: está dicho en su nota.` : '')
        + ' No hay factura hasta que cada cobro se confirme.'
      return json(200, { ok: true, enviados, unidos, euros_cent: euroCent, fallos: fallos.length, frase })
    }
    return json(400, { error: 'Acción: preparar, comprobar, enviar o seguir.' })
  } catch (e) {
    console.error('[conta-cobro]', e instanceof Error ? e.message : String(e))
    return json(500, { error: e instanceof Error ? e.message : 'No se ha podido hacer el cobro.' })
  }
})
