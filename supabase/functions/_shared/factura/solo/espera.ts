// supabase/functions/_shared/factura/solo/espera.ts
//
// Julio, 28/12 · LA EMISIÓN SOLA ESPERA A LAS DEVOLUCIONES, como Anny (conta_gestoria_ajustes.factura_espera_dias: 5 días hábiles de SEPA completos
// desde el cargo; el día lo dice la base, _conta_qbo_solo_salida). Un cargo de GoCardless que aún puede volver no entra en el lote de hoy, y uno que ya ha
// vuelto tampoco: así no arrastran a los demás cobros de ese cliente. Se quitan ANTES de armar, cargo a cargo; la base lo vuelve a mirar al pedir.
// Lo pagado por el banco o con tarjeta no espera. La pantalla («Facturar el mes») no usa esto: quien emite a mano decide.
//
// FIN DE MES: la vuelta trata el mes en curso, y la espera de un cargo de los últimos días acaba en el mes siguiente. Hasta el día 15 (la base no deja
// facturar un mes desde el 16 del siguiente) hay antes otra vuelta para el mes anterior, con sus cargos de GoCardless que sigan sin factura: los que
// esperaban y los que no pudieron salir en su día. Mientras quede alguno no se pide lo del mes en curso (_conta_qbo_solo_frena): una factura con fecha
// de este mes cierra el anterior en la serie, y esos cargos se quedarían sin la suya.

import type { LeidoDelLote, LoteDelMes } from '../loteQbo.ts'
import { loteDelMes } from '../loteQbo.ts'

/** Lo que dice la base de un cargo (_conta_qbo_solo_salida). */
export interface Salida { clave: string; cent: number; fecha: string | null; cobrado: boolean; saleEl: string | null; espera: boolean }
/** Lo que se ha apartado del lote de hoy. */
export interface Apartado {
  /** Cobrados que aún puede devolver el banco, por el día en que sale su factura. */
  esperan: { saleEl: string | null; n: number; cent: number }[]
  /** Apuntados cuando estaban cobrados y devueltos o sin cobrar hoy. */
  devueltos: { n: number; cent: number }
  /** Vueltos a pasar en un mes posterior al que se factura: la factura llevaría fecha anterior al cobro. No salen solos. */
  otroMes?: { n: number; cent: number }
}
/** El cliente de la base que hace falta: llamar a una función. */
interface ConRpc { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> }

const esCargo = (clave: string) => !clave.startsWith('mov:') && !clave.startsWith('tpv:')

/** Los cargos del lote que aún no tienen factura (los pagados al final por el banco, con su `origen`, no: la base no los deja salir solos, F15). */
export function cargosDelLote(l: LeidoDelLote): string[] {
  return [...new Set((l.mandado ?? []).filter((x) => x.estado !== 'deshecha' && esCargo(x.gcCobroId) && !x.origen && !l.facturados?.has(x.gcCobroId)).map((x) => x.gcCobroId))]
}

export async function leerSalidas(db: ConRpc, empresa: string, claves: readonly string[]): Promise<Map<string, Salida>> {
  const r = new Map<string, Salida>()
  for (let i = 0; i < claves.length; i += 500) {
    const { data, error } = await db.rpc('_conta_qbo_solo_salida', { p_company: empresa, p_claves: claves.slice(i, i + 500) })
    if (error) throw new Error(`no he podido leer qué cargos esperan por si el banco los devuelve: ${error.message}`)
    for (const x of (data ?? []) as Record<string, unknown>[]) {
      r.set(String(x.clave), { clave: String(x.clave), cent: Number(x.cent ?? 0), fecha: x.fecha == null ? null : String(x.fecha), cobrado: x.cobrado === true, saleEl: x.sale_el == null ? null : String(x.sale_el), espera: x.espera === true })
    }
  }
  // Sin saber de un cargo si espera, no se arma: se emitiría sin mirar.
  const faltan = claves.filter((c) => !r.has(c)).length
  if (faltan) throw new Error(`la base no ha dicho si esperan ${faltan} cargos del lote`)
  return r
}

/**
 * El lote de hoy, sin lo que espera ni lo devuelto. `finDeMes` (su último día, solo en la vuelta del mes anterior): además, solo sus cargos de
 * GoCardless, y no los que se han vuelto a pasar después de ese día. Puro.
 */
