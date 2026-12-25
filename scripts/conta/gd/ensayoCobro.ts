// scripts/conta/gd/ensayoCobro.ts
//
// ENSAYO DEL COBRO DE ENERO (25/12/2026, Julio) · Solo en el SANDBOX de GoCardless (api-sandbox: un token real no vale ahí),
// con clientes inventados. Usa los mismos módulos que conta-cobro (frenos.ts, gocardless.ts, pausa.ts), con el día de cargo
// del 4 de enero, que es lo que hace la conexión real y la cuenta de demostración no.
//
//   ensayo-ver       solo lee: lo que hay del ensayo y las suscripciones de «Centro de Estudios Alba»
//   ensayo-alba-off  pausa en el sandbox la suscripción del cliente sin ficha de la demo; ensayo-alba-on la reanuda
//   ensayo-real      el recorrido entero, con clientes inventados propios
//   ensayo-limpiar   cancela los mandatos del ensayo y quita sus clientes

import { randomUUID } from 'node:crypto'
import { GC_SANDBOX, claveIdempotencia } from '../../../supabase/functions/_shared/gd/siembra.ts'
import { ibanDePrueba } from '../../../supabase/functions/_shared/gd/datos.ts'
import { frenoDeLaNota, leerCargos, leerSuscripciones, limitesDelMes } from '../../../supabase/functions/_shared/cobro/frenos.ts'
import { leerRespuestaDeCobro, peticionDeCobro, peticionDeSimulacion, type Simulacion } from '../../../supabase/functions/_shared/cobro/gocardless.ts'
import { claveDelRecibo, type Recibo } from '../../../supabase/functions/_shared/cobro/recibo.ts'
import { pausarOReanudar } from '../../../supabase/functions/conta-cobro/pausa.ts'

type Fila = Record<string, unknown>
const MARCA = 'ensayo-2512'
const MES = '2027-01', DIA = '2027-01-04'
const token = (process.env.GD_GC_SANDBOX_RW_TOKEN ?? '').trim()
const fallo = (t: string): never => { console.log(`::error::${t}`); process.exit(1) }
if (!token) fallo('Falta el secreto GD_GC_SANDBOX_RW_TOKEN.')
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
const di = (t: string) => console.log(t)

