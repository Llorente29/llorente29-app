// src/modules/conta/crm/clientes/ficha/modeloCobros.ts
//
// CRM27 · Ficha de gestoría F1. Lógica PURA de las cifras de dinero de la ficha: lo que paga al mes, su próximo cobro,
// desde cuándo es cliente, sus servicios y lo cobrado por mes. Sin red: la lectura está en api.ts (leerCobrosCliente).
import type { ModeloFicha } from '@/modules/conta/gestoria/g04/modelo'
import { hoyMadrid } from '@/modules/conta/crm/clientes/ficha/modeloRejilla'

export interface FilaSuscripcion {
  gc_id: string
  nombre: string | null
  estado: string | null
  al_mes: number | string | null
  inicio: string | null
  proximo_cobro_fecha: string | null
  proximo_cobro_importe: number | string | null
}
export interface FilaLineaCobro {
  servicio_id: string | null; suscripcion_gc_id: string | null; baja_el: string | null
  /** Hasta cuándo vale la cuota (AAAA-MM-DD); sin fecha, sigue. */
  hasta?: string | null
  /** Datos reales (19/12): para contar los trabajadores de una cuota por trabajador («6 trabajadores», en gris). */
  employee_id?: string | null; empleado_nombre?: string | null
}

export interface DatosCobros { suscripciones: FilaSuscripcion[]; lineas: FilaLineaCobro[]; servicios: Map<string, string> }

const num = (v: number | string | null | undefined): number => {
  if (v === null || v === undefined || v === '') return 0
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}
const redondear = (n: number) => Math.round(n * 100) / 100

/**
 * DIR1 · Las suscripciones que el cliente está pagando: la que cobra GoCardless y la que está en pausa con su cuota en vigor en
 * Sumied (la cobra Sumied, como en Anny). La misma regla que el Directorio (conta_crm_identidad_calcular): `hasta` es el día 1 del
 * último mes y ese mes cuenta entero, así que se compara con el día 1 de hoy.
 */
export function enMarcha(d: DatosCobros, hoy: string = hoyMadrid()): FilaSuscripcion[] {
  const mes = `${hoy.slice(0, 7)}-01`
  const vale = (f: string | null | undefined) => !f || f.slice(0, 10) >= mes
  const conCuota = new Set(d.lineas.filter((l) => vale(l.baja_el) && vale(l.hasta)).map((l) => l.suscripcion_gc_id))
  return d.suscripciones.filter((s) => s.estado === 'active' || (s.estado === 'paused' && conCuota.has(s.gc_id)))
}

export interface ProximoCobro { fecha: string; importe: number; siguiente: { fecha: string; importe: number } | null; cuantos: number }

export interface ResumenCobros {
  pagaAlMes: number | null
  /** Cuotas en marcha (las que suman `pagaAlMes`). */
  activas: number
  proximo: ProximoCobro | null
  /** Fecha (AAAA-MM-DD) de la suscripción más antigua. */
  clienteDesde: string | null
  /** Nombres de servicio distintos, sin los dados de baja. */
  servicios: string[]
  /** Cada cargo futuro, ordenado por fecha. */
  cargos: { gcId: string; nombre: string; fecha: string; importe: number }[]
}

export function resumenCobros(d: DatosCobros): ResumenCobros {
  const activas = enMarcha(d)
  const inicios = d.suscripciones.map((s) => s.inicio).filter((x): x is string => !!x).sort()
  const cargos = activas
    .filter((s) => s.estado === 'active' && !!s.proximo_cobro_fecha)
    .map((s) => ({ gcId: s.gc_id, nombre: s.nombre?.trim() || 'Suscripción', fecha: s.proximo_cobro_fecha as string, importe: num(s.proximo_cobro_importe) }))
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.nombre.localeCompare(b.nombre, 'es')))
  const dias = [...new Set(cargos.map((c) => c.fecha))]
  const sumaDe = (f: string) => redondear(cargos.filter((c) => c.fecha === f).reduce((t, c) => t + c.importe, 0))
  const nombres = new Set<string>()
  for (const l of d.lineas) {
    if (l.baja_el || !l.servicio_id) continue
    const n = d.servicios.get(l.servicio_id)
    if (n) nombres.add(n)
  }
  return {
    pagaAlMes: activas.length ? redondear(activas.reduce((t, s) => t + num(s.al_mes), 0)) : null,
    activas: activas.length,
    proximo: dias.length
      ? { fecha: dias[0], importe: sumaDe(dias[0]), cuantos: cargos.filter((c) => c.fecha === dias[0]).length, siguiente: dias[1] ? { fecha: dias[1], importe: sumaDe(dias[1]) } : null }
      : null,
    clienteDesde: inicios[0] ?? null,
    servicios: [...nombres].sort((a, b) => a.localeCompare(b, 'es')),
    cargos,
  }
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** «4 ene» desde AAAA-MM-DD. */
export function diaCorto(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${Number(d)} ${MESES_CORTOS[Number(m) - 1] ?? ''}`.trim()
}

/** «feb 2022 (4 años)» desde AAAA-MM-DD y hoy (AAAA-MM-DD). */
export function clienteDesdeTexto(iso: string | null, hoy: string): string | null {
  if (!iso) return null
  const [a, m] = iso.split('-').map(Number)
  const [ha, hm] = hoy.split('-').map(Number)
  const meses = (ha - a) * 12 + (hm - m)
  const antig = meses < 1 ? 'este mes' : meses < 12 ? `${meses} ${meses === 1 ? 'mes' : 'meses'}` : `${Math.floor(meses / 12)} ${meses < 24 ? 'año' : 'años'}`
  return `${MESES_CORTOS[m - 1]} ${a} (${antig})`
}

/** «1.234,56 €» o «75,20 €» → número. */
export function aEuros(texto: string): number {
  const limpio = texto.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')
  const n = Number(limpio)
  return Number.isFinite(n) ? n : 0
}

export interface MesCobrado { clave: string; etiqueta: string; cobrado: number; devuelto: number; recibos: number }

/** Lo cobrado por mes (hasta `meses` meses, el más antiguo primero), a partir de los cobros de la ficha de cobros. */
export function cobradoPorMes(cobros: ModeloFicha['cobros'], meses = 8): MesCobrado[] {
  const por = new Map<string, MesCobrado>()
  for (const c of cobros) {
    const m = /^(\d{1,2}) ([a-zñ]{3}) (\d{4})$/.exec(c.fecha.trim().toLowerCase())
    if (!m) continue
    const idx = MESES_CORTOS.indexOf(m[2])
    if (idx < 0) continue
    const clave = `${m[3]}-${String(idx + 1).padStart(2, '0')}`
    const x = por.get(clave) ?? { clave, etiqueta: `${MESES_LARGOS[idx]} ${m[3]}`, cobrado: 0, devuelto: 0, recibos: 0 }
    const imp = aEuros(c.importe)
    if (c.tono === 'bien') x.cobrado = redondear(x.cobrado + imp)
    else if (c.tono === 'mal') x.devuelto = redondear(x.devuelto + imp)
    x.recibos += 1
    por.set(clave, x)
  }
  return [...por.values()].sort((a, b) => (a.clave < b.clave ? -1 : 1)).slice(-meses)
}
