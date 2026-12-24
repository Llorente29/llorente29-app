// supabase/functions/_shared/estimacion/modulos.ts
//
// M131 (19/12) · EL RENDIMIENTO NETO EN MÓDULOS (estimación objetiva del IRPF) Y EL MODELO 131. Puro: sin base ni red, en
// céntimos enteros, para el navegador y las funciones (el cuadre con ERP10). Las tablas, en modulosTablas.ts.
//
// Ley: Orden HAC/1425/2025, Anexo II, «Instrucciones para la aplicación de los signos, índices o módulos en el IRPF»:
//   Fase 1 · rendimiento neto previo = Σ unidades × rendimiento anual por unidad (unidades con dos decimales).
//   Fase 2 · menos el incentivo al empleo (2.2 a: 0,40 × aumento de asalariados frente al año anterior + coeficientes por tramos
//            de las demás unidades, × el importe del módulo «personal asalariado») y la amortización (2.2 b) = minorado.
//   Fase 3 · índices correctores, en su orden y solo si el minorado es positivo (2.3): especiales (a.2 autotaxis, por la población; a.4 transporte de mercancías:
//            0,80 un único vehículo; 0,90 tractocamiones sin semirremolques; 0,75 un único tractocamión sin semirremolques);
//            generales: b.1 pequeña dimensión (nunca con a.2 ni a.4; quita b.3), b.2 temporada, b.3 exceso (1,30 sobre lo que pase de
//            la cuantía), b.4 inicio de nuevas actividades desde el 1/1/2025 (0,80 / 0,90; 0,60 / 0,70 con discapacidad; no con
//            b.2) = rendimiento neto de módulos.
//   Fase 4 · menos la reducción general (disposición adicional primera: 5 % en 2026; RDL 43/2026: 10 %) y los gastos
//            extraordinarios (Anexo III.2), más otras percepciones (Anexo III.3) = rendimiento neto de la actividad.
//   Pago fraccionado (instrucciones 3 a 6): datos-base a 1 de enero (o al inicio), amortización al coeficiente lineal máximo de
//   los bienes de esa fecha; cada trimestre, el 4 % (más de una persona asalariada), 3 % (hasta una) o 2 % (sin asalariados) de
//   ese rendimiento ANUAL; inicio o cese a mitad de trimestre, por días; temporada, días del trimestre × rendimiento diario.
//   La reducción general entra en el pago (DA 1.ª.3); el 10 % del RDL solo en el 4T de 2026 (boletín de la AEAT del RDL).
// Modelo 131: instrucciones de la AEAT, casillas 01 a 15.

import type { Bien } from './bienes.ts'
import { RDL_43_2026_EN_2026 } from './pagoFraccionado130.ts'
import { AMORTIZACION_ORDEN, COEF_INCREMENTO_EMPLEO, LIBRE_AMORTIZACION_ANUAL, LIBRE_AMORTIZACION_BIEN, REDUCCION_GENERAL_ORDEN, TRAMOS_EMPLEO, porqueSinTabla, tablaDe, type ClaveModulo, type TablaEpigrafe } from './modulosTablas.ts'

export type Trimestre131 = 1 | 2 | 3 | 4
/** a.4: transporte de mercancías por carretera y mudanzas. */
export type IndiceTransporte = 'un_vehiculo' | 'tractocamiones_sin_semirremolques' | 'un_tractocamion_sin_semirremolques' | null
/** b.1: población del municipio, o «con asalariados» (hasta 2: 0,90 en cualquier municipio). */
export type PequenaDimension = 'hasta_2000' | 'de_2001_a_5000' | 'mas_de_5000' | 'con_asalariados' | null

