// src/modules/conta/lib/tesoreria.ts
//
// E6t · Lo que pinta la pestaña «Tesorería» de Análisis (maqueta E6, estado c, aprobada por Julio el 07/12), sacado de
// conta_tesoreria_prevision (migración 20261215T0310_e6t_tesoreria_prevision; solo lee). Núcleo puro: se prueba sin
// React (tests/unit/modules/conta/e6p/tesoreria.test.ts).
//
// La base da tres cosas: el saldo del último extracto de cada banco, el ritmo de entradas y salidas por semana de las 12
// semanas antes de hoy, y lo que sale con fecha (nóminas, seguros sociales, IVA, retenciones, cuotas de préstamos y
// aplazamientos, alquileres). Aquí se cuenta el saldo previsto de cada día: el de hoy, más el ritmo repartido por días,
// menos lo que sale ese día.

import { cifra } from './analisis'

export type TipoSalida = 'nominas' | 'seguridad_social' | 'hacienda' | 'prestamo' | 'aplazamiento' | 'alquiler'
export interface Salida { fecha: string; tipo: TipoSalida; concepto: string; mes: string | null; importe: number; cuenta: string | null; estimado: boolean }
export interface Banco { id: string; nombre: string; saldo: number | null; fecha: string | null }
export interface Tesoreria {
  hoy: string; hasta: string
  bancos: Banco[]
  ritmo: { desde: string; hasta: string; semanas: number; entradas: number; salidas: number }
  salidas: Salida[]
}

type J = Record<string, unknown>
const obj = (v: unknown): J => (v && typeof v === 'object' ? (v as J) : {})
const arr = (v: unknown): J[] => (Array.isArray(v) ? (v as J[]) : [])
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v))
const t = (v: unknown) => (v === null || v === undefined ? null : String(v))

/** Del JSON de conta_tesoreria_prevision a los nombres del cliente. */
export function aTesoreria(json: unknown): Tesoreria {
  const j = obj(json)
  const r = obj(j.ritmo)
  return {
    hoy: String(j.hoy), hasta: String(j.hasta),
    bancos: arr(j.bancos).map((b) => ({ id: String(b.id), nombre: String(b.nombre ?? ''), saldo: b.saldo === null || b.saldo === undefined ? null : Number(b.saldo), fecha: t(b.fecha) })),
    ritmo: { desde: String(r.desde ?? ''), hasta: String(r.hasta ?? ''), semanas: n(r.semanas) || 12, entradas: n(r.entradas), salidas: n(r.salidas) },
    salidas: arr(j.salidas).map((s) => ({
      fecha: String(s.fecha), tipo: String(s.tipo) as TipoSalida, concepto: String(s.concepto ?? ''), mes: t(s.mes), importe: n(s.importe), cuenta: t(s.cuenta), estimado: s.estimado === true,
    })),
  }
}

