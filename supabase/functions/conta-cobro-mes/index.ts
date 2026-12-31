// supabase/functions/conta-cobro-mes/index.ts
//
// UB1 (31/12/2026) · COBRAR EL MES CON UN SOLO BOTÓN (Julio, 29/12: «pulsar un botón y fuera»). Nace APAGADO: sin su fila en conta_cobro_un_boton, el «Sí»
// no hace nada en ninguna empresa.
//
//   · { accion: 'ver', empresa, mes }: una persona administradora o encargada. Lo que se cobraría: a cuántos y cuánto, iguales / cambian / nuevos, las dudas
//     cliente a cliente y, si ya se mandó, por dónde va. No escribe nada.
//   · { accion: 'cobrar', empresa, mes, confirmar: { n, total_cent, correos, cargos_cent } }: EL «SÍ». Solo Julio (administrador de la plataforma con el
//     permiso «Aprobar cuotas»; lo comprueba la base). Vuelve a calcular; si no es, al céntimo, lo confirmado, no hace nada. Guarda la orden
//     (conta_cobro_orden_decir: aprobación, recibos y clientes, todo o nada) y empieza a seguirla.
//   · { accion: 'seguir', orden } con x-cron-secret: una tanda (ordenUnica.ts) y, si queda, pide la siguiente. La despierta también el cron cada cinco
//     minutos (conta_cobro_orden_despertar): se puede cerrar la página, y un corte a la mitad se reanuda sin repetir nada.
//
// Aquí no se manda ningún correo ni se toca GoCardless: lo hacen conta-cobro-aviso y conta-cobro con sus cerrojos de siempre (AVISO_CARGO_REAL,
// COBRO_GC_REAL, el interruptor de la empresa, la puerta de las demos) y el permiso de la orden justo antes de cada uno (permisoOrden.ts).

import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { cuentaPuedeSalir } from '../_shared/puerta.ts'
import { despuesDeContestar, pedirSiguiente } from '../_shared/cadena.ts'
import { avisoRealAbierto } from '../_shared/cobro/avisoDeCargo.ts'
import type { ReciboCalculado, SinRecibo } from '../_shared/cobro/aprobacion.ts'
import { datosDelMes } from '../_shared/cobro/calculoDelMes.ts'
import { conexionDeCobro } from '../_shared/cobro/conexion.ts'
import { seguirOrden, type ClienteDeOrden, type EstadoDeOrden } from '../_shared/cobro/ordenUnica.ts'
import { apuntar } from '../_shared/cobro/permisoOrden.ts'
import { elMes, fraseDelSi, siCuadra, type ElMes, type Frenado, type ReciboConCambios, type Vista } from '../_shared/cobro/unBoton.ts'

type Fila = Record<string, unknown>
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f-]{36}$/i
const MES = /^\d{4}-(0[1-9]|1[0-2])$/
const URL_BASE = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!

interface Orden { id: string; estado: string; por: string; cuando: string; n: number; total_cent: number; resumen: Fila | null }

/** El mes con la vara de siempre, y lo que la base sabe del cobro con un botón. */
// deno-lint-ignore no-explicit-any
async function leerElMes(admin: any, persona: any, empresa: string, cuenta: string, mes: string): Promise<{ m: ElMes; recibos: Fila[]; sinRecibo: Fila[]; encendido: boolean; orden: Orden | null }> {
  const [d, { data, error }] = await Promise.all([datosDelMes(admin, persona, empresa, cuenta, mes), admin.rpc('conta_cobro_orden_datos', { p_company: empresa, p_mes: mes })])
  if (error) throw new Error(`No se ha podido leer el cobro con un botón: ${error.message}`)
  const x = data as { encendido: boolean; orden: Orden | null; frenan: Frenado[]; vistas: Vista[] }
  return { m: elMes(mes, d.recibos as unknown as (ReciboCalculado & ReciboConCambios)[], d.sinRecibo as unknown as SinRecibo[], d.clientes, d.todo, x.frenan, x.vistas), recibos: d.recibos, sinRecibo: d.sinRecibo, encendido: x.encendido, orden: x.orden }
}

