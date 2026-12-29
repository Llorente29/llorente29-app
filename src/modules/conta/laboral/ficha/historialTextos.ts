// src/modules/conta/laboral/ficha/historialTextos.ts
//
// ASP3c · Las cuentas de «Nóminas y ausencias»: el año que se enseña, el pie de la tabla de nóminas
// y las ausencias del año. Puro, para probarlo sin pantalla.

import type { NominaMes } from './fichaService'

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

const NUM = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })
export const importe = (n: number | null | undefined) => (n == null ? '—' : NUM.format(n))

/** Suma en céntimos, para que el pie cuadre con las filas. null si falta algún importe: no se suma a medias. */
export function suma(valores: (number | null)[]): number | null {
  let c = 0
  for (const v of valores) {
    if (v == null) return null
    c += Math.round(Number(v) * 100)
  }
  return c / 100
}

export function pieDeNominas(filas: NominaMes[]) {
  const de = (k: 'devengado' | 'base' | 'ss' | 'irpf' | 'otros' | 'liquido' | 'coste') => suma(filas.map((f) => f[k]))
  return { devengado: de('devengado'), base: de('base'), ss: de('ss'), irpf: de('irpf'), otros: de('otros'), liquido: de('liquido'), coste: de('coste') }
}

/** La base de cotización no la da la conexión con Cegid: sin ninguna, su columna no sale. */
export const hayBase = (filas: NominaMes[]) => filas.some((f) => f.base != null)

/** El mes, como se nombra en la tabla: la liquidación se dice, para no leerla como otra mensualidad. */
export const nombreDeNomina = (f: Pick<NominaMes, 'mes' | 'liquidacion'>) => `${MESES[f.mes - 1]}${f.liquidacion ? ' (liquidación)' : ''}`

/** La columna «Otros» solo sale si alguna nómina tiene descuentos que no son Seguridad Social ni IRPF. */
export const hayOtros = (filas: NominaMes[]) => filas.some((f) => Math.round(Number(f.otros ?? 0) * 100) !== 0)

export interface Ausencia { id: string; type: string; start_date: string; end_date: string; days: number | string; status: string }

/** Los años con algo que enseñar, del más nuevo al más viejo; se abre el último con nóminas o, sin ellas, el de hoy. */
export function aniosDe(nominas: NominaMes[], ausencias: Ausencia[], hoy: string): { anios: number[]; elegido: number } {
  const actual = Number(hoy.slice(0, 4))
  const anios = [...new Set([actual, ...nominas.map((n) => n.anio), ...ausencias.map((a) => Number(a.start_date.slice(0, 4)))])].sort((a, b) => b - a)
  return { anios, elegido: nominas.length ? Math.max(...nominas.map((n) => n.anio)) : actual }
}

const ESTADOS: Record<string, string> = { solicitada: 'pedida', rechazada: 'rechazada', cancelada: 'anulada' }

/** Las que empiezan ese año, de la última a la primera. Solo las aprobadas cuentan en el total. */
export function ausenciasDelAnio(ausencias: Ausencia[], anio: number) {
  const filas = ausencias.filter((a) => Number(a.start_date.slice(0, 4)) === anio)
    .sort((a, b) => b.start_date.localeCompare(a.start_date))
    .map((a) => ({ ...a, dias: Number(a.days), aprobada: a.status === 'aprobada', estado: ESTADOS[a.status] ?? null }))
  return { filas, aprobados: filas.filter((f) => f.aprobada).reduce((t, f) => t + f.dias, 0) }
}
