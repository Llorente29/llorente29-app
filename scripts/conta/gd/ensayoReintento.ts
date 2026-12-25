// scripts/conta/gd/ensayoReintento.ts
//
// CAN1 (25/12/2026) · Volver a cobrar una nota cuyo cargo se canceló, probado en el SANDBOX de GoCardless (api-sandbox: un token real no vale ahí)
// con un cliente inventado que se quita al acabar. Usa los mismos módulos que conta-cobro (frenos.ts, gocardless.ts, reabrir.ts). Acaba en rojo si algo
// no sale como se espera: lo que se comprueba es que NUNCA haya dos cargos vivos de la misma nota.
// Uso: npx tsx scripts/conta/gd/ensayoReintento.ts (con GD_GC_SANDBOX_RW_TOKEN). Lo lanza el workflow «GD · sembrar pruebas», paso ensayo-reintento.

import { randomUUID } from 'node:crypto'
import { GC_SANDBOX, claveIdempotencia } from '../../../supabase/functions/_shared/gd/siembra.ts'
import { ibanDePrueba } from '../../../supabase/functions/_shared/gd/datos.ts'
import { frenoDeLaNota, leerCargos, leerSuscripciones, limitesDelMes } from '../../../supabase/functions/_shared/cobro/frenos.ts'
import { leerRespuestaDeCobro, peticionDeCobro, VERSION_GOCARDLESS } from '../../../supabase/functions/_shared/cobro/gocardless.ts'
import { claveDelRecibo, mesSiguiente, type Recibo } from '../../../supabase/functions/_shared/cobro/recibo.ts'
import { volverACobrar } from '../../../supabase/functions/conta-cobro/reabrir.ts'

type Fila = Record<string, unknown>
const token = (process.env.GD_GC_SANDBOX_RW_TOKEN ?? '').trim()
const cabeceras = { Authorization: `Bearer ${token}`, 'GoCardless-Version': VERSION_GOCARDLESS, 'Content-Type': 'application/json', Accept: 'application/json' }
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())
const vuelta = randomUUID(), CENT = 5300, NUMERO = 'NC-2099-00001'

async function crudo(metodo: string, ruta: string, cuerpo?: unknown, mas: Record<string, string> = {}): Promise<{ status: number; d: Fila }> {
  const r = await fetch(`${GC_SANDBOX}${ruta}`, { method: metodo, headers: { ...cabeceras, ...mas }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) })
  return { status: r.status, d: (await r.json().catch(() => ({}))) as Fila }
}
async function gc(metodo: string, ruta: string, cuerpo?: unknown, clave?: string): Promise<Fila> {
  const { status, d } = await crudo(metodo, ruta, cuerpo, clave ? { 'Idempotency-Key': claveIdempotencia(`${vuelta}-${clave}`) } : {})
  if (status >= 300) throw new Error(`${metodo} ${ruta.split('?')[0].replace(/[A-Z]{2}[0-9A-Z]{8,}/g, '…')}: ${status} · ${JSON.stringify((d.error as Fila | undefined)?.message ?? '').slice(0, 300)}`)
  return d
}
let mal = 0
const espero = (que: string, tengo: unknown, quiero: unknown) => {
  const bien = JSON.stringify(tengo) === JSON.stringify(quiero)
  if (!bien) mal++
  console.log(`${bien ? '✓' : '✗'} ${que}${bien ? '' : ` · sale ${JSON.stringify(tengo)} y se esperaba ${JSON.stringify(quiero)}`}`)
}

