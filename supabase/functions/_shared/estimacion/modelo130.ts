// src/modules/conta/estimacion/modelo130.ts
//
// M130 (14/12) · EL CÁLCULO DEL MODELO 130, EN UN SOLO SITIO. Sale de los libros de ingresos y de gastos (libro.ts) con
// las instrucciones de la AEAT del modelo 130 y las decisiones de Julio (decision_130_131.md, 14/12):
//   01 · ingresos computables: los grupos de ingresos que van a la casilla 01, acumulados del 1 de enero al último día del
//        trimestre (por la fecha de la factura).
//   02 · gastos deducibles: los grupos de gastos que van a la casilla 02, acumulados —cada gasto con su fecha para el 130:
//        el día que llegó; si el 130 de ese trimestre ya estaba presentado, el primer día del siguiente
//        (fechaGasto130)—, más la amortización: BIE1, la de las fichas de bienes de inversión de las actividades que las
//        tienen (bienes.ts, acumulada al trimestre) y, de las que no, la del año tecleada en la ficha (una cuarta parte por
//        trimestre, acumulada) y,
//        en directa simplificada, las provisiones y gastos de difícil justificación sobre el rendimiento neto
//        (01 − gastos − amortización, si es positivo): DJ1, el porcentaje y el tope del ejercicio y trimestre
//        (dificilJustificacion.ts: 5 % y 2.000 € por regla general; 10 % y 3.000 € en el 4T de 2026 con la llave de 2026
//        del RDL 43/2026 encendida). En directa normal no existe.
//   03 = 01 − 02 · 04 = 20 % de 03 si es positiva (19 % desde 2027 con el RDL 43/2026: P27) · 05 = suma de las 07 positivas de los trimestres anteriores presentados
//        (en Sumied o traídos de ERP10), menos sus 16 · 06 = retenciones del libro de ingresos, acumuladas ·
//   07 = 04 − 05 − 06 · 08–11 (agrícolas): no tiene · 12 = 07 + 11, si es negativa, cero · 13 = minoración del art. 110.3 c)
//        del Reglamento por el rendimiento neto del año anterior (100/75/50/25 € hasta 9.000/10.000/11.000/12.000 €) ·
//   14 = 12 − 13 · 15 = negativos de la 19 de trimestres anteriores aún sin deducir, solo si 14 es positiva y como mucho 14 ·
//   16 = deducción por vivienda: Sumied no la calcula (0) · 17 = 14 − 15 − 16 · 18 = 0 (no hace complementarias) ·
//   19 = 17 − 18.
// Lo que se presentó se guarda tal cual (conta_modelo_fraccionado.casillas) y se compara con lo de hoy (diferencias).
//
// Importes en céntimos. Puro: sin red ni base.

import type { Regimen } from './regimen.ts'
import type { Trimestre } from './libro.ts'
import { dificilJustificacion130, type DificilJustificacion } from './dificilJustificacion.ts'

export type Casilla = '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19'
export const CASILLAS_130: readonly Casilla[] = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19']
/** Las de la sección II (agrícolas): no tiene. Se enseñan vacías y van a 0 en el fichero. */
export const CASILLAS_AGRICOLAS: readonly Casilla[] = ['08', '09', '10', '11']

export type Casillas = Record<Casilla, number>

/** Un 130 de un trimestre anterior del mismo año, presentado (en Sumied o en ERP10): sus casillas en céntimos. */
export interface Presentado { trimestre: Trimestre; casillas: Casillas; origen: 'sumied' | 'erp10'; presentadoEl: string; /** Cuándo se marcó presentado (ISO, con hora): lo que entró después no cambia lo presentado. */ presentadoEn: string }