/** Tramo de población del municipio donde se ejerce (el mayor, si son varios): lo piden a.2 (autotaxis) y b.1 (pequeña dimensión). */
export const POBLACIONES = ['hasta_2000', 'de_2001_a_5000', 'de_5001_a_10000', 'de_10001_a_50000', 'de_50001_a_100000', 'mas_de_100000'] as const
export type Poblacion = (typeof POBLACIONES)[number]
/** a.2: transporte por autotaxis, en centésimas. */
export const INDICE_AUTOTAXIS: Readonly<Record<Poblacion, number>> = {
  hasta_2000: 75, de_2001_a_5000: 80, de_5001_a_10000: 80, de_10001_a_50000: 85, de_50001_a_100000: 90, mas_de_100000: 100,
}

export interface DatosModulos {
  ejercicio: number
  epigrafe: string
  /** Unidades de cada módulo, con dos decimales (personas en proporción a 1.800 h; toneladas de carga). */
  unidades: Partial<Record<ClaveModulo, number>>
  /** Unidades de «personal asalariado» del año anterior (incentivo al empleo); null = no se sabe, sin coeficiente de aumento. */
  asalariadosAnterior: number | null
  /** Lo mismo del «resto del personal asalariado», en los epígrafes que lo separan del de fabricación (644): cada módulo se computa aparte. */
  asalariadosRestoAnterior?: number | null
  /** Amortización del año (fase 2 b), en céntimos. */
  amortizacion: number
  transporte: IndiceTransporte
  /** Solo para los autotaxis (a.2). */
  poblacion?: Poblacion | null
  /** Solo para los quioscos de prensa (a.1). */
  quiosco?: 'madrid_barcelona' | 'mas_de_100000' | 'resto' | null
  pequena: PequenaDimension
  /** Días de la temporada (≤ 180) si es actividad de temporada. */
  temporadaDias: number | null
  /** Inicio de la actividad, si cumple los requisitos de b.4 (nueva, no de temporada, local exclusivo). */
  inicio: { fecha: string; discapacidad: boolean } | null
  /** Fase 4: gastos extraordinarios comunicados (Anexo III.2) y otras percepciones (Anexo III.3), en céntimos; 0 en el pago. */
  gastosExtraordinarios: number
  otrasPercepciones: number
  /** Actividad de Ceuta con derecho a la deducción del art. 68.4: en la Renta de 2026 la reducción es del 15 % (DA 64.ª, 10 %, más 5 puntos de la DA 67.ª). */
  ceuta?: boolean
}

export interface PasoIndice { indice: string; factor: string; antes: number; despues: number }
export interface Rendimiento {
  ok: true
  previo: number
  lineas: { clave: ClaveModulo; texto: string; unidades: number; importe: number; cuantia: number }[]
  /** coeficiente en diezmilésimas (2500 = 0,25). */
  empleo: { coeficiente: number; importe: number }
  amortizacion: number
  minorado: number
  indices: PasoIndice[]
  modulos: number
  reduccion: { pct: number; importe: number; norma: string }
  gastosExtraordinarios: number
  otrasPercepciones: number
  neto: number
  fuente: string
}
export type ResultadoRendimiento = Rendimiento | { ok: false; falta: string }

const cent = (unidades: number): number => Math.round(unidades * 100)
const por = (importe: number, factorCentesimas: number): number => Math.round((importe * factorCentesimas) / 100)

/**
 * Coeficiente del incentivo al empleo, en DIEZMILÉSIMAS y sin redondear (instrucción 2.2 a): con 1,50 personas es 0,1750, no
 * 0,18 (la Orden redondea las unidades a dos decimales, no el coeficiente).
 */
export function coeficienteEmpleo(asalariados: number, anterior: number | null): number {
  const u = cent(asalariados)
  if (u <= 0) return 0
  const aumento = anterior === null ? 0 : Math.max(0, u - cent(anterior))
  let coef = aumento * COEF_INCREMENTO_EMPLEO
  // A la diferencia que ya lleva el 0,40 no se le aplica la tabla por tramos: el resto va tramo a tramo.
  let resto = u - aumento
  let desde = 0
  for (const t of TRAMOS_EMPLEO) {
    if (resto <= 0) break
    const ancho = Math.min(resto, t.hasta - desde)
    coef += ancho * t.coef
    resto -= ancho
    desde = t.hasta
  }
  return coef
}

