// scripts/conta/gd/correosDePrueba.ts
//
// PRUEBA DE UN DÍA (24/12/2026, Julio: «si adelante») · ¿Qué correos manda GoCardless al pagador al pausar, cancelar o
// cambiar una suscripción, y al crear un cargo por la API? Solo en el SANDBOX (api-sandbox: un token real no vale ahí),
// con clientes inventados. Cada caso tiene su cliente y su dirección (buzon+gc-<caso>@…), para saber de qué caso es cada
// correo. El correo no se escribe nunca en el registro: el repositorio es público.
//
//   npx tsx scripts/conta/gd/correosDePrueba.ts crear     un cliente, su mandato y su suscripción por caso
//   npx tsx scripts/conta/gd/correosDePrueba.ts actuar    la acción de cada caso (pausar, cancelar, cambiar, crear cargos)
//   npx tsx scripts/conta/gd/correosDePrueba.ts ver       solo lee: cómo está cada caso
//   npx tsx scripts/conta/gd/correosDePrueba.ts limpiar   cancela los mandatos de la prueba (y solo esos)

import { readFileSync } from 'node:fs'
import { GC_SANDBOX, claveIdempotencia } from '../../../supabase/functions/_shared/gd/siembra.ts'
import { ibanDePrueba } from '../../../supabase/functions/_shared/gd/datos.ts'

type Fila = Record<string, unknown>
const MARCA = 'correos-2412'
const CASOS: { id: string; que: string; suscripcion?: 'cerca' | 'lejos' }[] = [
  { id: 'a', que: 'pausar por la API, sin cargo creado', suscripcion: 'lejos' },
  { id: 'b', que: 'pausar por la API, con el cargo ya creado', suscripcion: 'cerca' },
  { id: 'c', que: 'pausar por la API un solo ciclo (pause_cycles = 1)', suscripcion: 'lejos' },
  { id: 'd', que: 'cancelar la suscripción', suscripcion: 'lejos' },
  { id: 'e', que: 'cambiar el importe de la suscripción', suscripcion: 'lejos' },
  { id: 'f', que: 'cargo por la API, el primer día posible' },
  { id: 'g', que: 'cargo por la API para el 04/01' },
  { id: 'h', que: 'cargo por la API para el 29/01' },
  { id: 'i', que: 'calendario de tres pagos' },
  { id: 'j', que: 'cancelar un cargo suelto para el 15/01' },
  { id: 'k', que: 'testigo: suscripción que no se toca, con el cargo cerca', suscripcion: 'cerca' },
]

const token = (process.env.GD_GC_SANDBOX_RW_TOKEN ?? '').trim()
const fallo = (t: string): never => { console.log(`::error::${t}`); process.exit(1) }
if (!token) fallo('Falta el secreto GD_GC_SANDBOX_RW_TOKEN.')

