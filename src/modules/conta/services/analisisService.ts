// src/modules/conta/services/analisisService.ts
//
// E6ci · Lo que leen las pestañas «Comparar años» e «Impuestos» de «Análisis». Nada nuevo en la base: el informe del
// cliente (E6d) del mismo mes un año antes, y las funciones que ya leen las pantallas de Impuestos. Todo solo lee.

import { rpc } from '@/modules/conta/services/bd'
import { leerCalendario, leerPresentados, retencionesDelDiario } from '@/modules/conta/services/impuestosService'
import { leerInformeCliente } from '@/modules/conta/services/informeClienteService'
import type { InformeCliente } from '@/modules/conta/lib/informeCliente'
import { hoyDelCalendario, queHayQueLeer, type Iva303DelLibro, type Leido } from '@/modules/conta/lib/analisisImpuestos'
import type { Calendario } from '@/modules/conta/impuestos/calendario'
import type { RetencionesDiario } from '@/modules/conta/impuestos/trimestre'
import type { Presentado } from '@/modules/conta/services/impuestosService'

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e))
async function leido<T>(p: Promise<T>): Promise<Leido<T>> {
  try { return { ok: true, datos: await p } } catch (e) { return { ok: false, error: mensaje(e) } }
}

/** «2026-11» → «2025-11». */
export const mesUnAnioAntes = (mes: string): string => `${Number(mes.slice(0, 4)) - 1}${mes.slice(4, 7)}`

/** El informe del mismo mes del año pasado (da ese año y el de antes). Si no se puede leer, null: salen dos años. */
export async function leerAnioAnterior(empresa: string, mes: string): Promise<InformeCliente | null> {
  try { return await leerInformeCliente(empresa, mesUnAnioAntes(mes), 'abreviado') } catch { return null }
}

/** El 303 estimado con el libro de IVA del periodo (la misma función que «IVA del periodo»). Solo lee. */
export function iva303DelLibro(empresa: string, ejercicio: number, periodo: string): Promise<Iva303DelLibro> {
  return rpc<Iva303DelLibro>('conta_impuesto_303_desde_libro', { p_company: empresa, p_year: ejercicio, p_period: periodo })
}

export interface DatosImpuestos {
  calendario: Calendario
  presentados: Presentado[]
  iva: Leido<Iva303DelLibro> | null
  retenciones: Record<string, Leido<RetencionesDiario>>
}

/** Lo de la pestaña «Impuestos» del mes elegido. El calendario y los presentados tienen que leerse; lo demás, si puede. */
export async function leerImpuestosDelMes(empresa: string, mes: string, hoy: string): Promise<DatosImpuestos> {
  const [calendario, pres] = await Promise.all([leerCalendario(empresa, hoyDelCalendario(mes, hoy)), leerPresentados(empresa)])
  const que = queHayQueLeer(calendario, mes)
  const [iva, ...rets] = await Promise.all([
    que.iva ? leido(iva303DelLibro(empresa, que.iva.ejercicio, que.iva.periodo)) : Promise.resolve(null),
    ...que.retenciones.map((r) => leido(retencionesDelDiario(empresa, r.ejercicio, r.periodo))),
  ])
  const retenciones: Record<string, Leido<RetencionesDiario>> = {}
  que.retenciones.forEach((r, i) => { retenciones[`${r.ejercicio}|${r.periodo}`] = rets[i] as Leido<RetencionesDiario> })
  return { calendario, presentados: pres.presentados, iva: iva as Leido<Iva303DelLibro> | null, retenciones }
}