export interface Entrada130 {
  regimen: Regimen
  trimestre: Trimestre
  /** Del libro de ingresos acumulado al trimestre: la base de los grupos que van a la casilla 01 y las retenciones. */
  ingresosComputables: number
  retenciones: number
  /** Del libro de gastos con la fecha para el 130, acumulado: la base de los grupos que van a la casilla 02. */
  gastosComputables: number
  /** La amortización del año tecleada en la ficha, de las actividades SIN fichas de bienes de inversión. */
  amortizacionAnual: number
  /**
   * BIE1 · La amortización de las fichas de bienes de inversión (las actividades que tienen fichas), ya acumulada al trimestre
   * (bienes.ts: amortizacionFichas). Sin fichas, 0 o sin poner: el 130 sigue como antes, con la tecleada.
   */
  amortizacionFichas?: number
  /** Los 130 presentados de los trimestres anteriores de este año. */
  anteriores: readonly Presentado[]
  /** El rendimiento neto del año anterior (null: sin poner). */
  rendimientoAnterior: number | null
  /** DJ1 · El año del 130: decide el porcentaje y el tope de la difícil justificación. */
  ejercicio: number
  /** DJ1 · ¿Llave de 2026 del RDL 43/2026 encendida? Sin poner: RDL_43_2026_EN_2026 (lo cambian las pruebas). */
  convalidado?: boolean
  /** P27 · El porcentaje de la casilla 04 (pagoFraccionado130.ts: 20, o 19 desde 2027 con el RDL 43/2026). Sin poner: 20. */
  porcentajePago?: number
}

export interface Desglose {
  gastos: number
  /** La amortización acumulada al trimestre: la de las fichas más la tecleada. */
  amortizacion: number
  /** BIE1 · De ella, la de las fichas de bienes de inversión y la tecleada en la ficha de la actividad. */
  amortizacionFichas: number
  amortizacionTecleada: number
  /** 01 − gastos − amortización: sobre lo que se calcula la difícil justificación. */
  diferencia: number
  dificil: number
  /** La difícil justificación se quedó en el tope del año. */
  dificilTopado: boolean
  /** DJ1 · El porcentaje, el tope y la norma de la difícil justificación que se aplicaron. */
  dificilRegla: DificilJustificacion
  /** Las 07 de los anteriores que cuentan en la 05 (y las que no, por negativas). */
  de05: { trimestre: Trimestre; c07: number; c16: number; cuenta: boolean; origen: 'sumied' | 'erp10' }[]
  /** Los trimestres anteriores que no están presentados: la 05 no los cuenta. */
  faltanAnteriores: Trimestre[]
  minoracion: { tramo: string; importe: number } | null
  negativosPendientes: number
  /** P27 · El porcentaje aplicado en la casilla 04. */
  porcentajePago: number
}


/** La amortización acumulada al trimestre: una cuarta parte del año por trimestre (la última se queda con el céntimo). */
export function amortizacionAcumulada(anual: number, t: Trimestre): number {
  return t === 4 ? anual : Math.round((anual * t) / 4)
}

/** La minoración de la casilla 13 por el rendimiento neto del año anterior (art. 110.3 c del Reglamento del IRPF). */
export function minoracion13(rendimientoAnterior: number | null): { tramo: string; importe: number } | null {
  if (rendimientoAnterior === null) return null
  if (rendimientoAnterior <= 900000) return { tramo: 'hasta 9.000 €', importe: 10000 }
  if (rendimientoAnterior <= 1000000) return { tramo: 'de 9.000,01 a 10.000 €', importe: 7500 }
  if (rendimientoAnterior <= 1100000) return { tramo: 'de 10.000,01 a 11.000 €', importe: 5000 }
  if (rendimientoAnterior <= 1200000) return { tramo: 'de 11.000,01 a 12.000 €', importe: 2500 }
  return { tramo: 'más de 12.000 €', importe: 0 }
}

/**
 * CIE2 (19/12) · De dónde sale el rendimiento neto del año anterior para la casilla 13, por este orden:
 *   1. el tecleado en la ficha de la empresa (el de la Renta del año anterior, casilla 0224, cuando ya está presentada);
 *   2. la casilla 03 del 130 del 4T del año anterior presentado (en Sumied o en ERP10): el rendimiento neto acumulado del año,
 *      que sale de los libros al cerrarlo, con la difícil justificación ya restada;
 *   3. cero si ninguna actividad estaba de alta el año anterior (todas empiezan este año o después): «sin rendimientos el
 *      ejercicio anterior, se consideran cero» (instrucciones del modelo 130 de la AEAT);
 *   4. si no, sin poner (el 130 avisa y no minora).
 */