/** Primero o segundo año de una actividad nueva desde 2025 (b.4); null si no aplica. */
export function anioDeInicio(ejercicio: number, fecha: string): 1 | 2 | null {
  if (fecha < '2025-01-01') return null
  const d = ejercicio - Number(fecha.slice(0, 4))
  return d === 0 ? 1 : d === 1 ? 2 : null
}

/** La reducción general del año: la de la Orden, o el 10 % de 2026 con la llave de 2026 del RDL 43/2026 (Renta y 131 del 4T). */
export function reduccionGeneral(ejercicio: number, uso: { pago: Trimestre131 | null }, convalidado = RDL_43_2026_EN_2026): { pct: number; norma: string } | null {
  const orden = REDUCCION_GENERAL_ORDEN[ejercicio]
  if (orden === undefined) return null
  if (ejercicio === 2026 && convalidado && (uso.pago === null || uso.pago === 4)) return { pct: 10, norma: 'RDL 43/2026 (10 % en 2026)' }
  return { pct: orden, norma: `Orden de módulos de ${ejercicio}, disposición adicional primera (${orden} %)` }
}

function indices(minorado: number, d: DatosModulos, tabla: TablaEpigrafe): { valor: number; pasos: PasoIndice[] } {
  const pasos: PasoIndice[] = []
  let v = minorado
  if (v <= 0) return { valor: v, pasos }
  const aplicar = (indice: string, factor: number, txt: string) => { const antes = v; v = Math.round((v * factor) / 100); pasos.push({ indice, factor: txt, antes, despues: v }) }
  // a) especiales
  const especial = tabla.indicesEspeciales === 'transporte_mercancias' && d.transporte !== null
  if (especial) {
    if (d.transporte === 'un_tractocamion_sin_semirremolques') aplicar('a.4 un único tractocamión sin semirremolques', 75, '0,75')
    else if (d.transporte === 'un_vehiculo') aplicar('a.4 un único vehículo', 80, '0,80')
    else if (d.transporte === 'tractocamiones_sin_semirremolques') aplicar('a.4 tractocamiones sin semirremolques', 90, '0,90')
  }
  // Se enseña también con × 1,00: es el índice de la Orden, y el fichero tiene que saber que lo hay.
  if (tabla.indicesEspeciales === 'autotaxis' && d.poblacion) {
    const f = INDICE_AUTOTAXIS[d.poblacion]
    aplicar('a.2 autotaxis, por la población', f, f === 100 ? '1,00' : `0,${f}`)
  }
  if (tabla.indicesEspeciales === 'quioscos_prensa' && d.quiosco) {
    const f = d.quiosco === 'madrid_barcelona' ? 100 : d.quiosco === 'mas_de_100000' ? 95 : 80
    aplicar('a.1 quioscos de prensa, por la población', f, f === 100 ? '1,00' : `0,${f}`)
  }
  if (tabla.indicesEspeciales === 'viajeros' && d.transporte === 'un_vehiculo') aplicar('a.3 viajeros por carretera, un único vehículo', 80, '0,80')
  // b.1 pequeña dimensión: nunca en actividades con índices especiales de transporte (con el de los quioscos, sí).
  const pequena = d.pequena !== null && (tabla.indicesEspeciales === null || tabla.indicesEspeciales === 'quioscos_prensa')
  if (pequena) {
    const f = d.pequena === 'hasta_2000' ? 70 : d.pequena === 'de_2001_a_5000' ? 75 : d.pequena === 'mas_de_5000' ? 80 : 90
    aplicar('b.1 empresa de pequeña dimensión', f, `0,${f}`)
  }
  // b.2 temporada
  const temporada = d.temporadaDias !== null && d.temporadaDias > 0 && d.temporadaDias <= 180
  if (temporada) {
    const f = d.temporadaDias! <= 60 ? 150 : d.temporadaDias! <= 120 ? 135 : 125
    aplicar(`b.2 temporada de ${d.temporadaDias} días`, f, `1,${String(f - 100).padStart(2, '0')}`)
  }
  // b.3 exceso, salvo con b.1
  if (!pequena && tabla.exceso !== null && v > tabla.exceso) {
    const antes = v
    v = tabla.exceso + Math.round(((v - tabla.exceso) * 130) / 100)
    pasos.push({ indice: 'b.3 exceso', factor: '1,30 sobre lo que pasa de la cuantía', antes, despues: v })
  }
  // b.4 inicio, salvo con b.2
  const anio = d.inicio && !temporada ? anioDeInicio(d.ejercicio, d.inicio.fecha) : null
  if (anio) {
    const f = d.inicio!.discapacidad ? (anio === 1 ? 60 : 70) : (anio === 1 ? 80 : 90)
    aplicar(`b.4 inicio, ${anio === 1 ? 'primer' : 'segundo'} año`, f, `0,${f}`)
  }
  return { valor: v, pasos }
}