async function crudo(metodo: string, ruta: string, cuerpo?: unknown, mas: Record<string, string> = {}): Promise<{ status: number; d: Fila }> {
  const r = await fetch(`${GC_SANDBOX}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'GoCardless-Version': '2015-07-06', 'Content-Type': 'application/json', Accept: 'application/json', ...mas },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  })
  return { status: r.status, d: (await r.json().catch(() => ({}))) as Fila }
}
async function gc(metodo: string, ruta: string, cuerpo?: unknown, clave?: string): Promise<Fila> {
  const { status, d } = await crudo(metodo, ruta, cuerpo, clave ? { 'Idempotency-Key': claveIdempotencia(`${MARCA}-${clave}`) } : {})
  if (status >= 300) throw new Error(`${metodo} ${ruta.split('?')[0]}: ${status} · ${JSON.stringify(d.error ?? {}).slice(0, 400)}`)
  return d
}
async function todos(recurso: string): Promise<Fila[]> {
  const out: Fila[] = []
  let despues = ''
  for (;;) {
    const d = await gc('GET', `/${recurso}?limit=500${despues ? `&after=${despues}` : ''}`)
    out.push(...(d[recurso] as Fila[]))
    const sig = ((d.meta as Fila | undefined)?.cursors as Fila | undefined)?.after
    if (!sig) return out
    despues = String(sig)
  }
}
const mios = async () => (await todos('customers')).filter((c) => ((c.metadata ?? {}) as Record<string, string>).prueba === MARCA)

const vuelta = String(Date.now())
async function alta(n: number, given: string, family: string) {
  const cu = (await gc('POST', '/customers', { customers: { email: `ensayo${n}@example.com`, given_name: given, family_name: family, address_line1: 'Calle Mayor, 1', city: 'Madrid',
    postal_code: '28001', country_code: 'ES', language: 'es', metadata: { prueba: MARCA } } }, `${vuelta}-${n}-cu`)).customers as Fila
  const ba = (await gc('POST', '/customer_bank_accounts', { customer_bank_accounts: { account_holder_name: `Ensayo ${family}`, iban: ibanDePrueba(800 + n), links: { customer: cu.id } } }, `${vuelta}-${n}-ba`)).customer_bank_accounts as Fila
  const md = (await gc('POST', '/mandates', { mandates: { scheme: 'sepa_core', links: { customer_bank_account: ba.id } } }, `${vuelta}-${n}-md`)).mandates as Fila
  return { cliente: String(cu.id), mandato: String(md.id), estado: String(md.status), primero: String(md.next_possible_charge_date) }
}
const suscribir = async (mandato: string, cent: number, nombre: string, desde: string) =>
  (await gc('POST', '/subscriptions', { subscriptions: { amount: cent, currency: 'EUR', name: nombre, interval_unit: 'monthly', start_date: desde, links: { mandate: mandato } } }, `${vuelta}-${mandato}-${nombre}`)).subscriptions as Fila
const sub = async (id: string) => (await gc('GET', `/subscriptions/${id}`)).subscriptions as Fila
const proximos = (s: Fila) => ((s.upcoming_payments ?? []) as Fila[]).slice(0, 3).map((p) => `${String(p.charge_date)} ${Number(p.amount) / 100} €`).join(', ') || 'ninguno'
const eventosDe = async (clase: string, id: string) => ((await gc('GET', `/events?${clase}=${id}&limit=50`)).events as Fila[])
  .map((e) => `${String(e.resource_type)}.${String(e.action)} (${String((e.details as Fila | undefined)?.cause)})`).reverse()

const empresa = randomUUID()
interface Nota { cliente: string; mandato: string; cent: number; numero: string; clave: string }
let numero = 90000
const nota = (c: { cliente: string; mandato: string }, cent: number): Nota => ({ ...c, cent, numero: `NC-2027-${++numero}`, clave: claveDelRecibo(empresa, randomUUID(), MES) })
/** Lo mismo que leerEnVivo + frenoDeLaNota de conta-cobro, con el día de cargo (como en real). */
async function freno(n: Nota) {
  const { desde, hasta } = limitesDelMes(MES)
  const [s, p] = [await gc('GET', `/subscriptions?customer=${n.cliente}&limit=500`), await gc('GET', `/payments?customer=${n.cliente}&charge_date[gte]=${desde}&charge_date[lte]=${hasta}&limit=500`)]
  return frenoDeLaNota({ clave: n.clave, numero: n.numero, mes: MES, importeCent: n.cent, cargoEl: DIA, cliente: 'Ensayo', lineas: [{ texto: 'Gestoría mensual', importeCent: n.cent }] }, leerSuscripciones(s), leerCargos(p), hoy, false)
}
async function cargar(n: Nota) {
  const r = { clave: n.clave, mes: MES, totalCent: n.cent, parado: [] as string[] } as unknown as Recibo
  const p = peticionDeCobro(r, n.cent, n.mandato, DIA, 'Servicios de Ensayo', n.numero)
  const x = await crudo('POST', p.ruta, p.cuerpo, p.cabeceras)
  return { p, status: x.status, r: leerRespuestaDeCobro(x.status, x.d), d: x.d }
}
/** El trozo de la base que usa pausarOReanudar, en memoria: la copia de las suscripciones y el registro. */
function base(copia: Fila[]) {
  const registro: Fila[] = []
  const consulta = (filas: Fila[]) => { const q = { select: () => q, eq: () => q, in: () => Promise.resolve({ data: filas, error: null }) }; return q }
  return {
    registro,
    from: (t: string) => consulta(t === 'conta_gc_suscripcion' ? copia : []),
    rpc: (que: string, a: Fila) => {
      if (que === 'conta_cobro_pausa_ultimo') return Promise.resolve({ data: Object.fromEntries((a.p_subs as string[]).map((id) => [id, registro.filter((f) => f.id === id).at(-1) ?? null])), error: null })
      if (que === 'conta_cobro_pausa_empezar') { const filas = Object.fromEntries((a.p_filas as Fila[]).map((f) => { const id = String(f.gc_suscripcion_id); registro.push({ id, accion: a.p_accion, estado: f.hacer ? 'en_curso' : 'saltada' }); return [id, String(registro.length - 1)] })); return Promise.resolve({ data: { lote: 'ensayo', filas }, error: null }) }
      if (que === 'conta_cobro_pausa_acabar') { registro[Number(a.p_fila)].estado = a.p_estado; registro[Number(a.p_fila)].cargos = a.p_cargos; return Promise.resolve({ data: null, error: null }) }
      throw new Error(que)
    },
  }
}
const cx = { entorno: 'pruebas' as const, lectura: token, escritura: token }
const espera = (s: number) => new Promise((r) => setTimeout(r, s * 1000))

async function real() {
  di(`Hoy ${hoy}. Mes ${MES}, cargo el ${DIA}.`)
  // Tres clientes: uno normal con tres suscripciones (como los de Anny con varias), uno que paga y uno sin fondos.
  const a = await alta(1, 'Ensayo', 'Normal'), b = await alta(2, 'Successful', 'Paga'), c = await alta(3, 'Penniless', 'Sin Fondos'), d = await alta(4, 'Ensayo', 'Cargo Creado')
  di(`Mandatos: normal ${a.estado}, paga ${b.estado}, sin fondos ${c.estado}; primer día posible ${a.primero} / ${b.primero}.`)
  const sa = [await suscribir(a.mandato, 6050, 'Gestoría mensual', DIA), await suscribir(a.mandato, 2120, 'Gestión laboral', DIA), await suscribir(a.mandato, 2000, 'Vigilancia', DIA)]
  const sb = await suscribir(b.mandato, 10140, 'Gestoría mensual', DIA), sc = await suscribir(c.mandato, 5300, 'Gestoría mensual', DIA)
  const na = nota(a, 10170), nb = nota(b, 10140), nc = nota(c, 5300)
  di(`\n1 · FRENO antes de pausar`)
  for (const n of [na, nb, nc]) di(`   ${JSON.stringify(await freno(n))}`)
  di(`\n2 · CAMBIAR SOLO EL NOMBRE y, aparte, el importe`)
  const e0 = await eventosDe('subscription', String(sa[2].id))
  const rn = await crudo('PUT', `/subscriptions/${String(sa[2].id)}`, { subscriptions: { name: 'Vigilancia de notificaciones' } })
  await espera(8)
  const e1 = await eventosDe('subscription', String(sa[2].id))
  di(`   nombre: HTTP ${rn.status}; eventos antes [${e0.join(', ')}], después [${e1.join(', ')}]; próximos ${proximos(await sub(String(sa[2].id)))}`)
  const ri = await crudo('PUT', `/subscriptions/${String(sa[1].id)}`, { subscriptions: { amount: 2130 } })
  await espera(8)
  di(`   importe: HTTP ${ri.status}; eventos [${(await eventosDe('subscription', String(sa[1].id))).join(', ')}]`)
  await gc('PUT', `/subscriptions/${String(sa[1].id)}`, { subscriptions: { amount: 2120 } })
  di(`\n3 · PAUSAR (el módulo de Sumied)`)
  const copia = [...sa.map((s) => ({ gc_id: s.id, gc_cliente_id: a.cliente, importe: Number(s.amount) / 100 })), { gc_id: sb.id, gc_cliente_id: b.cliente, importe: 101.4 }, { gc_id: sc.id, gc_cliente_id: c.cliente, importe: 53 }]
  const bd = base(copia), ids = copia.map((x) => String(x.gc_id))
  const com = await pausarOReanudar(bd, empresa, cx, { accion: 'pausar', suscripciones: ids, comprobar: true }, 'Ensayo', null)
  const res = com.body.resumen as { n: number; cent: number }
  di(`   comprobar: ${String(com.body.frase)}`)
  const mal = await pausarOReanudar(bd, empresa, cx, { accion: 'pausar', suscripciones: ids, confirmar: { n: res.n, cent: res.cent + 1 } }, 'Ensayo', null)
  di(`   confirmando un céntimo distinto: ${mal.status} ${String(mal.body.error)}`)
  const bien = await pausarOReanudar(bd, empresa, cx, { accion: 'pausar', suscripciones: ids, confirmar: res }, 'Ensayo', null)
  di(`   pausar: ${bien.status} ${String(bien.body.frase)}`)
  const otra = await pausarOReanudar(bd, empresa, cx, { accion: 'pausar', suscripciones: ids, confirmar: { n: 0, cent: 0 } }, 'Ensayo', null)
  di(`   pausar otra vez: ${otra.status} ${String(otra.body.error)}`)
  for (const id of ids) { const s = await sub(id); di(`   ${String(s.name)}: ${String(s.status)}, próximos ${proximos(s)}`) }
  di(`\n4 · FRENO después de pausar`)
  for (const n of [na, nb, nc]) di(`   ${JSON.stringify(await freno(n))}`)
  di(`\n5 · CREAR LOS CARGOS con día ${DIA}`)
  for (const [q, n] of [['normal', na], ['paga', nb], ['sin fondos', nc]] as const) {
    const r = await cargar(n)
    di(`   ${q}: HTTP ${r.status} ${JSON.stringify(r.r)} · texto «${r.p.cuerpo.payments.description}» (${r.p.cuerpo.payments.description.length} letras)`)
  }
  di(`\n6 · REPETIR el envío: mismo recibo`)
  for (const n of [na, nb, nc]) di(`   HTTP ${(await cargar(n)).status} → ${JSON.stringify((await cargar(n)).r)} · freno: ${(await freno(n)).tipo}`)
  di(`\n7 · DOS ENVÍOS A LA VEZ (doble clic) para un cliente nuevo`)
  const nd = nota(d, 7260)
  const dos = await Promise.all([cargar(nd), cargar(nd), cargar(nd)])
  di(`   ${dos.map((x) => `HTTP ${x.status} ${x.r.tipo}`).join(' · ')}`)
  await espera(3)
  const vivos = leerCargos(await gc('GET', `/payments?customer=${d.cliente}&limit=50`))
  di(`   cargos que hay en GoCardless para él: ${vivos.length} (${vivos.map((x) => `${x.importeCent / 100} € el ${x.fecha} ${x.estado}`).join(', ')})`)
  di(`\n8 · REANUDAR con el cargo vivo (no debe dejar)`)
  const re1 = await pausarOReanudar(bd, empresa, cx, { accion: 'reanudar', suscripciones: sa.map((s) => String(s.id)), comprobar: true }, 'Ensayo', null)
  for (const f of re1.body.filas as Fila[]) di(`   ${String(f.hacer)} · ${String(f.porque)}`)
  di(`\n9 · VUELTA ATRÁS: cancelar el cargo y reanudar`)
  const [pa] = leerCargos(await gc('GET', `/payments?customer=${a.cliente}&limit=50`))
  const ca = await crudo('POST', `/payments/${pa.id}/actions/cancel`, {})
  di(`   cancelar ${pa.id}: HTTP ${ca.status} → ${String((ca.d.payments as Fila | undefined)?.status)}`)
  const re2 = await pausarOReanudar(bd, empresa, cx, { accion: 'reanudar', suscripciones: sa.map((s) => String(s.id)), comprobar: true }, 'Ensayo', null)
  di(`   comprobar: ${String(re2.body.frase)} próximo: ${(re2.body.filas as Fila[]).map((f) => String(f.proximo)).join(', ')}`)
  const re3 = await pausarOReanudar(bd, empresa, cx, { accion: 'reanudar', suscripciones: sa.map((s) => String(s.id)), confirmar: re2.body.resumen }, 'Ensayo', null)
  di(`   reanudar: ${re3.status} ${String(re3.body.frase)}`)
  for (const s of sa) { const x = await sub(String(s.id)); di(`   ${String(x.name)}: ${String(x.status)}, próximos ${proximos(x)}`) }
  di(`   freno de la misma nota ahora: ${JSON.stringify(await freno(na))}`)
  const rec = await cargar(na)
  di(`   volver a enviar la MISMA nota tras cancelar: HTTP ${rec.status} ${JSON.stringify(rec.r)}`)
  di(`\n10 · LO QUE PASA CON LOS CARGOS`)
  await espera(20)
  for (const [q, x] of [['paga', b], ['sin fondos', c]] as const) {
    for (const p of (await gc('GET', `/payments?customer=${x.cliente}&limit=10`)).payments as Fila[]) di(`   ${q}: ${String(p.id)} ${String(p.status)} · ${(await eventosDe('payment', String(p.id))).join(', ')}`)
  }
  di(`\nEventos de la suscripción pausada y reanudada: ${(await eventosDe('subscription', String(sa[0].id))).join(', ')}`)
}

async function alba(encender: boolean) {
  const c = (await todos('customers')).find((x) => String(x.company_name ?? '').startsWith('Centro de Estudios Alba'))
  if (!c) return fallo('No está «Centro de Estudios Alba».')
  for (const s of (await gc('GET', `/subscriptions?customer=${String(c.id)}`)).subscriptions as Fila[]) {
    const toca = encender ? s.status === 'paused' : s.status === 'active'
    const r = toca ? (await gc('POST', `/subscriptions/${String(s.id)}/actions/${encender ? 'resume' : 'pause'}`, {})).subscriptions as Fila : s
    di(`Centro de Estudios Alba · ${String(r.name)}: ${String(r.status)}, próximos ${proximos(r)}`)
  }
}

async function ver() {
  for (const c of await mios()) {
    const subs = (await gc('GET', `/subscriptions?customer=${String(c.id)}`)).subscriptions as Fila[], pagos = (await gc('GET', `/payments?customer=${String(c.id)}`)).payments as Fila[]
    di(`${String(c.family_name)}: ${subs.map((s) => `${String(s.name)} ${String(s.status)}`).join(', ') || 'sin suscripciones'} · cargos ${pagos.map((p) => `${String(p.charge_date)} ${String(p.status)} ${Number(p.amount) / 100} €`).join(', ') || 'ninguno'}`)
  }
}
async function limpiar() {
  for (const c of await mios()) {
    for (const m of (await gc('GET', `/mandates?customer=${String(c.id)}`)).mandates as Fila[]) if (!['cancelled', 'failed', 'expired'].includes(String(m.status))) await gc('POST', `/mandates/${String(m.id)}/actions/cancel`, {})
    await gc('DELETE', `/customers/${String(c.id)}`)
    di(`✓ Quitado ${String(c.family_name)}.`)
  }
}

/** Los cargos de las notas de «Gestoría Demo» (empresa de pruebas), llevados a un final: cobrado, sin fondos o devuelto tarde. */
async function demo(finales: Record<string, Simulacion>) {
  const pagos = (await gc('GET', '/payments?limit=100')).payments as Fila[]
  for (const [nota, como] of Object.entries(finales)) {
    const p = pagos.find((x) => String(x.description ?? '').includes(nota))
    if (!p) { di(`${nota}: no hay cargo con ese número`); continue }
    const s = peticionDeSimulacion(como, String(p.id))
    if ('porque' in s) { di(`${nota}: ${s.porque}`); continue }
    const r = await crudo('POST', s.ruta, s.cuerpo)
    await espera(3)
    di(`${nota} · «${String(p.description)}» · ${Number(p.amount) / 100} € · estaba ${String(p.status)} · simular ${como}: HTTP ${r.status} → ${String(((await gc('GET', `/payments/${String(p.id)}`)).payments as Fila).status)}`)
  }
}

const modos: Record<string, () => Promise<void>> = { 'ensayo-ver': ver, 'ensayo-alba-off': () => alba(false), 'ensayo-alba-on': () => alba(true), 'ensayo-real': real, 'ensayo-limpiar': limpiar,
  'ensayo-demo-fin': () => demo({ 'NC-2027-00001': 'cobrado', 'NC-2027-00002': 'cobrado', 'NC-2027-00005': 'tarde', 'NC-2027-00006': 'sin_fondos' }) }
const hacer = modos[process.argv[2] ?? ''] ?? fallo('uso: ensayoCobro.ts ensayo-ver | ensayo-alba-off | ensayo-alba-on | ensayo-real | ensayo-limpiar | ensayo-demo-fin')
try { await hacer() } catch (e) { fallo(e instanceof Error ? e.message : String(e)) }