export type OrigenRendimiento = 'tecleado' | 'cuarto' | 'sin_actividad'
export function rendimientoAnterior130(o: {
  anio: number
  tecleado: number | null
  /** El 130 del 4T del año anterior, si está presentado. */
  cuartoAnterior: Presentado | null
  /** El día de alta de cada actividad (null: sin fecha). */
  inicios: readonly (string | null)[]
}): { importe: number; origen: OrigenRendimiento; texto: string } | null {
  const ant = o.anio - 1
  if (o.tecleado !== null) return { importe: o.tecleado, origen: 'tecleado', texto: `tecleado en la ficha de la empresa` }
  if (o.cuartoAnterior) {
    return { importe: o.cuartoAnterior.casillas['03'], origen: 'cuarto', texto: `casilla 03 del 130 del 4T de ${ant}, presentado${o.cuartoAnterior.origen === 'erp10' ? ' en ERP10' : ''}` }
  }
  if (o.inicios.length > 0 && o.inicios.every((x) => !!x && x >= `${o.anio}-01-01`)) {
    return { importe: 0, origen: 'sin_actividad', texto: `sin actividad en ${ant}: todas las actividades empiezan en ${o.anio} o después` }
  }
  return null
}

export function calcular130(e: Entrada130): { casillas: Casillas; desglose: Desglose } {
  const t = e.trimestre
  const c01 = e.ingresosComputables
  const tecleada = amortizacionAcumulada(e.amortizacionAnual, t)
  const fichas = e.amortizacionFichas ?? 0
  const amort = tecleada + fichas
  const diferencia = c01 - e.gastosComputables - amort
  // Difícil justificación en directa simplificada, sobre el rendimiento neto previo positivo, con el porcentaje y el tope del
  // ejercicio y trimestre (DJ1).
  const dj = dificilJustificacion130(e.ejercicio, t, e.convalidado)
  const bruto = e.regimen === 'directa_simplificada' && diferencia > 0 ? Math.round((diferencia * dj.porcentaje) / 100) : 0
  const dificil = Math.min(bruto, dj.tope)
  const c02 = e.gastosComputables + amort + dificil
  const c03 = c01 - c02
  const pct = e.porcentajePago ?? 20
  const c04 = c03 > 0 ? Math.round((c03 * pct) / 100) : 0
  const anteriores = [...e.anteriores].filter((p) => p.trimestre < t).sort((a, b) => a.trimestre - b.trimestre)
  const de05 = anteriores.map((p) => ({ trimestre: p.trimestre, c07: p.casillas['07'], c16: p.casillas['16'], cuenta: p.casillas['07'] > 0, origen: p.origen }))
  const c05 = de05.reduce((s, x) => s + (x.cuenta ? x.c07 : 0), 0) - de05.reduce((s, x) => s + x.c16, 0)
  const faltanAnteriores = ([1, 2, 3] as Trimestre[]).filter((q) => q < t && !anteriores.some((p) => p.trimestre === q))
  const c06 = e.retenciones
  const c07 = c04 - c05 - c06
  const c08 = 0, c09 = 0, c10 = 0, c11 = 0
  const c12 = Math.max(0, c07 + c11)
  const min = minoracion13(e.rendimientoAnterior)
  const c13 = min?.importe ?? 0
  const c14 = c12 - c13
  // 15: lo negativo de las 19 anteriores aún sin deducir en sus 15.
  const negativos = anteriores.reduce((s, p) => s + (p.casillas['19'] < 0 ? -p.casillas['19'] : 0), 0) - anteriores.reduce((s, p) => s + p.casillas['15'], 0)
  const negativosPendientes = Math.max(0, negativos)
  const c15 = c14 > 0 ? Math.min(c14, negativosPendientes) : 0
  const c16 = 0
  const c17 = c14 - c15 - c16
  const c18 = 0
  const c19 = c17 - c18
  return {
    casillas: { '01': c01, '02': c02, '03': c03, '04': c04, '05': c05, '06': c06, '07': c07, '08': c08, '09': c09, '10': c10, '11': c11, '12': c12, '13': c13, '14': c14, '15': c15, '16': c16, '17': c17, '18': c18, '19': c19 },
    desglose: { gastos: e.gastosComputables, amortizacion: amort, amortizacionFichas: fichas, amortizacionTecleada: tecleada, diferencia, dificil, dificilTopado: bruto > dj.tope, dificilRegla: dj, de05, faltanAnteriores, minoracion: min, negativosPendientes, porcentajePago: pct },
  }
}