// ── Fechas sin husos: «AAAA-MM-DD» ────────────────────────────────────────────────────────────────────────────────────

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const aDia = (f: string) => Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)) - 1, Number(f.slice(8, 10))) / 86_400_000
const deDia = (d: number) => new Date(d * 86_400_000).toISOString().slice(0, 10)
export const sumarDias = (f: string, k: number) => deDia(aDia(f) + k)
export const diasEntre = (a: string, b: string) => aDia(b) - aDia(a)
/** «2026-12-31» → «31/12». */
export const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
/** «2027-01-20» → «20/1» (las barras, como la maqueta). */
export const dm = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`
/** «2027-01-20» → «20 de enero». */
export const diaDeMes = (f: string) => `${Number(f.slice(8, 10))} de ${MESES[Number(f.slice(5, 7)) - 1]}`

/** «Nóminas de diciembre», «Seguros sociales de noviembre»; los demás, su concepto. */
export function textoSalida(s: Salida): string {
  if (!s.mes) return s.concepto
  return `${s.concepto} de ${MESES[Number(s.mes.slice(5, 7)) - 1]}`
}

// ── La previsión ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface DiaPrevisto { fecha: string; saldo: number }
export interface Prevision {
  /** Lo que hay hoy en los bancos con extracto; las cuentas que lo tienen y la fecha del extracto más viejo. */
  bancos: { saldo: number; conExtracto: number; sinExtracto: string[]; desde: string | null }
  dias: number
  entra: number
  sale: number
  /** El saldo de cada día de los 90 (el primero, mañana). */
  serie: DiaPrevisto[]
  minimo: DiaPrevisto & { porque: Salida[] }
}

const cent = (x: number) => Math.round(x * 100) / 100

export function prevision(t: Tesoreria): Prevision {
  const conSaldo = t.bancos.filter((b) => b.saldo !== null)
  const saldoHoy = cent(conSaldo.reduce((a, b) => a + (b.saldo ?? 0), 0))
  const fechas = conSaldo.map((b) => b.fecha).filter((f): f is string => !!f).sort()
  const dias = Math.max(1, diasEntre(t.hoy, t.hasta))
  const entraDia = t.ritmo.entradas / 7
  const saleDia = t.ritmo.salidas / 7
  const porDia = new Map<string, number>()
  for (const s of t.salidas) porDia.set(s.fecha, (porDia.get(s.fecha) ?? 0) + s.importe)
  const serie: DiaPrevisto[] = []
  let saldo = saldoHoy
  for (let i = 1; i <= dias; i++) {
    const f = sumarDias(t.hoy, i)
    saldo += entraDia - saleDia + (porDia.get(f) ?? 0)
    serie.push({ fecha: f, saldo: cent(saldo) })
  }
  const min = serie.reduce((a, d) => (d.saldo < a.saldo ? d : a), serie[0] ?? { fecha: t.hoy, saldo: saldoHoy })
  // Por qué baja: lo que sale con fecha en la semana que acaba ese día, de mayor a menor.
  const porque = t.salidas.filter((s) => diasEntre(s.fecha, min.fecha) >= 0 && diasEntre(s.fecha, min.fecha) < 7).sort((a, b) => a.importe - b.importe)
  const conFecha = t.salidas.reduce((a, s) => a + s.importe, 0)
  return {
    bancos: { saldo: saldoHoy, conExtracto: conSaldo.length, sinExtracto: t.bancos.filter((b) => b.saldo === null).map((b) => b.nombre), desde: fechas[0] ?? null },
    dias,
    entra: cent(entraDia * dias),
    sale: cent(-saleDia * dias + conFecha),
    serie,
    minimo: { ...min, porque },
  }
}

export interface BarraSaldo { fecha: string; etiqueta: string; saldo: number; alto: number; negativa: boolean; minima: boolean }

/**
 * Una barra por semana (13 en 90 días, como la maqueta, la primera hoy): el saldo previsto de ese día. `alto` es la parte (0 a 1) de la
 * mayor en valor absoluto; la de la semana del mínimo, marcada.
 */
export function barrasSaldo(p: Prevision, hoy: string): BarraSaldo[] {
  const dias: DiaPrevisto[] = [{ fecha: hoy, saldo: p.bancos.saldo }, ...p.serie]   // el día k está en dias[k]
  const elegidos = dias.filter((_, i) => i % 7 === 0).slice(0, 13)
  const semMin = Math.min(elegidos.length - 1, Math.floor(Math.max(0, dias.findIndex((d) => d.fecha === p.minimo.fecha)) / 7))
  const max = Math.max(0, ...elegidos.map((d) => Math.abs(d.saldo)))
  return elegidos.map((d, i) => ({ fecha: d.fecha, etiqueta: dm(d.fecha), saldo: d.saldo, alto: max ? Math.abs(d.saldo) / max : 0, negativa: d.saldo < 0, minima: i === semMin }))
}

/** Las `n` salidas con fecha más grandes, de mayor a menor. */
export const loQueViene = (t: Tesoreria, n = 6): Salida[] => [...t.salidas].sort((a, b) => a.importe - b.importe || a.fecha.localeCompare(b.fecha)).slice(0, n)

/** «El punto más bajo es el 20 de enero: IVA del 4.º trimestre (4.210 €), retenciones y nómina en la misma semana.» */
export function fraseMinimo(p: Prevision): { dia: string; resto: string } {
  const dia = diaDeMes(p.minimo.fecha)
  const s = p.minimo.porque
  if (!s.length) return { dia, resto: p.minimo.saldo < 0 ? ': el ritmo de cada semana saca más de lo que entra.' : '.' }
  const nombres = s.slice(0, 3).map((x, i) => (i === 0 ? `${textoSalida(x)} (${cifra(-x.importe, 0)} €)` : textoSalida(x).charAt(0).toLowerCase() + textoSalida(x).slice(1)))
  const lista = nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
  return { dia, resto: `: ${lista}${s.length > 1 ? ' en la misma semana' : ''}.` }
}

/** «la nómina», «el IVA»…: para «el 20/01, por el IVA y la nómina». */
export function motivoCorto(s: Salida): string {
  switch (s.tipo) {
    case 'nominas': return 'la nómina'
    case 'seguridad_social': return 'los seguros sociales'
    case 'hacienda': return s.concepto.startsWith('Modelo 303') ? 'el IVA' : 'las retenciones'
    case 'prestamo': return 'el préstamo'
    case 'aplazamiento': return 'el aplazamiento'
    case 'alquiler': return 'el alquiler'
  }
}