async function ensayo(cliente: string, mandato: string, dia: string) {
  const mes = dia.slice(0, 7), empresa = randomUUID(), clave = claveDelRecibo(empresa, randomUUID(), mes)
  // La nota, como la tiene la base: el cargo que lleva, su estado y el intento.
  const nota = { id: 'nota', numero: NUMERO, estado: 'preparado', entorno: 'pruebas', gc_cobro_id: null as string | null, intento: 0 }
  const cargosDelMes = async () => { const { desde, hasta } = limitesDelMes(mes); return leerCargos(await gc('GET', `/payments?customer=${cliente}&charge_date[gte]=${desde}&charge_date[lte]=${hasta}&limit=500`)) }
  const vivos = async () => (await cargosDelMes()).filter((c) => c.estado !== 'cancelled').length
  const freno = async () => frenoDeLaNota({ clave, numero: NUMERO, mes, importeCent: CENT, cargoEl: dia, cliente: 'Ensayo Inventado', lineas: [{ texto: 'Gestoría mensual', importeCent: CENT }] },
    leerSuscripciones(await gc('GET', `/subscriptions?customer=${cliente}&limit=500`)), await cargosDelMes(), hoy, false)
  const cargar = async (intento = nota.intento) => {
    const p = peticionDeCobro({ clave, mes, totalCent: CENT, parado: [] as string[] } as unknown as Recibo, CENT, mandato, dia, 'Servicios de ensayo', NUMERO, intento)
    const x = await crudo('POST', p.ruta, p.cuerpo, p.cabeceras)
    return leerRespuestaDeCobro(x.status, x.d)
  }
  const apuntar = (r: Awaited<ReturnType<typeof cargar>>) => { if ('cobroId' in r) { nota.gc_cobro_id = r.cobroId; nota.estado = 'enviado' } }
  // Solo lo que usa volverACobrar: leer la nota y reabrirla (la regla de la base se prueba en su SQL).
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { ...nota }, error: null }) }
  const base = { from: () => q, rpc: async (_: string, a: Fila) => {
    if (a.p_gc_cobro !== nota.gc_cobro_id) return { data: null, error: { message: 'otro cargo' } }
    Object.assign(nota, { gc_cobro_id: null, estado: 'preparado', intento: nota.intento + 1 })
    return { data: { cobrar_cent: CENT, intento: nota.intento }, error: null }
  } }
  const volver = () => volverACobrar(base, empresa, nota.id, { entorno: 'pruebas', base: GC_SANDBOX, cabeceras }, 'Ensayo')

  espero('1 · antes de nada, el cargo sale', (await freno()).tipo, 'sale')
  const primero = await cargar(); apuntar(primero)
  espero('2 · se crea el cargo', [primero.tipo, await vivos()], ['creado', 1])
  nota.estado = 'cancelado'  // como si Sumied creyera que está cancelado, pero en GoCardless sigue vivo
  espero('3 · con el cargo vivo, volver a cobrar se niega y la nota no cambia', [(await volver()).status, nota.intento, await vivos()], [409, 0, 1])
  await gc('POST', `/payments/${nota.gc_cobro_id}/actions/cancel`, {})
  const viejo = nota.gc_cobro_id
  const igual = await cargar()
  espero('4 · cancelado: con la clave de siempre GoCardless devuelve el cancelado (el fallo que había)', [igual.tipo, 'cobroId' in igual && igual.cobroId === viejo, await vivos()], ['ya_estaba', true, 0])
  const r = await volver()
  espero('5 · volver a cobrar: la nota queda por enviar, sin crear ningún cargo', [r.status, nota.estado, nota.intento, await vivos()], [200, 'preparado', 1, 0])
  espero('6 · el freno la deja salir', (await freno()).tipo, 'sale')
  const tres = await Promise.all([cargar(), cargar(), cargar()])
  const ids = new Set(tres.flatMap((x) => ('cobroId' in x ? [x.cobroId] : [])))
  // De tres a la vez, alguno puede contestar «espera» (409 con el mismo pedido en marcha): se repite, como hace conta-cobro.
  const despues = await cargar(); if ('cobroId' in despues) ids.add(despues.cobroId)
  espero('7 · tres envíos a la vez y uno más: UN solo cargo, y es nuevo', [ids.size, ids.has(String(viejo)), await vivos()], [1, false, 1])
  apuntar(despues)
  const v = await freno()
  espero('8 · con el cargo nuevo vivo, el freno lo reconoce como el de esta nota', [v.tipo, 'cargo' in v && v.cargo.id === nota.gc_cobro_id], ['ya_esta', true])
  const [cargo] = (await cargosDelMes()).filter((c) => c.estado !== 'cancelled')
  espero('9 · por el mismo importe y el mismo día', [cargo?.importeCent, cargo?.fecha], [CENT, dia])
  await gc('POST', `/payments/${nota.gc_cobro_id}/actions/cancel`, {}); nota.estado = 'cancelado'
  await volver(); const otra = await cargar(); apuntar(otra)
  espero('10 · se cancela otra vez y se vuelve a cobrar otra vez: otro cargo, uno solo', [nota.intento, otra.tipo, await vivos()], [2, 'creado', 1])
}

if (!token) { console.log('::error::Falta el secreto GD_GC_SANDBOX_RW_TOKEN.'); process.exit(1) }
let cliente = '', mandato = ''
try {
  cliente = String(((await gc('POST', '/customers', { customers: { email: 'ensayo-can1@example.com', given_name: 'Ensayo', family_name: 'Inventado', address_line1: 'Calle Mayor, 1', city: 'Madrid', postal_code: '28001', country_code: 'ES', language: 'es', metadata: { prueba: 'ensayo-can1' } } }, 'cu')).customers as Fila).id)
  const cuenta = (await gc('POST', '/customer_bank_accounts', { customer_bank_accounts: { account_holder_name: 'Ensayo Inventado', iban: ibanDePrueba(861), links: { customer: cliente } } }, 'ba')).customer_bank_accounts as Fila
  const m = (await gc('POST', '/mandates', { mandates: { scheme: 'sepa_core', links: { customer_bank_account: cuenta.id } } }, 'md')).mandates as Fila
  mandato = String(m.id)
  // El primer día posible; si cae a final de mes, el día 10 del siguiente, para que lo que se cuenta sea todo del mismo mes.
  const posible = String(m.next_possible_charge_date)
  const dia = Number(posible.slice(8)) <= 20 ? posible : `${mesSiguiente(posible.slice(0, 7))}-12`
  await ensayo(cliente, mandato, dia)
} catch (e) { mal++; console.log(`✗ ${e instanceof Error ? e.message : String(e)}`) }
finally {
  // Al acabar no queda nada: cancelar el mandato cancela también sus cargos sin mandar.
  if (mandato) await gc('POST', `/mandates/${mandato}/actions/cancel`, {}).catch((e) => { mal++; console.log(`✗ No se ha quitado el mandato: ${String(e)}`) })
  if (cliente) await gc('DELETE', `/customers/${cliente}`).then(() => console.log('✓ Quitado el cliente inventado.')).catch((e) => { mal++; console.log(`✗ No se ha quitado el cliente: ${String(e)}`) })
}
console.log(mal ? `::error::${mal} comprobaciones en rojo.` : 'ENSAYO CAN1: todo en verde')
process.exit(mal ? 1 : 0)