/** Fases 1 a 4. `pago` = el trimestre si es para el 131 (datos-base a 1 de enero), null para el anual (Renta). `tabla`: la Renta trae la suya, con todos los epígrafes. */
export function rendimientoModulos(d: DatosModulos, pago: Trimestre131 | null, convalidado = RDL_43_2026_EN_2026, tabla: TablaEpigrafe | null = tablaDe(d.ejercicio, d.epigrafe)): ResultadoRendimiento {
  if (!tabla) return { ok: false, falta: porqueSinTabla(d.ejercicio, d.epigrafe) }
  if (tabla.indicesEspeciales === 'autotaxis' && !d.poblacion) return { ok: false, falta: 'Falta la población del municipio (índice de los autotaxis)' }
  if (tabla.indicesEspeciales === 'quioscos_prensa' && !d.quiosco) return { ok: false, falta: 'Falta dónde está el quiosco (índice de los quioscos de prensa)' }
  const general = reduccionGeneral(d.ejercicio, { pago }, convalidado)
  const red = general && d.ceuta && d.ejercicio === 2026 && pago === null && convalidado ? { pct: 15, norma: 'RDL 22/2026 y RDL 43/2026 (15 % en Ceuta en 2026)' } : general
  if (!red) return { ok: false, falta: `Falta la reducción general de ${d.ejercicio}` }
  const lineas = tabla.modulos.map((m) => {
    const u = d.unidades[m.clave] ?? 0
    return { clave: m.clave, texto: m.texto, unidades: u, importe: m.importe, cuantia: Math.round((m.importe * cent(u)) / 100) }
  })
  const previo = lineas.reduce((s, l) => s + l.cuantia, 0)
  const asal = tabla.modulos.find((m) => m.clave === 'asalariado' || m.clave === 'asalariado_fabricacion')
  const coef = asal ? coeficienteEmpleo(d.unidades[asal.clave] ?? 0, d.asalariadosAnterior) : 0
  const resto = tabla.modulos.find((m) => m.clave === 'asalariado_resto')
  const coefResto = resto ? coeficienteEmpleo(d.unidades.asalariado_resto ?? 0, d.asalariadosRestoAnterior ?? null) : 0
  const empleo = { coeficiente: coef, importe: (asal ? Math.round((asal.importe * coef) / 10000) : 0) + (resto ? Math.round((resto.importe * coefResto) / 10000) : 0) }
  const minorado = previo - empleo.importe - d.amortizacion
  const ind = indices(minorado, d, tabla)
  const modulos = ind.valor
  const reduccion = { ...red, importe: modulos > 0 ? por(modulos, red.pct) : 0 }
  const extra = pago === null ? d.gastosExtraordinarios : 0
  const otras = pago === null ? d.otrasPercepciones : 0
  return {
    ok: true, previo, lineas, empleo, amortizacion: d.amortizacion, minorado, indices: ind.pasos, modulos, reduccion,
    gastosExtraordinarios: extra, otrasPercepciones: otras, neto: modulos - reduccion.importe - extra + otras, fuente: tabla.fuente,
  }
}


