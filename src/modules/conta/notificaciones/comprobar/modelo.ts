// src/modules/conta/notificaciones/comprobar/modelo.ts
//
// CMP1 · Las cuentas de comprobar una carta: lo liquidado contra lo presentado, qué se retiene de un proveedor o de un sueldo embargado, y si
// llega el saldo para una cuota aplazada. No lee nada ni cambia nada: es una propuesta para que decida una persona. Todo en céntimos.
import { diaMadrid } from '@/modules/conta/certificados/modelo'

export type Clase = 'liquidacion' | 'creditos' | 'sueldo'
export type Pagas = 'aparte' | 'con_extra' | 'prorrateadas'

export interface ImporteCarta { concepto?: string | null; importe?: number | null; periodo?: string | null; casilla?: string | null; declarado?: number | null; comprobado?: number | null }
/** Lo leído en la carta (conta_cyn_lectura) o lo que una persona ha puesto en su lugar. */
export interface DatosCarta {
  clase?: Clase; modelo?: string | null; ejercicio?: string | number | null; periodos?: string[] | null; importes?: ImporteCarta[] | null
  embargo?: { deudor?: string | null; deudor_nif?: string | null; que?: string | null; importe?: number | null; diligencia?: string | null } | null
  liquido?: number | null; pagas?: Pagas
}
export interface Declaracion {
  periodo: string; secuencia: number; clase: string; presentada: boolean; presentada_el: string | null; resultado: string | null
  importe: number | null; csv: string | null; casillas: Record<string, number>
}
export interface Factura { id: string; numero: string | null; fecha: string | null; vence: string | null; total: number | null; pendiente: number; aprobada: boolean; en_pago: number }
export interface Trabajador { nombre: string; baja: string | null; nomina: { anio: number; mes: number; origen: 'sumied' | 'cegid'; liquido: number; provisional: boolean } | null }
export interface Comprobacion {
  hoy: string; lectura: { estado: string; datos: DatosCarta | null } | null; corregido: DatosCarta | null; corregido_at: string | null; corregido_por: string | null
  empresa: { id: string; nombre: string } | null; declaraciones: Declaracion[]; proveedores: { id: string; nombre: string }[]; facturas: Factura[]
  trabajador: Trabajador | null; smi: { valor: number; norma: string; enlace: string | null; anio: number } | null
}

const cent = (n: number) => Math.round(n * 100)
const numero = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))

/** Lo que vale: lo corregido por una persona; si no, lo leído. */
export const datosDe = (c: Comprobacion): DatosCarta => c.corregido ?? c.lectura?.datos ?? {}

/** Qué se comprueba en esta carta. Nulo: nada de lo que Sumied sabe comprobar, salvo que una persona diga que sí. */
export function claseDe(tipo: string, d: DatosCarta): Clase | null {
  if (d.clase) return d.clase
  if (d.embargo?.que === 'sueldo') return 'sueldo'
  if (d.embargo?.que === 'creditos') return 'creditos'
  if (['liquidacion', 'propuesta_liquidacion', 'inicio_comprobacion', 'requerimiento'].includes(tipo) && (d.importes?.length || tipo.includes('liquidacion'))) return 'liquidacion'
  return null
}

// ── La liquidación contra lo presentado ──

export type Veredicto = 'cuadra' | 'cambia' | 'no_es_lo_presentado' | 'sin_declaracion' | 'sin_casilla'
export interface FilaLiquidacion { concepto: string; periodo: string | null; casilla: string | null; presentado: number | null; declarado: number | null; comprobado: number | null; importe: number | null; diferencia: number | null; veredicto: Veredicto }

/** «7», «07» y «casilla 07» son la misma. */
export function casillaNormal(c: string | null | undefined): string | null {
  const m = /(\d{1,3})\s*([A-Z])?\b/i.exec(c ?? '')
  return m ? m[1].replace(/^0+(?=\d)/, '').padStart(2, '0') + (m[2]?.toUpperCase() ?? '') : null
}

/** La última presentada de cada periodo: una complementaria o una rectificativa sustituye a la anterior. */
export function presentadas(ds: readonly Declaracion[]): Map<string, Declaracion> {
  const m = new Map<string, Declaracion>()
  for (const d of ds) if (d.presentada && (m.get(d.periodo)?.secuencia ?? 0) < d.secuencia) m.set(d.periodo, d)
  return m
}

