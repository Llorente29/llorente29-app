// src/modules/conta/estimacion/modelo131Pantalla.ts
//
// M131c (19/12) · Lo que la pantalla del modelo 131 pone entre los datos tecleados (conta_estimacion_modulos), las actividades y los libros,
// y el motor de módulos (_shared/estimacion/modulos.ts, M131a). Función pura: sin base ni pantalla, para probarla.
//
// Regla de la casa: nada se adivina. Una actividad sin datos-base, sin tabla de su epígrafe o de temporada (sin sus fechas) NO calcula: el 131
// entero dice qué falta y no enseña casillas, en vez de un cero que parezca bueno.
import {
  CASILLAS_131, amortizacionOrden, calcular131, diasActivos, epigrafeEnLaOrden, negativosPendientes131, porcentajePago131, porqueSinTabla, rendimientoModulos, tablaDe,
  type Casilla131, type Casillas131, type DatosModulos, type PequenaDimension, type Poblacion, type ResultadoRendimiento, type TablaEpigrafe, type Trimestre131,
} from './modulos'
import type { Bien } from './bienes'
import { RDL_43_2026_EN_2026 } from './pagoFraccionado130'

/** Una fila de conta_estimacion_modulos, con el dinero en céntimos. */
export interface FilaModulos {
  id: string
  actividadId: string
  ejercicio: number
  momento: 'inicio' | 'anual'
  unidades: Record<string, number>
  vehiculos: number
  asalariados: number
  porcentajePago: number | null
  temporadaDias: number | null
  sinDatosBase: boolean
  viviendaDt18: boolean
  gastosExtraordinarios: number
  /** M303S · Reducción de la cuota de I.V.A. autorizada y cuotas devueltas por otros países (céntimos); solo para el 303. */
  reduccionesIva: number
  cuotasOtrosPaises: number
  /** Índice a.4 del transporte (tractocamión); null = el de «un vehículo» si hay uno solo. */
  indiceTransporte: 'un_vehiculo' | 'tractocamiones_sin_semirremolques' | 'un_tractocamion_sin_semirremolques' | null
  /** b.1 pequeña dimensión: persona física, un solo local y como mucho un vehículo de hasta 1.000 kg; null = sin contestar. */
  pequenaDimension: boolean | null
  /** Población del municipio (el mayor, si son varios): autotaxis y pequeña dimensión sin asalariados. */
  poblacion: Poblacion | null
  /** Fechas de la temporada de este año (días ≤ 180 en `temporadaDias`, los de actividad del año anterior). */
  temporadaDesde: string | null
  temporadaHasta: string | null
  /** b.4: actividad nueva desde 2025 que cumple los requisitos (no temporada, local exclusivo), y si hay discapacidad. */
  inicioNueva: boolean
  inicioDiscapacidad: boolean
  cambiadoEn: string
  cambiadoPor: string | null
}

export interface ActividadModulos { id: string; descripcion: string; epigrafe: string | null; inicio: string | null; fin: string | null; /** Sección 2 o 3 del I.A.E.: no puede ir en módulos. */ profesional?: boolean }

export interface Presentado131 { trimestre: Trimestre131; casillas: Casillas131 }

export interface Entrada131Pantalla {
  ejercicio: number
  trimestre: Trimestre131
  actividades: readonly ActividadModulos[]
  filas: readonly FilaModulos[]
  /** [08]: retenciones de las facturas expedidas del trimestre (céntimos). */
  retenciones: number
  /** Base imponible de las expedidas del trimestre (céntimos): la [03] de quien no puede determinar sus datos-base. */
  ingresosTrimestre: number
  /** Rendimiento neto del año anterior para la [09] (céntimos); null = sin poner. */
  rendimientoAnterior: number | null
  /** Los 131 del año ya presentados. */
  presentados: readonly Presentado131[]
  /** Bienes de inversión de la empresa (amortización de la Orden); sin ellos, la amortización es 0. */
  bienes?: readonly Bien[]
  convalidado?: boolean
}