// ── Incentivo a la inversión: la amortización de la Orden (instrucción 2.2 b) ─────────────────────────────────────────────

/** El grupo de la tabla de la Orden de módulos de un bien: 1 edificios, 2 útiles, herramientas, equipos informáticos y programas, 3 transporte y el resto material, 4 intangible. */
export function grupoAmortizacionOrden(b: Pick<Bien, 'inmaterial' | 'grupoTabla'>): 1 | 2 | 3 | 4 {
  // Los programas informáticos son inmateriales pero la Orden los pone en el grupo 2 (40 %): se mira el grupo antes que «inmaterial».
  if (b.grupoTabla === 5 || b.grupoTabla === 6) return 2
  if (b.inmaterial) return 4
  if (b.grupoTabla === 1) return 1
  return 3
}
const ms = (f: string) => Date.parse(`${f}T00:00:00Z`)
const diasEntre = (a: string, z: string) => Math.round((ms(z) - ms(a)) / 86400000) + 1
const esBisiesto = (a: number) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0
type BienAmort = Pick<Bien, 'precio' | 'valorResidual' | 'inmaterial' | 'grupoTabla' | 'fechaFuncionamiento' | 'fechaBaja'>
const baseDe = (b: BienAmort) => Math.max(0, b.precio - b.valorResidual)

/** Los bienes del año `y` que se amortizan por libertad (nuevos de hasta 601,01 € que entran ese año), en el orden dado y hasta 3.005,06 € entre todos; el que no cabe entero va al lineal. */
function libresDelAnio(bienes: readonly BienAmort[], y: number): Set<BienAmort> {
  const fuera = new Set<BienAmort>()
  let usado = 0
  for (const b of bienes) {
    if (Number(b.fechaFuncionamiento.slice(0, 4)) !== y || b.precio > LIBRE_AMORTIZACION_BIEN) continue
    const base = baseDe(b)
    if (base && usado + base <= LIBRE_AMORTIZACION_ANUAL) { fuera.add(b); usado += base }
  }
  return fuera
}

/**
 * La amortización del año de los bienes de UNA actividad con la tabla de la Orden (no con el % de la ficha de estimación directa), en céntimos.
 *   · `pago`: datos a 1 de enero (instrucción 3): solo los bienes en funcionamiento ese día, y el año entero, al coeficiente lineal máximo.
 *   · anual (`pago` = false): día a día desde la puesta en funcionamiento hasta la baja.
 *   · Libertad de amortización de los nuevos de hasta 601,01 € (hasta 3.005,06 € al año entre todos): se amortizan enteros el año en que entran; en los
 *     años siguientes ya no queda nada. En el pago no entra (solo hay bienes de años anteriores), pero sí cuenta lo que ya se amortizó.
 * Se tratan todos como nuevos (los usados, hasta el doble del lineal, no se guardan). Nunca pasa de lo que queda por amortizar.
 */