/** Lo que tiene que estar abierto ANTES de aceptar el «Sí»: si no, el cobro se quedaría a medias. null si está todo. */
// deno-lint-ignore no-explicit-any
async function queFalta(admin: any, empresa: string, cuenta: string): Promise<string | null> {
  const cx = await conexionDeCobro(admin, empresa)
  if ('porque' in cx) return cx.porque
  const deVerdad = await cuentaPuedeSalir(admin, cuenta)
  if (deVerdad && !avisoRealAbierto(Deno.env.get('AVISO_CARGO_REAL'), empresa)) return 'Los avisos de cargo a clientes de esta empresa aún están cerrados (los abre Julio).'
  const { data: g, error } = await admin.from('conta_envio_gmail').select('estado, desde, desde_comprobado_at').eq('company_id', empresa).maybeSingle()
  if (error) throw new Error(`No se ha podido mirar el correo de la empresa: ${error.message}`)
  if ((g as Fila | null)?.estado !== 'conectada' || !(g as Fila).desde || !(g as Fila).desde_comprobado_at) return 'El correo de la empresa no está conectado o falta comprobar su dirección (Ajustes › Ejercicio).'
  return null
}

const pideLaSiguiente = (orden: string, secreto: string) => despuesDeContestar((async () => {
  const porque = await pedirSiguiente({ url: `${URL_BASE}/functions/v1/conta-cobro-mes`, headers: { 'x-cron-secret': secreto }, cuerpo: { accion: 'seguir', orden } })
  // Si no entra, lo despierta el cron en unos minutos.
  if (porque) console.error('[conta-cobro-mes] la tanda siguiente no se ha podido pedir:', porque)
})(), 'conta-cobro-mes')

