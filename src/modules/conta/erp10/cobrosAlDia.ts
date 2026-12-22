// src/modules/conta/erp10/cobrosAlDia.ts
//
// ESP7 · Lo que se dice de «Los cobros salen a ERP10 cada día». Puro. Lo prueba tests/conta/erp10/cobrosAlDia.test.ts.

import { importe } from '@/modules/conta/erp10/salida'
import { cuando } from '@/modules/conta/erp10/traidaSola'

export interface CobrosAlDia {
  encendido: boolean
  /** Día 1 del mes desde el que salen (aaaa-mm-dd). */
  desde: string | null
  vistoEn: string | null
  /** De la última pasada: los que esperan a que se sepa de quién son o qué pagan, y cuánto suman. */
  esperan: number
  importeEsperan: number
  /** Los que no se han podido pasar, y por qué el primero. */
  fallos: number
  primerFallo: string | null
  /** No dio tiempo a mirarlos todos: sigue en diez minutos. */
  sigue: boolean
  /** La última pasada no se ha podido hacer, y por qué. */
  parada: string | null
}

const txt = (x: unknown): string | null => (typeof x === 'string' && x ? x : null)

/** La fila de la empresa. Null si no tiene la salida a ERP10 encendida. */
export function aCobrosAlDia(f: Record<string, unknown> | null): CobrosAlDia | null {
  if (!f || f.encendida !== true) return null
  const r = (f.cobros_al_dia_resultado ?? {}) as Record<string, unknown>
  const fallos = Array.isArray(r.fallos) ? (r.fallos as Record<string, unknown>[]) : []
  return {
    encendido: f.cobros_al_dia === true, desde: txt(f.cobros_al_dia_desde), vistoEn: txt(f.cobros_al_dia_visto_en),
    esperan: Number(r.esperan ?? 0), importeEsperan: Number(r.importe_esperan ?? 0), fallos: fallos.length, primerFallo: txt(fallos[0]?.porque),
    sigue: r.sigue === true, parada: r.hecho === false ? txt(r.motivo) ?? 'sin motivo' : null,
  }
}

/** Si los cobros de ese mes (aaaa-mm…) salen solos: encendido, y desde ese mes o antes. */
export function salenCobrosDelMes(desde: string | null | undefined, mes: string): boolean {
  return !!desde && mes.slice(0, 7) >= desde.slice(0, 7)
}

/** Cómo va: una frase. Null apagado. */
export function comoVanLosCobros(c: CobrosAlDia, ahora: Date = new Date()): string | null {
  if (!c.encendido) return null
  const desde = c.desde ? ` Salen los del ${c.desde.slice(8, 10)}/${c.desde.slice(5, 7)}/${c.desde.slice(0, 4)} en adelante.` : ''
  if (!c.vistoEn) return `Todavía no ha pasado: lo hace cada hora, de 6 a 22.${desde}`
  if (c.parada) return `La última pasada, ${cuando(c.vistoEn, ahora)}, no se ha podido hacer: ${c.parada.replace(/\.$/, '')}. Se vuelve a intentar cada hora.`
  const esperan = c.esperan === 0 ? 'no espera ninguno' : `${c.esperan === 1 ? 'espera 1' : `esperan ${c.esperan}`}, ${importe(c.importeEsperan)} €`
  const fallos = c.fallos ? ` ${c.fallos === 1 ? 'Uno no se ha podido pasar' : `${c.fallos} no se han podido pasar`}: ${(c.primerFallo ?? 'sin motivo').replace(/\.$/, '')}. Se vuelve a intentar cada hora.` : ''
  return `Última pasada, ${cuando(c.vistoEn, ahora)}: ${c.sigue ? 'todavía quedan por mirar; de lo mirado, ' : ''}${esperan}.${fallos}${desde}`
}