export function amortizacionOrden(bienes: readonly BienAmort[], ejercicio: number, pago: boolean): number {
  const ini = `${ejercicio}-01-01`, fin = `${ejercicio}-12-31`
  const libresAnio = new Map<number, Set<BienAmort>>()
  const libres = (y: number) => { let l = libresAnio.get(y); if (!l) { l = libresDelAnio(bienes, y); libresAnio.set(y, l) } return l }
  let total = 0
  for (const b of bienes) {
    const base = baseDe(b)
    if (!base || b.fechaFuncionamiento > fin || (b.fechaBaja && b.fechaBaja < ini)) continue
    if (pago && b.fechaFuncionamiento > ini) continue
    const g = AMORTIZACION_ORDEN[grupoAmortizacionOrden(b)]
    const anioAlta = Number(b.fechaFuncionamiento.slice(0, 4))
    const lineal = (y: number, a: string, z: string, entero: boolean) =>
      Math.round((base * g.coef * (entero ? (esBisiesto(y) ? 366 : 365) : diasEntre(a, z))) / ((esBisiesto(y) ? 366 : 365) * 100))
    // Lo amortizado en los años anteriores, con la misma regla (día a día; entero si fue por libertad).
    let hecho = 0
    for (let y = anioAlta; y < ejercicio; y++) {
      const yi = `${y}-01-01`, yf = `${y}-12-31`
      const a = b.fechaFuncionamiento > yi ? b.fechaFuncionamiento : yi
      const z = b.fechaBaja && b.fechaBaja < yf ? b.fechaBaja : yf
      if (z < a) break
      hecho += libres(y).has(b) ? base : lineal(y, a, z, false)
    }
    const a = pago ? ini : b.fechaFuncionamiento > ini ? b.fechaFuncionamiento : ini
    const z = !pago && b.fechaBaja && b.fechaBaja < fin ? b.fechaBaja : fin
    const cuota = ejercicio === anioAlta && !pago && libres(ejercicio).has(b) ? base : lineal(ejercicio, a, z, pago)
    total += Math.max(0, Math.min(cuota, base - hecho))
  }
  return total
}

// ── Modelo 131 ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type Casilla131 = '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15'
export const CASILLAS_131: readonly Casilla131[] = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15']
export type Casillas131 = Record<Casilla131, number>

/** % del pago de una actividad (instrucción 4): 2 sin asalariados, 3 hasta una persona, 4 más; se puede poner más, nunca menos. */
export function porcentajePago131(asalariados: number, elegido: number | null = null): number {
  const u = cent(asalariados)
  const minimo = u <= 0 ? 2 : u <= 100 ? 3 : 4
  return elegido !== null && elegido > minimo ? elegido : minimo
}

export interface ActividadPara131 {
  /** Rendimiento neto a efectos del pago (rendimientoModulos con pago); null si no se pueden determinar los datos-base. */
  rendimiento: number | null
  asalariados: number
  porcentajeElegido: number | null
  /** Días de actividad en el trimestre y días del trimestre, si empieza o cesa dentro de él (instrucción 5). */
  dias: { activos: number; total: number } | null
  /** Temporada (instrucción 6): días en este trimestre y días de actividad del año anterior. */
  temporada: { diasTrimestre: number; diasAnioAnterior: number } | null
  /** Ventas o ingresos del trimestre: para la [03] si no hay datos-base. */
  ingresosTrimestre: number
}

export interface Entrada131 {
  trimestre: Trimestre131
  actividades: readonly ActividadPara131[]
  /** [08] retenciones e ingresos a cuenta del trimestre de estas actividades. */
  retenciones: number
  /** Rendimiento neto del año anterior para la [09] (art. 110.3 c RIRPF); null = sin poner. */
  rendimientoAnterior: number | null
  /** [11] lo negativo de los 131 anteriores del año aún sin deducir. */
  negativosPendientes: number
  /** [12] solo con la disposición transitoria 18.ª; lo deducido ya en el año. */
  vivienda: { aplica: boolean; deducidaEnElAnio: number }
  /** [14] lo ingresado en el 131 original si esto es una complementaria. */
  complementaria: number
  ceutaMelilla: boolean
}

export const TOPE_VIVIENDA_131 = 66014

/** Minoración de la [09]: 100/75/50/25 € con rendimiento del año anterior hasta 9.000/10.000/11.000/12.000 € (art. 110.3 c). */
export function minoracion131(rendimientoAnterior: number | null): number {
  if (rendimientoAnterior === null) return 0
  return rendimientoAnterior <= 900000 ? 10000 : rendimientoAnterior <= 1000000 ? 7500 : rendimientoAnterior <= 1100000 ? 5000 : rendimientoAnterior <= 1200000 ? 2500 : 0
}