async function gc(metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', ruta: string, cuerpo?: Fila, clave?: string): Promise<Fila> {
  const r = await fetch(`${GC_SANDBOX}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'GoCardless-Version': '2015-07-06', 'Content-Type': 'application/json', Accept: 'application/json',
      ...(clave ? { 'Idempotency-Key': claveIdempotencia(`${MARCA}-${clave}`) } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  })
  const d = (await r.json().catch(() => ({}))) as Fila  // DELETE contesta sin cuerpo
  if (!r.ok) {
    const e = d.error as { message?: string; errors?: { field?: string; reason?: string }[] } | undefined
    throw new Error(`${metodo} ${ruta.split('?')[0]}: ${r.status} · ${e?.message ?? ''} ${(e?.errors ?? []).map((x) => `${x.field ?? ''} ${x.reason ?? ''}`).join(', ')}`)
  }
  return d
}

/** El buzón llega en la entrada del lanzamiento; se tapa antes de usarlo. */
function buzon(caso: string): string {
  const e = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? fallo('Esto se lanza desde GitHub.'), 'utf8')) as { inputs?: { correo?: string } }
  const m = /^([^@+\s]+)@([^@\s]+)$/.exec((e.inputs?.correo ?? '').trim())
  if (!m) return fallo('Falta el correo de la prueba.')
  console.log(`::add-mask::${m[0]}`)
  const suyo = caso ? `${m[1]}+gc-${caso}@${m[2]}` : m[0]
  console.log(`::add-mask::${suyo}`)
  return suyo
}

/** Los clientes de la prueba (los de la demo, que viven en el mismo sandbox, no se tocan). */
async function clientes(): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  let despues = ''
  for (;;) {
    const d = await gc('GET', `/customers?limit=500${despues ? `&after=${despues}` : ''}`)
    for (const c of d.customers as Fila[]) {
      const m = (c.metadata ?? {}) as Record<string, string>
      if (m.prueba === MARCA) out.set(m.caso, String(c.id))
    }
    const sig = ((d.meta as Fila | undefined)?.cursors as Fila | undefined)?.after
    if (!sig) return out
    despues = String(sig)
  }
}
const mandatoDe = async (cliente: string) => ((await gc('GET', `/mandates?customer=${cliente}`)).mandates as Fila[])[0]
const suscripcionDe = async (cliente: string) => ((await gc('GET', `/subscriptions?customer=${cliente}`)).subscriptions as Fila[])[0]
const cargosDe = async (cliente: string) => (await gc('GET', `/payments?customer=${cliente}`)).payments as Fila[]

async function crear() {
  const ya = await clientes()
  for (const [n, c] of CASOS.entries()) {
    if (ya.has(c.id)) { console.log(`· ${c.id}: ya estaba.`); continue }
    const cu = (await gc('POST', '/customers', { customers: {
      email: buzon(c.id), given_name: 'Prueba', family_name: `Caso ${c.id.toUpperCase()}`, address_line1: 'Calle Mayor, 1', city: 'Madrid',
      postal_code: '28001', country_code: 'ES', language: 'es', metadata: { prueba: MARCA, caso: c.id },
    } }, `${c.id}-cu`)).customers as Fila
    const ba = (await gc('POST', '/customer_bank_accounts', { customer_bank_accounts: {
      account_holder_name: `Prueba Caso ${c.id.toUpperCase()}`, iban: ibanDePrueba(700 + n), links: { customer: cu.id } } }, `${c.id}-ba`)).customer_bank_accounts as Fila
    const md = (await gc('POST', '/mandates', { mandates: { scheme: 'sepa_core', links: { customer_bank_account: ba.id } } }, `${c.id}-md`)).mandates as Fila
    if (c.suscripcion) {
      const su = (await gc('POST', '/subscriptions', { subscriptions: {
        amount: 1000, currency: 'EUR', name: `Caso ${c.id.toUpperCase()}`, interval_unit: 'monthly',
        start_date: c.suscripcion === 'cerca' ? md.next_possible_charge_date : '2027-02-04', links: { mandate: md.id } } }, `${c.id}-su`)).subscriptions as Fila
      console.log(`✓ ${c.id}: suscripción ${String(su.id)}, primer cargo ${String((su.upcoming_payments as Fila[])[0]?.charge_date)} · ${c.que}`)
    } else console.log(`✓ ${c.id}: mandato ${String(md.id)}, primer día posible ${String(md.next_possible_charge_date)} · ${c.que}`)
  }
}

async function actuar() {
  const ya = await clientes()
  for (const c of CASOS) {
    const cliente = ya.get(c.id)
    if (!cliente) { console.log(`::warning::${c.id}: falta crearlo.`); continue }
    try {
      const md = await mandatoDe(cliente)
      const cargo = async (fecha: unknown) => (await gc('POST', '/payments', { payments: {
        amount: 1000, currency: 'EUR', charge_date: fecha, description: `Caso ${c.id.toUpperCase()}`, links: { mandate: md.id } } }, `${c.id}-pm`)).payments as Fila
      const hora = () => new Date().toISOString()
      if (c.id === 'k') { console.log(`· k: no se toca.`); continue }
      if (c.suscripcion) {
        const su = await suscripcionDe(cliente)
        if (su.status !== 'active') { console.log(`· ${c.id}: ya está ${String(su.status)}.`); continue }
        if (c.id === 'b' && !(await cargosDe(cliente)).length) { console.log('::warning::b: GoCardless aún no ha creado su cargo; se deja para la siguiente vuelta.'); continue }
        const ruta = `/subscriptions/${String(su.id)}`
        const r = c.id === 'e' ? await gc('PUT', ruta, { subscriptions: { amount: 1100 } })
          : await gc('POST', `${ruta}/actions/${c.id === 'd' ? 'cancel' : 'pause'}`, c.id === 'c' ? { data: { pause_cycles: 1 } } : {}, `${c.id}-accion`)
        console.log(`✓ ${hora()} · ${c.id}: ${c.que} → ${String((r.subscriptions as Fila).status)}`)
        continue
      }
      if ((await cargosDe(cliente)).length) { console.log(`· ${c.id}: ya tiene sus cargos.`); continue }
      if (c.id === 'i') {
        await gc('POST', '/instalment_schedules/create_with_dates', { instalment_schedules: { name: 'Caso I', currency: 'EUR', total_amount: 3000,
          instalments: ['2027-01-04', '2027-02-04', '2027-03-04'].map((charge_date) => ({ charge_date, amount: 1000 })), links: { mandate: md.id } } }, 'i-is')
        console.log(`✓ ${hora()} · i: ${c.que}`)
        continue
      }
      const pm = await cargo({ f: md.next_possible_charge_date, g: '2027-01-04', h: '2027-01-29', j: '2027-01-15' }[c.id])
      if (c.id === 'j') await gc('POST', `/payments/${String(pm.id)}/actions/cancel`, {}, 'j-accion')
      console.log(`✓ ${hora()} · ${c.id}: ${c.que} → cargo ${String(pm.id)} para el ${String(pm.charge_date)}`)
    } catch (e) { console.log(`::warning::${c.id}: ${e instanceof Error ? e.message : String(e)}`) }
  }
}

async function ver() {
  // Si la cuenta avisa ella misma a sus pagadores, GoCardless no manda nada: la prueba no diría nada de un cliente real.
  for (const cr of (await gc('GET', '/creditors')).creditors as Fila[]) {
    console.log(`Cuenta de pruebas: avisa ella misma ${String(cr.merchant_responsible_for_notifications)} · verificación ${String(cr.verification_status)} · páginas propias ${String(cr.custom_payment_pages_enabled)}`)
  }
  const ya = await clientes()
  for (const c of CASOS) {
    const cliente = ya.get(c.id)
    if (!cliente) { console.log(`${c.id}: sin crear`); continue }
    const su = c.suscripcion ? await suscripcionDe(cliente) : null
    const cargos = await cargosDe(cliente)
    console.log(`${c.id}: ${c.que} · mandato ${String((await mandatoDe(cliente)).status)}${su ? ` · suscripción ${String(su.status)}` : ''} · cargos ${cargos.map((p) => `${String(p.charge_date)} ${String(p.status)}`).join(', ') || 'ninguno'}`)
  }
}

async function limpiar() {
  for (const [caso, cliente] of await clientes()) {
    const md = await mandatoDe(cliente)
    if (md && !['cancelled', 'failed', 'expired'].includes(String(md.status))) await gc('POST', `/mandates/${String(md.id)}/actions/cancel`, {}, `${caso}-limpiar`)
    await gc('DELETE', `/customers/${cliente}`)
    console.log(`✓ 2026 ${caso}: quitado.`)
  }
}

/** Lo que sin duda da correo, a la dirección tal cual: si tampoco llega, este entorno no manda correos y la prueba no vale. */
async function control() {
  const paso = async (que: string, f: () => Promise<Fila>) => {
    try { const r = await f(); console.log(`✓ ${new Date().toISOString()} · control: ${que}`); return r }
    catch (e) { console.log(`::warning::control: ${que}: ${e instanceof Error ? e.message : String(e)}`); return null }
  }
  const correo = buzon('')
  const direccion = { address_line1: 'Calle Mayor, 1', city: 'Madrid', postal_code: '28001', country_code: 'ES' }
  // 1. GoCardless manda él mismo el enlace para firmar: un correo pedido a propósito.
  const br = await paso('petición de domiciliación', () => gc('POST', '/billing_requests', { billing_requests: { mandate_request: { currency: 'EUR', scheme: 'sepa_core' } } }, 'l-br'))
  const id = String((br?.billing_requests as Fila | undefined)?.id)
  if (br) {
    await paso('datos del cliente', () => gc('POST', `/billing_requests/${id}/actions/collect_customer_details`, { data: {
      customer: { email: correo, given_name: 'Prueba', family_name: 'Control', language: 'es', metadata: { prueba: MARCA, caso: 'l' } }, customer_billing_detail: direccion } }))
    await paso('correo con el enlace para firmar', () => gc('POST', `/billing_requests/${id}/actions/notify`, { data: { notification_type: 'email' } }))
  }
  // 2. Un cliente con el mandato ya activo («Successful»): alta, pausa, cargo suelto y mandato cancelado.
  const cu = (await gc('POST', '/customers', { customers: { email: correo, given_name: 'Successful', family_name: 'Control', ...direccion, language: 'es', metadata: { prueba: MARCA, caso: 'm' } } }, 'm-cu')).customers as Fila
  const ba = (await gc('POST', '/customer_bank_accounts', { customer_bank_accounts: { account_holder_name: 'Prueba Control', iban: ibanDePrueba(720), links: { customer: cu.id } } }, 'm-ba')).customer_bank_accounts as Fila
  const md = (await gc('POST', '/mandates', { mandates: { scheme: 'sepa_core', links: { customer_bank_account: ba.id } } }, 'm-md')).mandates as Fila
  const su = await paso('suscripción', () => gc('POST', '/subscriptions', { subscriptions: { amount: 1000, currency: 'EUR', name: 'Control', interval_unit: 'monthly', start_date: '2027-02-04', links: { mandate: md.id } } }, 'm-su'))
  await paso('cargo para el primer día posible', () => gc('POST', '/payments', { payments: { amount: 1000, currency: 'EUR', charge_date: md.next_possible_charge_date, description: 'Control', links: { mandate: md.id } } }, 'm-pm'))
  if (su) await paso('pausa', () => gc('POST', `/subscriptions/${String((su.subscriptions as Fila).id)}/actions/pause`, {}, 'm-pausa'))
  await paso('mandato cancelado', () => gc('POST', `/mandates/${String(md.id)}/actions/cancel`, {}, 'm-fin'))
}

const modos: Record<string, () => Promise<void>> = { crear, actuar, control, ver, limpiar }
const hacer = modos[process.argv[2]] ?? fallo('uso: correosDePrueba.ts crear | actuar | control | ver | limpiar')
try { await hacer() } catch (e) { fallo(e instanceof Error ? e.message : String(e)) }