/** Las casillas que han cambiado entre lo presentado y lo de hoy. */
export function diferencias(presentado: Casillas, hoy: Casillas): Casilla[] {
  return CASILLAS_130.filter((k) => presentado[k] !== hoy[k])
}

// ── La fecha de un gasto para el 130 (Julio, 14/12 07:49) ──────────────────────────────────────────────────────────────

const inicioTrimestre = (anio: number, t: number) => `${anio}-${String((t - 1) * 3 + 1).padStart(2, '0')}-01`

/**
 * La fecha con la que cuenta un gasto en el 130: la del día en que llegó la factura (el otro gasto, su fecha). Si el 130
 * de ese trimestre ya estaba presentado cuando el gasto entró en Sumied, el primer día del trimestre siguiente (y así,
 * mientras el siguiente también lo esté). `presentados`: trimestre → cuándo se marcó presentado (ISO con hora).
 * Lo de un año cuyo 4T ya estaba presentado pasa al 1 de enero del siguiente.
 */
export function fechaGasto130(llegada: string, entroEn: string | null, presentados: ReadonlyMap<string, string>): { fecha: string; movido: boolean } {
  let anio = Number(llegada.slice(0, 4))
  let t = Math.floor((Number(llegada.slice(5, 7)) - 1) / 3) + 1
  let fecha = llegada
  let movido = false
  for (let i = 0; i < 8; i++) {
    const p = presentados.get(`${anio}-${t}`)
    if (!p || (entroEn !== null && entroEn <= p)) break
    t++
    if (t > 4) { t = 1; anio++ }
    fecha = inicioTrimestre(anio, t)
    movido = true
  }
  return { fecha, movido }
}

/** M130b · Lo que hace falta de una recibida para su fecha en el 130. */
export interface RecibidaPara130 {
  /** La fecha de su factura (o la de su creación, si no se leyó). */
  fecha: string
  /** El día en que llegó a Sumied (su creación, AAAA-MM-DD); null si no se sabe. */
  llegada: string | null
  /** Traída de ERP10: ERP10 no da el día en que llegó. */
  erp10: boolean
  /** El momento de su PRIMER guardado en los libros (conta_estimacion_llegada), ISO con hora; null si no está guardada. */
  guardadaPrimeroEn: string | null
}

/**
 * M130b · La fecha con la que cuenta una recibida en el 130 (Julio, 14/12 12:56, dudas 2 y 3 del #1170):
 *   · traída de ERP10: la fecha de su factura, sin moverla (no tiene día de llegada);
 *   · las demás: el día en que llegó; si cuando se guardó POR PRIMERA VEZ en los libros el 130 de ese trimestre ya estaba
 *     presentado, el primer día del trimestre siguiente (fechaGasto130). Volver a guardarla después no la mueve: cuenta
 *     el primer guardado, que no cambia, no el último.
 */
export function fechaRecibida130(r: RecibidaPara130, presentados: ReadonlyMap<string, string>): { fecha: string; llegada: string; movido: boolean } {
  if (r.erp10) return { fecha: r.fecha, llegada: r.fecha, movido: false }
  const llegada = r.llegada ?? r.fecha
  return { ...fechaGasto130(llegada, r.guardadaPrimeroEn ?? `${llegada}T23:59:59Z`, presentados), llegada }
}

// ── Euros ↔ céntimos para la base ──────────────────────────────────────────────────────────────────────────────────────

/** Las casillas en euros (lo que guarda la base: {"01": 29223.12, …}). */
export const casillasAEuros = (c: Casillas): Record<string, number> => Object.fromEntries(CASILLAS_130.map((k) => [k, c[k] / 100]))
export function casillasDeEuros(x: unknown): Casillas | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  const fuera = {} as Casillas
  for (const k of CASILLAS_130) {
    const v = Number(o[k])
    if (o[k] === undefined || o[k] === null || !Number.isFinite(v)) return null
    fuera[k] = Math.round(v * 100)
  }
  return fuera
}

// ── El tipo de declaración (diseño de registro de la AEAT, nota 1) ────────────────────────────────────────────────────