export function compararLiquidacion(d: DatosCarta, ds: readonly Declaracion[]): FilaLiquidacion[] {
  const suyas = presentadas(ds), unico = d.periodos?.length === 1 ? d.periodos[0] : null
  return (d.importes ?? []).map((i) => {
    const periodo = i.periodo || unico, casilla = casillaNormal(i.casilla), decl = periodo ? suyas.get(periodo) : undefined
    const declarado = numero(i.declarado), comprobado = numero(i.comprobado)
    const presentado = decl && casilla ? numero(Object.entries(decl.casillas).find(([k]) => casillaNormal(k) === casilla)?.[1]) : null
    // Lo que cambia Hacienda se mide desde lo presentado de verdad; si no se conoce, desde lo que la carta dice que se declaró.
    const base = presentado ?? declarado
    const diferencia = comprobado !== null && base !== null ? (cent(comprobado) - cent(base)) / 100 : null
    const veredicto: Veredicto = !decl ? 'sin_declaracion' : presentado === null ? 'sin_casilla'
      : declarado !== null && cent(declarado) !== cent(presentado) ? 'no_es_lo_presentado'
        : comprobado === null ? (declarado === null ? 'sin_casilla' : 'cuadra') : diferencia === 0 ? 'cuadra' : 'cambia'
    return { concepto: i.concepto?.trim() || (casilla ? `Casilla ${casilla}` : 'Sin concepto'), periodo: periodo ?? null, casilla, presentado, declarado, comprobado, importe: numero(i.importe), diferencia, veredicto }
  })
}

export const VEREDICTO: Record<Veredicto, { nombre: string; tono: 'seguro' | 'duda' | 'falta' | 'neutro' }> = {
  cuadra: { nombre: 'Igual que lo presentado', tono: 'seguro' },
  cambia: { nombre: 'Hacienda lo cambia', tono: 'duda' },
  no_es_lo_presentado: { nombre: 'La carta no dice lo que se presentó', tono: 'falta' },
  sin_declaracion: { nombre: 'Sin declaración en Sumied', tono: 'neutro' },
  sin_casilla: { nombre: 'No se puede comparar', tono: 'neutro' },
}

/** Una frase con lo que sale, para leerla antes que la tabla. */
export function resumenLiquidacion(filas: readonly FilaLiquidacion[]): string {
  if (!filas.length) return 'La carta no trae importes que comparar. Puedes ponerlos a mano.'
  const n = (v: Veredicto) => filas.filter((f) => f.veredicto === v).length, casillas = (k: number) => (k === 1 ? '1 importe' : `${k} importes`)
  const mal = n('no_es_lo_presentado'), cambia = n('cambia'), sin = n('sin_declaracion') + n('sin_casilla'), igual = n('cuadra')
  return [mal && `${casillas(mal)} que la carta da por declarado y no es lo que se presentó.`, cambia && `Hacienda cambia ${casillas(cambia)}.`,
    igual && `${casillas(igual)} igual que lo presentado.`, sin && `${casillas(sin)} sin poder comparar.`].filter(Boolean).join(' ')
}

// ── El embargo de lo que se debe a un proveedor (art. 81 del Reglamento General de Recaudación) ──

export interface ReparteProveedor {
  debe: number; retener: number; ya: number; despues: number; enPago: number; sinAprobar: number; abonos: number
  filas: (Factura & { retener: number; vencida: boolean })[]
}
/** Lo que se debe hoy, con los abonos descontados, y de qué facturas sale lo que hay que retener: primero lo que vence antes. Sin importe en la carta, todo. */
export function repartirProveedor(facturas: readonly Factura[], embargo: number | null, hoy: string): ReparteProveedor {
  const abonos = facturas.reduce((s, f) => s + (f.pendiente < 0 ? -cent(f.pendiente) : 0), 0)
  const orden = facturas.filter((f) => f.pendiente > 0).sort((a, b) => (a.vence ?? '9999').localeCompare(b.vence ?? '9999') || (a.fecha ?? '').localeCompare(b.fecha ?? ''))
  const debe = Math.max(orden.reduce((s, f) => s + cent(f.pendiente), 0) - abonos, 0)
  let queda = embargo === null ? debe : Math.min(cent(embargo), debe), ya = 0
  const retener = queda
  const filas = orden.map((f) => {
    const r = Math.min(queda, cent(f.pendiente)), vencida = !!f.vence && f.vence <= hoy
    queda -= r
    if (vencida) ya += r
    return { ...f, retener: r / 100, vencida }
  })
  return { debe: debe / 100, retener: retener / 100, ya: ya / 100, despues: (retener - ya) / 100, abonos: abonos / 100, filas,
    enPago: orden.reduce((s, f) => s + cent(f.en_pago), 0) / 100, sinAprobar: orden.filter((f) => !f.aprobada).length }
}

// ── El embargo de un sueldo (art. 607 de la Ley de Enjuiciamiento Civil) ──

export interface Tramo { desde: number; hasta: number | null; pct: number; base: number; retener: number }
const PORCENTAJES = [30, 50, 60, 75, 90]
/**
 * Cuánto se puede retener de un líquido mensual. Lo protegido es un salario mínimo; el mes que se cobra una paga extra, dos; con las pagas
 * prorrateadas, el del año entre doce (Tribunal Supremo 1340/2022 y TEAC 00/01975/2022). Al exceso, la escala: cuatro tramos de un salario
 * mínimo mensual y el resto. No aplica la rebaja por cargas familiares: esa la decide quien embarga.
 */
