// src/modules/conta/gestoria/ind/bandejaGc.ts
//
// IND-C2 · Bandeja «Sumied frente a GoCardless»: el modelo de lo que devuelve conta_gc_bandeja (la base compara, céntimo a céntimo y sin
// tolerancia; aquí solo se ordena y se dice en palabras de la calle). Sin pintar y sin base: lo prueba tests/unit/modules/conta/ind/bandejaGc.test.ts.
// Regla 7: nada se esconde. Lo que una persona dio por bueno («correcto así») se queda en su grupo, plegado y con su motivo.

import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import { cobroEnElMes, type SuscripcionGc } from '../cuotas/cuotasDelMes'

export type Grupo = 'gc_sin_cuota' | 'cuota_sin_gc' | 'importe_distinto' | 'periodicidad_distinta' | 'cliente_distinto' | 'concepto_distinto'

export interface FilaBandeja {
  grupo: Grupo
  clave: string
  party_id: string | null
  cliente: string | null
  concepto_gc: string | null
  concepto_sumied: string | null
  sumied_cent: number | null
  gc_cent: number | null
  linea_id: string | null
  suscripcion: string | null
  datos: Record<string, unknown>
  correcto: boolean
  marca_motivo: string | null
  marca_quien: string | null
}

export interface TotalFicha { party_id: string | null; cliente: string | null; sumied_cent: number; gc_cent: number; cuotas: number; suscripciones: number; dif_cent: number }

export interface DatosBandeja {
  mes: string
  empresa: string
  filas: FilaBandeja[]
  totales: { fichas: number; sumied_cent: number; gc_cent: number; distintas: TotalFicha[] }
}

/** Qué es cada grupo, en palabras de la calle, y en qué orden se enseñan (lo que más duele, primero). */
export const GRUPOS: { grupo: Grupo; titulo: string; explica: string }[] = [
  { grupo: 'importe_distinto', titulo: 'Importe distinto', explica: 'Los dos cobran, pero no lo mismo en un cargo. Sin tolerancia: un céntimo de diferencia sale aquí.' },
  { grupo: 'gc_sin_cuota', titulo: 'GoCardless cobra y Sumied no tiene la cuota', explica: 'Una suscripción de GoCardless (activa o pausada) sin cuota viva en Sumied este mes: Sumied no la cobraría.' },
  { grupo: 'cuota_sin_gc', titulo: 'Sumied tiene la cuota y GoCardless no la cobra', explica: 'Una cuota viva en Sumied sin suscripción activa ni pausada en GoCardless: Sumied la cobraría y GoCardless no.' },
  { grupo: 'cliente_distinto', titulo: 'Otro cliente', explica: 'La cuota está en una ficha y quien paga en GoCardless es otra (sin «paga por» decidido).' },
  { grupo: 'periodicidad_distinta', titulo: 'Otra cadencia', explica: 'Una cobra al mes y la otra al año.' },
  { grupo: 'concepto_distinto', titulo: 'Otro concepto', explica: 'El nombre de la suscripción en GoCardless no dice ni el servicio ni el detalle de la cuota.' },
]

export const textoGrupo = (g: Grupo) => GRUPOS.find((x) => x.grupo === g)!

export interface GrupoModelo { grupo: Grupo; titulo: string; explica: string; pendientes: FilaBandeja[]; correctas: FilaBandeja[] }
export interface ModeloBandeja {
  mes: string
  grupos: GrupoModelo[]
  pendientes: number
  correctas: number
  totalSumiedCent: number
  totalGcCent: number
  /** Fichas cuyo total de Sumied no es el de GoCardless (sin tolerancia). */
  fichasDistintas: TotalFicha[]
  fichas: number
}

const porNombre = (a: FilaBandeja, b: FilaBandeja) => (a.cliente ?? '\uffff').localeCompare(b.cliente ?? '\uffff', 'es') || a.clave.localeCompare(b.clave)

export function modeloBandeja(d: DatosBandeja): ModeloBandeja {
  const grupos = GRUPOS.map((g) => {
    const filas = d.filas.filter((f) => f.grupo === g.grupo).sort(porNombre)
    return { ...g, pendientes: filas.filter((f) => !f.correcto), correctas: filas.filter((f) => f.correcto) }
  })
  return {
    mes: d.mes, grupos,
    pendientes: grupos.reduce((s, g) => s + g.pendientes.length, 0),
    correctas: grupos.reduce((s, g) => s + g.correctas.length, 0),
    totalSumiedCent: d.totales.sumied_cent, totalGcCent: d.totales.gc_cent,
    fichasDistintas: d.totales.distintas, fichas: d.totales.fichas,
  }
}