export type FormaPago = 'domiciliacion' | 'ingreso' | 'cuenta_corriente'
/** I ingreso, U domiciliación, G a anotar en la cuenta corriente tributaria, N negativa (o cero), B resultado a deducir (19 negativa antes del 4T). */
export function tipoDeclaracion(c19: number, t: Trimestre, forma: FormaPago): 'I' | 'U' | 'G' | 'N' | 'B' {
  if (c19 < 0) return t < 4 ? 'B' : 'N'
  if (c19 === 0) return 'N'
  return forma === 'domiciliacion' ? 'U' : forma === 'cuenta_corriente' ? 'G' : 'I'
}
export const TEXTO_TIPO: Record<'I' | 'U' | 'G' | 'N' | 'B', string> = { I: 'Ingreso', U: 'Domiciliación', G: 'Cuenta corriente tributaria', N: 'Negativa', B: 'A deducir' }

// ── El fichero oficial (DR130e15v12 de la AEAT: «Orden HAP/258/2015, ejercicios 2019 y siguientes») ────────────────────

export interface DatosFichero {
  ejercicio: number
  trimestre: Trimestre
  nif: string
  /** «APELLIDOS, NOMBRE» como lo lleva ERP10; sin coma, todo va a apellidos. */
  nombre: string
  casillas: Casillas
  tipo: 'I' | 'U' | 'G' | 'N' | 'B'
  iban: string | null
  /** Versión del programa (4) y NIF de la entidad desarrolladora (9): los pone quien desarrolla el programa. */
  version?: string
  nifDesarrollo?: string
}

/** Solo letras, números y blancos, en mayúsculas y sin acentos (la Ñ y la Ç se quedan): «An» del diseño de registro. */
export function alfanumerico(s: string): string {
  // Letra a letra: la Ñ y la Ç se quedan; las demás pierden el acento; lo que no es letra, número o blanco, blanco.
  const fuera = [...s.toUpperCase()].map((c) => (c === 'Ñ' || c === 'Ç' ? c : c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))).join('')
  return fuera.replace(/[^A-Z0-9ÑÇ ]/g, ' ').replace(/\s+/g, ' ').trim()
}
const an = (s: string, n: number) => alfanumerico(s).slice(0, n).padEnd(n, ' ')
const blancos = (n: number) => ' '.repeat(n)
/** Numérico con signo («N»): 15 enteros y 2 decimales, sin coma, ceros a la izquierda; el negativo, con «N» en la primera posición. */
export function numeroAeat(cent: number, n = 17): string {
  const a = String(Math.abs(Math.round(cent)))
  return cent < 0 ? `N${a.padStart(n - 1, '0')}` : a.padStart(n, '0')
}

/** El registro de la página 01 (600 posiciones) y el fichero entero, con su sobre <T1300…>. Texto en ISO-8859-1. */
export function registro130(d: DatosFichero): string {
  const coma = d.nombre.indexOf(',')
  const apellidos = coma >= 0 ? d.nombre.slice(0, coma) : d.nombre
  const nombre = coma >= 0 ? d.nombre.slice(coma + 1) : ''
  const r = [
    '<T', '130', '01', '000>', ' ', d.tipo,
    an(d.nif, 9), an(apellidos, 60), an(nombre, 20), String(d.ejercicio).padStart(4, '0'), `${d.trimestre}T`,
    ...CASILLAS_130.map((k) => numeroAeat(d.casillas[k])),
    ' ', blancos(13), an(d.tipo === 'U' ? d.iban ?? '' : '', 34), blancos(96), blancos(13), '</T13001000>',
  ].join('')
  return r
}

export function fichero130(d: DatosFichero): string {
  const periodo = `${d.trimestre}T`
  const aux = `<AUX>${blancos(70)}${an(d.version ?? '', 4).padEnd(4, ' ')}${blancos(4)}${an(d.nifDesarrollo ?? '', 9)}${blancos(213)}</AUX>`
  return `<T1300${d.ejercicio}${periodo}0000>${aux}${registro130(d)}</T1300${d.ejercicio}${periodo}0000>`
}

/** El texto en ISO-8859-1 (un byte por letra, como pide la AEAT): la Ñ ocupa una posición. */
export function bytesLatin1(s: string): Uint8Array {
  const b = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[i] = c < 256 ? c : 0x3f }
  return b
}