export interface ActividadResuelta {
  actividad: ActividadModulos
  fila: FilaModulos | null
  /** Cálculo del rendimiento (fases 1 a 4) con los datos-base a 1 de enero; null si falta algo. */
  rendimiento: ResultadoRendimiento | null
  falta: string | null
  /** El % del pago fraccionado que se aplica a esta actividad. */
  porcentaje: number | null
}

export interface Resultado131 {
  actividades: ActividadResuelta[]
  casillas: Casillas131 | null
  faltas: string[]
  avisos: string[]
}

/** Rendimiento neto previsible máximo para la deducción por vivienda (DT 18.ª), en céntimos. */
const LIMITE_VIVIENDA = 3300720
const inicioTrimestre = (a: number, t: Trimestre131) => `${a}-${String((t - 1) * 3 + 1).padStart(2, '0')}-01`
const finTrimestre = (a: number, t: Trimestre131) => new Date(Date.UTC(a, t * 3, 0)).toISOString().slice(0, 10)

/** Las actividades que cuentan en el trimestre: dadas de alta antes de que acabe y no dadas de baja antes de que empiece. */
export function actividadesDelTrimestre(actividades: readonly ActividadModulos[], ejercicio: number, t: Trimestre131): ActividadModulos[] {
  const desde = inicioTrimestre(ejercicio, t), hasta = finTrimestre(ejercicio, t)
  return actividades.filter((a) => (!a.inicio || a.inicio <= hasta) && (!a.fin || a.fin >= desde))
}

/**
 * b.1, pequeña dimensión. Nunca con índice especial (transporte, autotaxis). Lo que se ve en los datos (más de dos asalariados, más de un
 * vehículo o más de 1.000 kg) la descarta sola; si no, hay que contestarlo: callarlo cambiaría la cuota sin que nadie lo viera.
 */
export function pequenaDimensionDe(fila: FilaModulos, tabla: TablaEpigrafe): { valor: PequenaDimension } | { falta: string } {
  // Con los índices del transporte y el taxi no se aplica; con el de los quioscos de prensa, sí.
  if (tabla.indicesEspeciales !== null && tabla.indicesEspeciales !== 'quioscos_prensa') return { valor: null }
  const no = fila.asalariados > 2 ? 'hay más de dos personas asalariadas' : fila.vehiculos > 1 ? 'hay más de un vehículo' : (fila.unidades.carga ?? 0) > 1 ? 'la carga pasa de 1.000 kg' : null
  if (fila.pequenaDimension === false || (fila.pequenaDimension === null && no)) return { valor: null }
  if (fila.pequenaDimension === null) return { falta: 'di en sus datos-base si es una empresa de pequeña dimensión (índice b.1 de la Orden)' }
  if (no) return { falta: `está marcada como de pequeña dimensión y no puede serlo: ${no}` }
  if (fila.asalariados > 0) return { valor: 'con_asalariados' }
  if (!fila.poblacion) return { falta: 'pon la población del municipio: de ella depende el índice de pequeña dimensión' }
  return { valor: fila.poblacion === 'hasta_2000' || fila.poblacion === 'de_2001_a_5000' ? fila.poblacion : 'mas_de_5000' }
}