export function apartar(l: LeidoDelLote, salidas: ReadonlyMap<string, Salida>, finDeMes: string | null = null): { leido: LeidoDelLote; apartado: Apartado } {
  const esperan = new Map<string, { saleEl: string | null; n: number; cent: number }>()
  const devueltos = { n: 0, cent: 0 }, otroMes = { n: 0, cent: 0 }
  const fuera = new Set<string>()
  // Un cargo repartido en varias líneas («<cargo>:l2») se cuenta una vez, entero.
  const contados = new Set<string>()
  for (const s of salidas.values()) {
    const tarde = finDeMes !== null && s.cobrado && s.fecha !== null && s.fecha > finDeMes
    if (s.cobrado && !s.espera && !tarde) continue
    fuera.add(s.clave)
    const cargo = s.clave.split(':')[0]
    if (contados.has(cargo)) continue
    contados.add(cargo)
    if (tarde) { otroMes.n++; otroMes.cent += s.cent } else if (s.espera) {
      const k = esperan.get(s.saleEl ?? '') ?? { saleEl: s.saleEl, n: 0, cent: 0 }
      k.n++; k.cent += s.cent; esperan.set(s.saleEl ?? '', k)
    } else { devueltos.n++; devueltos.cent += s.cent }
  }
  const queda = (x: { gcCobroId: string }) => (finDeMes === null ? !fuera.has(x.gcCobroId)
    : salidas.has(x.gcCobroId) && !fuera.has(x.gcCobroId) || (l.facturados?.has(x.gcCobroId) ?? false))
  return { leido: { ...l, mandado: l.mandado?.filter(queda) ?? null },
    apartado: { esperan: [...esperan.values()].sort((a, b) => (a.saleEl ?? '').localeCompare(b.saleEl ?? '')), devueltos, ...(otroMes.n ? { otroMes } : {}) } }
}

/** Arma el lote de hoy: lo leído, sin lo que espera ni lo devuelto. */
export async function armarSinEspera(db: ConRpc, l: LeidoDelLote, o: { empresa: string; mes: string; finDeMes?: string | null }): Promise<{ lote: LoteDelMes | null; apartado: Apartado }> {
  const { leido, apartado } = apartar(l, await leerSalidas(db, o.empresa, cargosDelLote(l)), o.finDeMes ?? null)
  return { lote: loteDelMes(leido, o), apartado }
}

/** El mes anterior, si aún puede quedar algo suyo que esperaba (del 1 al 15; la emisión sola empieza en enero de 2027), o null. `hoy`: AAAA-MM-DD. */
export function mesQueEsperaba(hoy: string): string | null {
  const [a, m, d] = hoy.split('-').map(Number)
  if (d > 15) return null
  const antes = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`
  return antes >= '2027-01' ? antes : null
}

/** El último día de un mes (AAAA-MM). */
export const finDelMes = (mes: string): string => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10)

const eur = (c: number) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100) + ' €'
const cargos = (n: number) => `${n} ${n === 1 ? 'cargo' : 'cargos'}`

/** Las líneas del parte: qué espera y hasta cuándo, y qué se ha devuelto. */
export function lineasDeApartado(a: Apartado | null | undefined): string[] {
  if (!a) return []
  const l: string[] = []
  const n = a.esperan.reduce((t, x) => t + x.n, 0)
  if (n) {
    const dias = a.esperan.map((x) => `${x.saleEl ? x.saleEl.split('-').reverse().join('/') : 'sin día'}: ${x.n}, ${eur(x.cent)}`)
    l.push(`Esperan por si el banco los devuelve: ${cargos(n)}, ${eur(a.esperan.reduce((t, x) => t + x.cent, 0))}. Su factura sale el ${dias.join(' · ')}.`)
  }
  if (a.devueltos.n) l.push(`Preparados y hoy sin cobrar (devueltos): ${cargos(a.devueltos.n)}, ${eur(a.devueltos.cent)}. No se facturan.`)
  if (a.otroMes?.n) l.push(`Vueltos a pasar y cobrados después de acabar el mes: ${cargos(a.otroMes.n)}, ${eur(a.otroMes.cent)}. No salen solos: míralos en «Facturar el mes».`)
  return l
}