export interface ParteGc { texto: string; cent: number }

/**
 * De qué se compone el total de GoCardless de la bandeja (suscripciones activas o pausadas, un cargo cada una), para poder cuadrarlo con
 * «Lo previsto del mes». En un mes que aún no ha empezado se separa lo que cobra ese mes; en el actual o uno pasado no se puede saber
 * (GoCardless solo guarda el próximo cobro) y se separa por tipo. Las partes suman siempre el total.
 */
export function repartoGc(susc: readonly SuscripcionGc[], mes: string, mesDeHoy: string): ParteGc[] {
  const futuro = mes > mesDeHoy
  const partes = new Map<string, number>()
  const orden = futuro
    ? ['cobran ese mes', 'anuales que no tocan ese mes', 'pausadas', 'que no cobran ese mes (empiezan después o ya acaban)']
    : ['mensuales activas', 'anuales activas', 'otras activas', 'pausadas']
  for (const s of susc) {
    if (s.estado !== 'active' && s.estado !== 'paused') continue
    const mensual = s.intervalo === 'monthly' && (s.cada ?? 1) === 1
    const anual = s.intervalo === 'yearly' && (s.cada ?? 1) === 1
    const clave = s.estado === 'paused' ? 'pausadas'
      : futuro ? (cobroEnElMes(s, mes) ? orden[0]! : anual ? orden[1]! : orden[3]!)
      : mensual ? orden[0]! : anual ? orden[1]! : orden[2]!
    partes.set(clave, (partes.get(clave) ?? 0) + Math.round((s.importeBase ?? 0) * 100))
  }
  return orden.filter((t) => partes.has(t)).map((texto) => ({ texto, cent: partes.get(texto)! }))
}

/** «+1,20 €» / «−3,00 €» (la diferencia, con signo). */
export const conSigno = (cent: number) => (cent === 0 ? euros(0) : `${cent > 0 ? '+' : '−'}${euros(Math.abs(cent))}`)

/** Lo que se lee de una fila de «importe distinto», en una frase con las dos cifras. */
export function fraseImporte(f: FilaBandeja): string {
  if (f.datos.sin_precio) return `GoCardless cobra ${euros(f.gc_cent ?? 0)} y la cuota de Sumied no tiene precio.`
  const dif = (f.sumied_cent ?? 0) - (f.gc_cent ?? 0)
  const ret = Number(f.datos.ret_cent ?? 0)
  const desglose = f.datos.con_iva === false
    ? ` (base ${euros(Number(f.datos.base_cent ?? 0))} + IVA ${euros(Number(f.datos.iva_cent ?? 0))}${ret ? ` − retención ${euros(ret)}` : ''})`
    : ''
  return `Sumied cobraría ${euros(f.sumied_cent ?? 0)}${desglose} y GoCardless cobra ${euros(f.gc_cent ?? 0)}: ${conSigno(dif)}.${
    f.datos.gc_sin_retencion ? ' GoCardless cobra sin retención: mira si este servicio o este cliente no la lleva.' : ''}`
}

export interface Propuesta { hay: boolean; porque?: string; base_cent?: number; iva_cent?: number; ret_cent?: number; cargo_cent?: number; antes_cent?: number; con_iva?: boolean }

/** Lo que va a pasar si se pone el precio propuesto, antes de pulsar. */
export function fraseDePropuesta(p: Propuesta): string {
  if (!p.hay) return p.porque ?? 'No hay un precio que dé lo mismo que GoCardless.'
  if (p.con_iva) return `El precio de la cuota pasa de ${p.antes_cent == null ? 'sin precio' : euros(p.antes_cent)} a ${euros(p.base_cent ?? 0)} (IVA incluido, igual que GoCardless).`
  return `El precio de la cuota pasa de ${p.antes_cent == null ? 'sin precio' : euros(p.antes_cent)} a ${euros(p.base_cent ?? 0)} de base: con ${euros(p.iva_cent ?? 0)} de IVA${p.ret_cent ? ` y −${euros(p.ret_cent)} de retención` : ''} da ${euros(p.cargo_cent ?? 0)}, igual que GoCardless.`
}

/** El mes anterior (AAAA-MM) y su día 1: una baja «desde este mes» se pone hasta el mes de antes, porque la baja se cobra entera. */
export function mesAnteriorDia1(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 2, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
}