export function armar131(e: Entrada131Pantalla): Resultado131 {
  const convalidado = e.convalidado ?? RDL_43_2026_EN_2026
  const activas = actividadesDelTrimestre(e.actividades, e.ejercicio, e.trimestre)
  const faltas: string[] = [], avisos: string[] = []
  if (!activas.length) faltas.push(`No hay ninguna actividad activa en el ${e.trimestre}T de ${e.ejercicio}.`)
  const resueltas: ActividadResuelta[] = activas.map((a) => {
    const nombre = `«${a.descripcion || a.epigrafe || 'actividad'}»`
    const fila = e.filas.find((f) => f.actividadId === a.id && f.ejercicio === e.ejercicio && f.momento === 'inicio') ?? null
    const sin = (falta: string): ActividadResuelta => ({ actividad: a, fila, rendimiento: null, falta, porcentaje: null })
    if (!fila) return sin(`Faltan los datos-base de ${nombre} para ${e.ejercicio} (a 1 de enero o al alta).`)
    if (fila.temporadaDias !== null && (!fila.temporadaDesde || !fila.temporadaHasta)) return sin(`${nombre} es de temporada: pon las fechas de la temporada de ${e.ejercicio} para repartir el 131 por días. No se calcula.`)
    if (a.profesional) return sin(`${nombre} es una actividad profesional: en módulos solo van las empresariales de la Orden. Mira su tipo en la ficha.`)
    if (a.epigrafe && epigrafeEnLaOrden(e.ejercicio, a.epigrafe) === false) return sin(`${nombre}: ${porqueSinTabla(e.ejercicio, a.epigrafe)}. No se calcula.`)
    if (fila.sinDatosBase) return { actividad: a, fila, rendimiento: null, falta: null, porcentaje: null }
    if (!a.epigrafe) return sin(`${nombre} no tiene epígrafe: sin él no hay tabla de módulos.`)
    const tabla = tablaDe(e.ejercicio, a.epigrafe)
    if (!tabla) return sin(`${nombre}: ${porqueSinTabla(e.ejercicio, a.epigrafe)}. No se calcula con un cero.`)
    const sinUnidad = tabla.modulos.filter((m) => m.clave !== 'asalariado' && fila.unidades[m.clave] === undefined)
    if (sinUnidad.length) return sin(`${nombre}: falta en sus datos-base ${sinUnidad.map((m) => `«${m.texto}»`).join(', ')} (pon 0 si no hay).`)
    if (tabla.indicesEspeciales === 'autotaxis' && !fila.poblacion) return sin(`${nombre}: pon la población del municipio: de ella depende el índice de los autotaxis.`)
    const pequena = pequenaDimensionDe(fila, tabla)
    if ('falta' in pequena) return sin(`${nombre}: ${pequena.falta}.`)
    // El personal del año anterior: lo definitivo («anual»); si no hay, lo de 1 de enero.
    const anterior = e.filas.find((f) => f.actividadId === a.id && f.ejercicio === e.ejercicio - 1 && f.momento === 'anual')
      ?? e.filas.find((f) => f.actividadId === a.id && f.ejercicio === e.ejercicio - 1 && f.momento === 'inicio') ?? null
    if (tabla.indicesEspeciales === 'transporte_mercancias' && fila.vehiculos === 0 && !fila.indiceTransporte) return sin(`${nombre}: pon cuántos vehículos hay (con uno solo se aplica el índice 0,80 del transporte).`)
    const d: DatosModulos = {
      ejercicio: e.ejercicio, epigrafe: a.epigrafe,
      // El personal asalariado se teclea una vez (fila.asalariados) y sirve a la vez de módulo y de % del 131.
      unidades: { ...fila.unidades, asalariado: fila.asalariados },
      asalariadosAnterior: anterior ? anterior.asalariados : null,
      // Incentivo a la inversión: la tabla de la Orden sobre los bienes de esta actividad (o los sin actividad si es la única) a 1 de enero.
      amortizacion: amortizacionOrden((e.bienes ?? []).filter((b) => b.actividadId === a.id || (b.actividadId === null && activas.length === 1)), e.ejercicio, true),
      transporte: tabla.indicesEspeciales === 'transporte_mercancias' ? (fila.indiceTransporte ?? (fila.vehiculos === 1 ? 'un_vehiculo' : null)) : null,
      poblacion: fila.poblacion, pequena: pequena.valor, temporadaDias: fila.temporadaDias,
      inicio: fila.inicioNueva && a.inicio ? { fecha: a.inicio, discapacidad: fila.inicioDiscapacidad } : null,
      gastosExtraordinarios: 0, otrasPercepciones: 0,
    }
    const r = rendimientoModulos(d, e.trimestre, convalidado)
    if (!r.ok) return { actividad: a, fila, rendimiento: r, falta: `${nombre}: ${r.falta}`, porcentaje: null }
    return { actividad: a, fila, rendimiento: r, falta: null, porcentaje: null }
  })
  for (const r of resueltas) if (r.falta) faltas.push(r.falta)

  // Sin datos-base: la [03] = ingresos del trimestre. Si hay más de una actividad no se sabe cuánto es de cada una.
  const sinDatos = resueltas.filter((r) => r.fila?.sinDatosBase)
  if (sinDatos.length && resueltas.length > 1) faltas.push('Hay una actividad marcada «no se pueden determinar los datos-base» junto a otras: los ingresos no se reparten por actividad, y el 131 no se calcula.')
  if (resueltas.some((r) => r.rendimiento?.ok)) {
    if (resueltas.some((r) => r.rendimiento?.ok && r.actividad.inicio && r.actividad.inicio >= '2025-01-01' && !r.fila?.inicioNueva)) avisos.push('Actividad dada de alta desde 2025: si es nueva, sin temporada y con local exclusivo, marca «actividad nueva» en sus datos-base para aplicar el índice de inicio (0,80 / 0,90). Sin él el 131 sale más alto, nunca más bajo.')
    if ((e.bienes ?? []).length) avisos.push('Amortización de la Orden de módulos: los bienes se tratan como nuevos, al coeficiente lineal máximo de la Orden (los usados pueden llegar al doble: no se guarda si lo son).')
  }
  // [09]: sin rendimiento del año anterior no se calcula (ni un cero que parezca bueno). Todas las actividades nacidas este año: 0.
  const nuevas = activas.length > 0 && activas.every((a) => a.inicio && a.inicio.slice(0, 4) === String(e.ejercicio))
  const rendAnt = e.rendimientoAnterior ?? (nuevas ? 0 : null)
  if (rendAnt === null) faltas.push(`Casilla 09: falta el rendimiento neto de ${e.ejercicio - 1} (el de la Renta): tecléalo a la derecha.`)
  const faltan11 = ([1, 2, 3, 4] as Trimestre131[]).filter((q) => q < e.trimestre && !e.presentados.some((p) => p.trimestre === q))
  if (faltan11.length) avisos.push(`Casilla 11: ${faltan11.map((q) => `el ${q}T`).join(' y ')} no ${faltan11.length === 1 ? 'está presentado' : 'están presentados'} en Sumied con sus casillas; si alguno salió negativo, no se deduce.`)
  if (resueltas.some((r) => r.rendimiento?.ok && diasActivos(e.ejercicio, e.trimestre, r.actividad.inicio, r.actividad.fin))) avisos.push('Alta o baja dentro del trimestre: la casilla 02 va por días; la 01 lleva el rendimiento anual entero (se decide con el 131 real de ERP10).')
  avisos.push('Casilla 14: se calcula como declaración ordinaria (sin complementaria). Ceuta y Melilla: no se aplica.')
  if (faltas.length) return { actividades: resueltas.map((r) => ({ ...r, porcentaje: r.porcentaje ?? porcentajeDe(r) })), casillas: null, faltas, avisos }

  const rendTotal = resueltas.reduce((s, r) => s + (r.rendimiento?.ok ? r.rendimiento.neto : 0), 0)
  if (resueltas.some((r) => r.fila?.viviendaDt18) && rendTotal > LIMITE_VIVIENDA) avisos.push('Casilla 12: el rendimiento supera los 33.007,20 € de la disposición transitoria 18.ª: no hay deducción.')
  const anteriores = e.presentados.filter((p) => p.trimestre < e.trimestre)
  const casillas = calcular131({
    trimestre: e.trimestre,
    actividades: resueltas.map((r) => ({
      rendimiento: r.rendimiento?.ok ? r.rendimiento.neto : null,
      asalariados: r.fila?.asalariados ?? 0,
      porcentajeElegido: r.fila?.porcentajePago ?? null,
      // Con temporada, el pago ya va por los días de temporada del trimestre: no se recorta otra vez por alta o baja.
      dias: r.fila?.temporadaDias != null ? null : diasActivos(e.ejercicio, e.trimestre, r.actividad.inicio, r.actividad.fin),
      temporada: r.fila?.temporadaDias != null && r.fila.temporadaDesde && r.fila.temporadaHasta
        ? { diasTrimestre: diasDeTemporadaEnTrimestre(r.fila.temporadaDesde, r.fila.temporadaHasta, inicioTrimestre(e.ejercicio, e.trimestre), finTrimestre(e.ejercicio, e.trimestre)), diasAnioAnterior: r.fila.temporadaDias } : null,
      ingresosTrimestre: e.ingresosTrimestre,
    })),
    retenciones: e.retenciones,
    rendimientoAnterior: rendAnt,
    negativosPendientes: negativosPendientes131(anteriores, e.trimestre),
    vivienda: { aplica: resueltas.some((r) => r.fila?.viviendaDt18) && rendTotal <= LIMITE_VIVIENDA, deducidaEnElAnio: anteriores.reduce((s, p) => s + p.casillas['12'], 0) },
    complementaria: 0,
    ceutaMelilla: false,
  })
  return { actividades: resueltas.map((r) => ({ ...r, porcentaje: r.porcentaje ?? porcentajeDe(r) })), casillas, faltas, avisos }
}