export function calcular131(e: Entrada131): Casillas131 {
  let c01 = 0, c02 = 0, c03 = 0, c04 = 0
  for (const a of e.actividades) {
    if (a.rendimiento === null) {
      c03 += a.ingresosTrimestre
      c04 += Math.round((a.ingresosTrimestre * (e.ceutaMelilla ? 8 : 20)) / 1000)
      continue
    }
    c01 += a.rendimiento
    // En milésimas enteras (Ceuta y Melilla × 0,4 sin coma flotante: 3 % → 12 milésimas).
    const pctMil = porcentajePago131(a.asalariados, a.porcentajeElegido) * (e.ceutaMelilla ? 4 : 10)
    let base = a.rendimiento
    if (a.temporada) base = a.temporada.diasAnioAnterior > 0 ? (a.rendimiento / a.temporada.diasAnioAnterior) * a.temporada.diasTrimestre : 0
    let pago = Math.max(0, (base * pctMil) / 1000)
    if (a.dias && a.dias.total > 0) pago = (pago * a.dias.activos) / a.dias.total
    c02 += Math.round(pago)
  }
  const c05 = 0, c06 = 0 // agrícolas: fuera de M131 (ningún cliente)
  const c07 = c02 + c04 + c06
  const c08 = e.retenciones
  const c09 = minoracion131(e.rendimientoAnterior)
  const c10 = c07 - c08 - c09
  const c11 = Math.max(0, Math.min(e.negativosPendientes, c10))
  let c12 = 0
  if (e.vivienda.aplica) {
    const bruto = Math.round((c01 * 0.5) / 100) + Math.round((c03 * 2) / 100)
    c12 = Math.max(0, Math.min(bruto, TOPE_VIVIENDA_131 - e.vivienda.deducidaEnElAnio, c10 - c11))
  }
  const c13 = c10 - c11 - c12
  const c14 = e.complementaria
  const c15 = c13 - c14
  return { '01': c01, '02': c02, '03': c03, '04': c04, '05': c05, '06': c06, '07': c07, '08': c08, '09': c09, '10': c10, '11': c11, '12': c12, '13': c13, '14': c14, '15': c15 }
}

/**
 * Lo negativo de los 131 ya presentados del año que queda por deducir en la [11]. Se mira la [13] (el resultado de la
 * autoliquidación, antes de restar lo ingresado en la original) y UNA declaración por trimestre: la última (si hay
 * complementaria, la complementaria), para no contar dos veces la misma [11].
 */
export function negativosPendientes131(anteriores: readonly { trimestre: Trimestre131; casillas: Casillas131 }[], trimestre: Trimestre131): number {
  let pendiente = 0
  for (const p of [...anteriores].filter((x) => x.trimestre < trimestre).sort((a, b) => a.trimestre - b.trimestre)) {
    pendiente -= p.casillas['11']
    if (p.casillas['13'] < 0) pendiente += -p.casillas['13']
  }
  return Math.max(0, pendiente)
}

/** Días naturales de un trimestre. */
export function diasTrimestre(anio: number, t: Trimestre131): number {
  const ini = Date.UTC(anio, (t - 1) * 3, 1)
  const fin = Date.UTC(anio, t * 3, 1)
  return Math.round((fin - ini) / 86400000)
}

/** Días de actividad dentro del trimestre (inicio o cese dentro de él); null si el trimestre está entero. */
export function diasActivos(anio: number, t: Trimestre131, alta: string | null, baja: string | null): { activos: number; total: number } | null {
  const total = diasTrimestre(anio, t)
  const ini = Date.UTC(anio, (t - 1) * 3, 1)
  const fin = Date.UTC(anio, t * 3, 1) - 86400000
  const a = alta ? Math.max(ini, Date.parse(`${alta}T00:00:00Z`)) : ini
  const b = baja ? Math.min(fin, Date.parse(`${baja}T00:00:00Z`)) : fin
  const activos = b < a ? 0 : Math.round((b - a) / 86400000) + 1
  return activos === total ? null : { activos, total }
}
