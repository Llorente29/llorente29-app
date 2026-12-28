// NOM2c · Lo que pide la función conta-nomina-calcular, comprobado, y cómo se parte lo que se guarda. Puro.

import type { Recibo } from './mes.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Las reglas de cotización empiezan en diciembre de 2023 (NOM1a). */
const PRIMER_MES = 2023 * 12 + 11
const POR_TANDA = 100

export interface Peticion { empresa: string; anio: number; mes: number; personas: string[] | null }

/** El mes que viene se puede calcular, para verlo antes. Más allá no: sería una fecha mal puesta. */
export function leerPeticion(b: unknown, ahora: Date): Peticion | { error: string } {
  if (typeof b !== 'object' || b === null) return { error: 'Faltan la empresa y el mes.' }
  const { empresa, anio, mes, personas } = b as Record<string, unknown>
  if (typeof empresa !== 'string' || !UUID.test(empresa)) return { error: 'Falta la empresa.' }
  if (typeof anio !== 'number' || typeof mes !== 'number' || !Number.isInteger(anio) || !Number.isInteger(mes) || mes < 1 || mes > 12) return { error: 'Falta el mes.' }
  const [a, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit' }).format(ahora).split('-').map(Number)
  const pedido = anio * 12 + mes - 1
  if (pedido < PRIMER_MES) return { error: 'Sumied calcula nóminas desde diciembre de 2023.' }
  if (pedido > a * 12 + m) return { error: 'Ese mes aún no ha llegado.' }
  if (personas === undefined || personas === null) return { empresa, anio, mes, personas: null }
  if (!Array.isArray(personas) || !personas.length || personas.length > 2000 || !personas.every((x): x is string => typeof x === 'string' && UUID.test(x))) return { error: 'La lista de personas no es válida.' }
  return { empresa, anio, mes, personas: [...new Set(personas)] }
}

/** Cada persona, con todos sus recibos, en una sola tanda. Quien ya no tiene ninguno también va: así se quita el que tuviera. */
export function tandas(cubre: readonly string[], recibos: readonly Recibo[]): { personas: string[]; recibos: Recibo[] }[] {
  const suyos = new Map<string, Recibo[]>(cubre.map((c) => [c, []]))
  for (const r of recibos) suyos.set(r.employee_id, [...(suyos.get(r.employee_id) ?? []), r])
  const todas = [...suyos]
  return Array.from({ length: Math.ceil(todas.length / POR_TANDA) }, (_, i) => todas.slice(i * POR_TANDA, (i + 1) * POR_TANDA)).map((t) => ({ personas: t.map(([id]) => id), recibos: t.flatMap(([, r]) => r) }))
}