/** Días de la temporada [desde, hasta] que caen dentro del trimestre [ini, fin] (ambos incluidos). */
export function diasDeTemporadaEnTrimestre(desde: string, hasta: string, ini: string, fin: string): number {
  const a = desde > ini ? desde : ini, z = hasta < fin ? hasta : fin
  return z < a ? 0 : Math.round((Date.parse(`${z}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000) + 1
}

function porcentajeDe(r: ActividadResuelta): number | null {
  return r.fila && !r.fila.sinDatosBase ? porcentajePago131(r.fila.asalariados, r.fila.porcentajePago) : null
}

// ── Euros ↔ céntimos para la base (15 casillas) ────────────────────────────────────────────────────────────────
export const casillas131AEuros = (c: Casillas131): Record<string, number> => Object.fromEntries(CASILLAS_131.map((k) => [k, c[k] / 100]))
export function casillas131DeEuros(x: unknown): Casillas131 | null {
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  const fuera = {} as Casillas131
  for (const k of CASILLAS_131) {
    const v = Number(o[k])
    if (o[k] === undefined || o[k] === null || !Number.isFinite(v)) return null
    fuera[k] = Math.round(v * 100)
  }
  return fuera
}

/** Las casillas que no coinciden entre lo guardado y lo de hoy. */
export const diferencias131 = (a: Casillas131, b: Casillas131) => CASILLAS_131.filter((k) => a[k] !== b[k])

/** M131d2 · Casilla a casilla: lo presentado fuera de Sumied (ERP10, la Sede) frente a lo que Sumied calcula hoy (REGLA 1). Céntimos. */
export interface FilaCuadre131 { casilla: Casilla131; presentado: number; sumied: number; diferencia: number; coincide: boolean }
export const filasCuadre131 = (presentado: Casillas131, sumied: Casillas131): FilaCuadre131[] =>
  CASILLAS_131.map((k) => ({ casilla: k, presentado: presentado[k], sumied: sumied[k], diferencia: sumied[k] - presentado[k], coincide: presentado[k] === sumied[k] }))