/** Una tanda de la orden, con las funciones de siempre. */
// deno-lint-ignore no-explicit-any
async function seguir(admin: any, id: string, secreto: string): Promise<Response> {
  const turno = crypto.randomUUID()
  const rpc = async (nombre: string, args: Fila) => { const { data, error } = await admin.rpc(nombre, args); if (error) throw new Error(error.message); return data }
  let e: EstadoDeOrden
  /** Llama a una función del cobro. Si no contesta o revienta, lanza: no se sabe qué ha hecho y el turno no se suelta. */
  const llamar = async (funcion: string, cuerpo: Fila): Promise<Fila> => {
    const r = await fetch(`${URL_BASE}/functions/v1/${funcion}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ANON}`, 'x-cron-secret': secreto }, body: JSON.stringify({ empresa: e.company_id, mes: e.mes, orden: id, ...cuerpo }) })
    const b = await r.json().catch(() => null) as Fila | null
    if (!b || r.status >= 500) throw new Error(`${funcion} no ha contestado bien (${r.status}${b?.error ? `: ${b.error}` : ''})`)
    return r.ok ? b : { error: String(b.error ?? `respuesta ${r.status}`) }
  }
  const parties = (cs: ClienteDeOrden[]) => cs.map((c) => c.party_id)
  const cobro = async (accion: string, cs: ClienteDeOrden[]) => { const b = await llamar('conta-cobro', { accion, clientes: parties(cs) }); return b.error ? String(b.error) : null }
  const como = await seguirOrden({
    turno: async () => (await rpc('conta_cobro_orden_turno', { p_orden: id, p_turno: turno })) === true,
    soltar: async (avanza, error) => { await rpc('conta_cobro_orden_soltar', { p_orden: id, p_turno: turno, p_avanza: avanza, p_error: error }) },
    estado: async () => (e = (await rpc('conta_cobro_orden_estado', { p_orden: id })) as EstadoDeOrden),
    apuntar: (c, paso, que, motivo) => apuntar(admin, { id }, c.party_id, paso, que, motivo),
    notas: async (cs) => { try { await rpc('conta_cobro_orden_notas', { p_orden: id, p_parties: parties(cs) }); return null } catch (x) { return x instanceof Error ? x.message : String(x) } },
    avisar: async (cs) => {
      const b = await llamar('conta-cobro-aviso', { accion: 'enviar', ids: cs.map((c) => c.recibo_id) })
      // «No ha salido nada» (un cerrojo, el correo sin conectar) no es cosa de un cliente: se dice y se espera.
      return b.error ? String(b.error) : b.ok === false && !Array.isArray(b.fallos) ? String(b.texto ?? 'los avisos no han salido') : null
    },
    pausar: (cs) => cobro('pausar', cs),
    cargar: (cs) => cobro('enviar', cs),
    acabar: async () => { await rpc('conta_cobro_orden_acabar', { p_orden: id }) },
  })
  if (como === 'sigue') pideLaSiguiente(id, secreto)
  return json(200, { ok: true, como })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'Solo POST.' })
  const admin = createClient(URL_BASE, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  let cuerpo: Fila = {}
  try { cuerpo = await req.json() } catch { /* sin cuerpo */ }
  const accion = String(cuerpo.accion ?? '')
  const secreto = Deno.env.get('CRON_SECRET') ?? ''
  try {
    if (accion === 'seguir') {
      if (!secreto || req.headers.get('x-cron-secret') !== secreto) return json(403, { error: 'El cobro confirmado lo sigue el servidor.' })
      const orden = String(cuerpo.orden ?? '')
      if (!UUID.test(orden)) return json(400, { error: 'Falta la orden.' })
      return await seguir(admin, orden, secreto)
    }
    if (accion !== 'ver' && accion !== 'cobrar') return json(400, { error: 'Acción: ver o cobrar.' })
    const empresa = String(cuerpo.empresa ?? ''), mes = String(cuerpo.mes ?? '')
    if (!UUID.test(empresa) || !MES.test(mes)) return json(400, { error: 'Falta la empresa o el mes (AAAA-MM).' })
    const { data: co } = await admin.from('company').select('account_id').eq('id', empresa).maybeSingle()
    if (!co) return json(404, { error: 'La empresa no existe.' })
    const cuenta = String((co as Fila).account_id)
    const persona = createClient(URL_BASE, ANON, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
    const { data: u } = await persona.auth.getUser()
    if (!u?.user) return json(401, { error: 'Hay que entrar para cobrar el mes.' })
    const { data: puede } = await persona.rpc('current_user_is_admin_or_manager_of', { p_account_id: cuenta })
    if (puede !== true) return json(403, { error: 'Solo un administrador o un encargado de la cuenta ve el cobro del mes.' })

    const { m, recibos, sinRecibo, encendido, orden } = await leerElMes(admin, persona, empresa, cuenta, mes)
    const falta = await queFalta(admin, empresa, cuenta)
    if (accion === 'ver') {
      return json(200, { ok: true, encendido, falta, orden, n: m.n, total_cent: m.total_cent, correos: m.correos, cargos_cent: m.cargos_cent, grupos: m.grupos, dudas: m.dudas, sin_ficha: m.sin_ficha.map(({ gc_ids: _, ...x }) => x), fuera: m.fuera, impiden: m.impiden,
        pregunta: fraseDelSi(m), clientes: m.entran.map((c) => ({ party_id: c.party_id, cliente: c.cliente, total_cent: c.total_cent, conceptos: c.lineas.map((l) => l.texto) })) })
    }

    // El «Sí».
    if (!encendido) return json(409, { error: 'El cobro con un solo botón no está encendido en esta empresa para este mes. No se ha hecho nada.' })
    if (orden) return json(409, { error: `El cobro de este mes ya lo mandó ${orden.por}: no se manda dos veces.`, orden })
    if (!secreto) return json(500, { error: 'Falta el secreto del servidor: el cobro no podría seguir solo. No se ha hecho nada.' })
    if (falta) return json(409, { error: `No se ha hecho nada: ${falta}` })
    if (m.impiden.length) return json(409, { error: `No se ha hecho nada: ${m.impiden.map((x) => x.motivo).join('; ')}.` })
    if (!siCuadra(m, cuerpo.confirmar as Fila | null)) return json(409, { error: `Lo que confirmaste ya no es lo que hay. No se ha hecho nada. ${fraseDelSi(m)}`, n: m.n, total_cent: m.total_cent, correos: m.correos, cargos_cent: m.cargos_cent })
    const { data: perfil } = await admin.from('user_profiles').select('display_name').eq('user_id', u.user.id).eq('account_id', cuenta).maybeSingle()
    const { data, error } = await admin.rpc('conta_cobro_orden_decir', { p_company: empresa, p_mes: mes, p_user: u.user.id, p_quien: (perfil as { display_name?: string } | null)?.display_name ?? null,
      p_n: m.n, p_total_cent: m.total_cent, p_notas: m.correos, p_notas_cent: m.cargos_cent, p_clientes: m.entran, p_fuera: m.dudas.map((d) => ({ party_id: d.party_id, motivo: d.motivo })),
      p_sin_ficha: m.sin_ficha.flatMap((s) => s.gc_ids), p_recibos: recibos, p_sin_recibo: sinRecibo })
    if (error) return json(409, { error: error.message })
    pideLaSiguiente(String((data as Fila).orden), secreto)
    return json(200, { ok: true, ...(data as Fila) })
  } catch (e) {
    console.error('[conta-cobro-mes]', e instanceof Error ? e.message : String(e))
    return json(500, { error: e instanceof Error ? e.message : 'No se ha podido hacer el cobro.' })
  }
})