export function retenerSueldo(liquido: number, smi: number, pagas: Pagas, deuda: number | null = null): { protegido: number; total: number; tope: boolean; tramos: Tramo[] } {
  const s = cent(smi), protegido = pagas === 'con_extra' ? s * 2 : pagas === 'prorrateadas' ? Math.round((s * 14) / 12) : s
  let resto = Math.max(cent(liquido) - protegido, 0), desde = protegido, suma = 0
  const tramos: Tramo[] = []
  PORCENTAJES.forEach((pct, i) => {
    if (resto <= 0) return
    const ultimo = i === PORCENTAJES.length - 1, base = ultimo ? resto : Math.min(resto, s), retener = Math.round((base * pct) / 100)
    tramos.push({ desde: desde / 100, hasta: ultimo ? null : (desde + s) / 100, pct, base: base / 100, retener: retener / 100 })
    resto -= base; desde += s; suma += retener
  })
  const tope = deuda !== null && cent(deuda) < suma
  return { protegido: protegido / 100, total: (tope ? cent(deuda!) : suma) / 100, tope, tramos }
}

// ── Los aplazamientos ──

export interface Cuota {
  contrato: string; nombre: string; empresa: string; cliente: string; nif: string | null; party_id: string | null; fecha: string; importe: number
  saldo: number | null; saldo_el: string | null; antes: number; cargo: string | null; mirado: boolean
}
export interface Aplazamientos { hoy: string; empresas: number; cuotas: Cuota[]; sin_cuadro: { contrato: string; nombre: string; cliente: string }[] }
export type EstadoCuota = 'sin_cargo' | 'sin_saldo' | 'justo' | 'sin_banco' | 'antiguo' | 'llega' | 'pagada' | 'sin_mirar'

export const CUOTA: Record<EstadoCuota, { nombre: string; tono: 'seguro' | 'duda' | 'falta' | 'neutro' }> = {
  sin_cargo: { nombre: 'No se ve pagada', tono: 'falta' },
  sin_saldo: { nombre: 'No llega el saldo', tono: 'falta' },
  justo: { nombre: 'Llega muy justo', tono: 'duda' },
  antiguo: { nombre: 'Saldo antiguo', tono: 'duda' },
  sin_banco: { nombre: 'Sin saldo del banco', tono: 'neutro' },
  sin_mirar: { nombre: 'Falta el extracto', tono: 'neutro' },
  llega: { nombre: 'Llega', tono: 'seguro' },
  pagada: { nombre: 'Pagada', tono: 'seguro' },
}
const dias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
/** Con más de una semana, un saldo ya no dice si llega; si no llegaba ni entonces, se dice igual. «Justo»: queda menos de otra cuota. */
export function estadoCuota(c: Cuota, hoy: string): EstadoCuota {
  if (c.cargo) return 'pagada'
  if (c.fecha < hoy) return c.mirado ? 'sin_cargo' : 'sin_mirar'
  if (c.saldo === null || !c.saldo_el) return 'sin_banco'
  const queda = cent(c.saldo) - cent(c.antes) - cent(c.importe)
  if (queda < 0) return 'sin_saldo'
  if (dias(c.saldo_el, hoy) > 7) return 'antiguo'
  return queda < cent(c.importe) ? 'justo' : 'llega'
}
/** Las que piden que alguien haga algo: es el número del botón. */
export const urgentes = (a: Aplazamientos): number => a.cuotas.filter((c) => ['sin_cargo', 'sin_saldo'].includes(estadoCuota(c, a.hoy))).length

/** Lo que falta para esa cuota, contando las de antes. Cero si llega. */
export const falta = (c: Cuota): number => (c.saldo === null ? 0 : Math.max(cent(c.importe) + cent(c.antes) - cent(c.saldo), 0) / 100)

export const euros = (n: number | null | undefined): string => (n === null || n === undefined ? '—' : `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`)

/** La tarea que se deja apuntada: vence hoy a las 18:00, o el día que se diga, en hora de Madrid. */
export function alasSeis(dia: string): string {
  for (const h of ['+01:00', '+02:00']) {
    const d = new Date(`${dia}T18:00:00${h}`)
    if (diaMadrid(d) === dia && d.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }) === '18:00') return d.toISOString()
  }
  return new Date(`${dia}T18:00:00+01:00`).toISOString()
}

/** «1T, 2T» → ['1T', '2T']. Admite trimestres, meses, el año (0A) y los pagos a cuenta (1P). */
export const periodosDe = (t: string): string[] | null => {
  const p = t.toUpperCase().split(/[\s,;]+/).filter(Boolean)
  return p.every((x) => /^([1-4]T|0[1-9]|1[0-2]|0A|[1-3]P)$/.test(x)) ? p : null
}
