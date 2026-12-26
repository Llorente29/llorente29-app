// src/modules/conta/lib/analisisImpuestos.ts
//
// E6ci · La pestaña «Impuestos» de «Análisis» (maqueta E6, estado 13, aprobada por Julio el 07/12). Núcleo puro: junta
// lo que ya leen las pantallas de Impuestos (no hay nada nuevo en la base) y lo pone en cuatro cifras y una lista.
// Se prueba sin React (tests/unit/modules/conta/e6ci/impuestos.test.ts).
//
//   · IVA del periodo: el del periodo del 303 que contiene el mes elegido. Si ya está presentado, lo presentado; si no,
//     una estimación con el libro de IVA (conta_impuesto_303_desde_libro, la misma que «IVA del periodo»), restando lo
//     que quedó a compensar del último 303 presentado.
//   · Retenciones: el 111 y el 115 de ese periodo. Presentados, lo presentado; si no, lo retenido en el diario
//     (conta_impuesto_retenciones_diario, la del cuadre del 111 y el 115).
//   · Sociedades del año: el 25 % (el tipo general) del resultado antes de impuestos de lo que va de año; a cero si va
//     en pérdidas. Sin ajustes ni bases negativas de otros años: se dice.
//   · Pagos a cuenta hechos: los 202 del año presentados (conta_impuesto_presentados).
//   · La lista: lo presentado en el último plazo hasta el mes elegido, con su justificante, y lo que toca presentar
//     después (conta_impuesto_calendario con «hoy» = el día después del mes, o hoy si es antes).

import type { Calendario, FilaCalendario } from '@/modules/conta/impuestos/calendario'
import { periodoEnPalabras } from '@/modules/conta/impuestos/calendario'
import { estaPresentada, fechasPeriodo, type RetencionesDiario } from '@/modules/conta/impuestos/trimestre'
import type { Presentado } from '@/modules/conta/services/impuestosService'
import { cifra } from './analisis'

/** Lo que devuelve conta_impuesto_303_desde_libro: las casillas del libro de IVA del periodo; [46] = [27] − [45]. */
export interface Iva303DelLibro { desde: string; hasta: string; apuntes: number; '27': number; '45': number; '46': number; casillas?: Record<string, number>; /** M303S · En módulos: la 27 es la [54]; la 45, la [57]; y la 46, la [58]. */ simplificado?: boolean }

/** Lo leído para un dato que puede fallar sin tirar la pestaña (p. ej. sin permiso para ver el libro de IVA). */
export type Leido<T> = { ok: true; datos: T } | { ok: false; error: string }

export const TIPO_GENERAL_SOCIEDADES = 25

const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** El último día de un mes «2026-11» → «2026-11-30». */
export function finDeMes(mes: string): string {
  const y = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7))
  return `${mes}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}
/** El «hoy» con que se lee el calendario: el día después del mes elegido, o hoy si aún no ha llegado. */
export function hoyDelCalendario(mes: string, hoy: string): string {
  const d = new Date(`${finDeMes(mes)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  const despues = d.toISOString().slice(0, 10)
  return despues < hoy ? despues : hoy
}

/** Las filas del calendario de un modelo cuyo periodo contiene el mes elegido. */
function filaDelMes(cal: Calendario, modelo: string, mes: string): FilaCalendario | null {
  const dia = `${mes}-15`
  return cal.filas.concat(
    // «Lo siguiente» no trae declaración: se completa como fila sin ella.
    cal.siguiente.map((s) => ({ obligacion: '', modelo: s.modelo, nombre: s.nombre, cadencia: s.cadencia, ejercicio: s.ejercicio, periodo: s.periodo,
      presentacion: s.presentacion, domiciliacion: s.domiciliacion, provisional: null, atrasado: false, domicilia: false, cuenta_final: null, se_calcula: s.modelo === '303', declaracion: null })),
  ).find((f) => {
    if (f.modelo !== modelo) return false
    const p = fechasPeriodo(f.ejercicio, f.periodo)
    return !!p && p.desde <= dia && dia <= p.hasta
  }) ?? null
}

/** Los periodos que hay que leer aparte (el libro de IVA y el diario de retenciones), solo si no están presentados. */
export function queHayQueLeer(cal: Calendario, mes: string): { iva: { ejercicio: number; periodo: string } | null; retenciones: { ejercicio: number; periodo: string }[] } {
  const iva = filaDelMes(cal, '303', mes)
  const ret = ['111', '115'].map((m) => filaDelMes(cal, m, mes)).filter((f): f is FilaCalendario => !!f && !estaPresentada(f.declaracion?.estado))
  const unicos = [...new Map(ret.map((f) => [`${f.ejercicio}|${f.periodo}`, { ejercicio: f.ejercicio, periodo: f.periodo }])).values()]
  return { iva: iva && !estaPresentada(iva.declaracion?.estado) ? { ejercicio: iva.ejercicio, periodo: iva.periodo } : null, retenciones: unicos }
}

export interface CifraImpuesto { id: 'iva' | 'retenciones' | 'sociedades' | 'pagos'; titulo: string; valor: number | null; nota: string; detalle?: string }

export interface FilaImpuesto {
  clave: string; modelo: string; nombre: string; periodo: string
  estado: 'presentado' | 'por_presentar' | 'no_hace_falta'
  importe: number | null; estimado: boolean
  /** «20/10/2026» si está presentado; «vence 20/01» si no. */
  cuando: string
  /** La ruta del justificante en PDF (se abre con un enlace de 5 minutos). */
  justificante: string | null
}

export interface ImpuestosAnalisis { cifras: CifraImpuesto[]; filas: FilaImpuesto[]; avisos: string[] }

/** El nombre corto de la lista (el de la maqueta); lo que no está, con el del catálogo. */
const NOMBRE: Record<string, string> = {
  '303': 'IVA', '111': 'Retenciones', '115': 'Alquileres', '130': 'Pago a cuenta IRPF', '131': 'Pago a cuenta IRPF en módulos', '200': 'Sociedades', '202': 'Pago a cuenta',
  '390': 'Resumen IVA', '190': 'Resumen retenciones', '180': 'Resumen alquileres', '347': 'Operaciones con terceros', '349': 'Operaciones con la UE',
}
const nombreModelo = (modelo: string, catalogo: string) => NOMBRE[modelo] ?? catalogo

function periodoLista(ejercicio: number, periodo: string): string {
  const p = periodoEnPalabras(periodo)
  return p === 'del año' ? String(ejercicio) : p
}

/** A pagar en positivo; a compensar o a devolver, en negativo (como importeConSigno de Impuestos › Trimestre). */
function conSigno(resultado: string | null, importe: number | null): number | null {
  if (importe === null || importe === undefined || resultado === null) return null
  return resultado === 'to_offset' || resultado === 'to_refund' ? -Math.abs(importe) : Math.abs(importe)
}

/** Lo retenido de un modelo en el diario: el 111, nóminas y profesionales; el 115, el alquiler. */
const retenidoDe = (d: RetencionesDiario, modelo: string) =>
  modelo === '115' ? d.sumas['115'].retenido : d.sumas['111_nomina'].retenido + d.sumas['111_profesional'].retenido

export function impuestosDelAnalisis(e: {
  mes: string
  calendario: Calendario
  presentados: Presentado[]
  iva: Leido<Iva303DelLibro> | null
  retenciones: Record<string, Leido<RetencionesDiario>>
  /** El resultado antes de impuestos de lo que va de año (la línea C) del informe del mes. */
  resultadoAntesDeImpuestos: number
}): ImpuestosAnalisis {
  const { mes, calendario: cal, presentados } = e
  const y = Number(mes.slice(0, 4))
  const fin = finDeMes(mes)
  const avisos: string[] = []
  const modelos = new Set(cal.modelos.map((m) => m.modelo))

  // ── IVA ──
  const f303 = filaDelMes(cal, '303', mes)
  let ivaValor: number | null = null
  let ivaNota = 'no presenta el 303'
  let ivaDetalle: string | undefined
  let ivaTitulo = 'IVA del trimestre (estimado)'
  if (f303) {
    const esMes = f303.cadencia === 'monthly'
    const que = esMes ? 'del mes' : 'del trimestre'
    if (estaPresentada(f303.declaracion?.estado)) {
      ivaTitulo = `IVA ${que}`
      ivaValor = f303.declaracion ? conSigno(f303.declaracion.resultado, f303.declaracion.importe) : null
      ivaNota = `303 · presentado${f303.declaracion?.presentada ? ` el ${ddmm(f303.declaracion.presentada)}` : ''}`
    } else {
      ivaTitulo = `IVA ${que} (estimado)`
      ivaNota = `303 · hasta el ${ddmm(f303.presentacion)}`
      if (e.iva?.ok) {
        // Lo que quedó a compensar: el último 303 presentado antes de este, si salió a compensar.
        const previo = presentados.filter((p) => p.modelo === '303' && p.plazo < f303.presentacion && estaPresentada(p.estado))
          .sort((a, b) => b.plazo.localeCompare(a.plazo))[0]
        const compensar = previo && previo.resultado === 'to_offset' && previo.importe ? Math.abs(previo.importe) : 0
        ivaValor = Math.round((e.iva.datos['46'] - compensar) * 100) / 100
        ivaDetalle = compensar > 0
          ? `${e.iva.datos.simplificado ? 'Régimen simplificado' : 'Libro de IVA'}: ${cifra(e.iva.datos['46'])}, menos ${cifra(compensar)} a compensar del ${periodoEnPalabras(previo!.periodo)} de ${previo!.ejercicio}`
          : e.iva.datos.simplificado ? `Régimen simplificado: ${cifra(e.iva.datos['27'])} de tus módulos y autoliquidaciones, menos ${cifra(e.iva.datos['45'])} de bienes de inversión`
          : `Libro de IVA: ${cifra(e.iva.datos['27'])} devengado menos ${cifra(e.iva.datos['45'])} deducible`
        if (ivaValor < 0) ivaNota += ' · a compensar'
      } else if (e.iva && !e.iva.ok) {
        avisos.push(`El IVA estimado no se ha podido leer: ${e.iva.error}`)
      }
    }
  }

  // ── Retenciones ──
  const fRet = ['111', '115'].map((m) => filaDelMes(cal, m, mes)).filter((f): f is FilaCalendario => !!f)
  let retValor: number | null = null
  let retNota = 'no presenta el 111 ni el 115'
  let retEstimado = false
  const estimadoRet: Record<string, number> = {}
  if (fRet.length) {
    let suma = 0
    let falta = false
    for (const f of fRet) {
      if (estaPresentada(f.declaracion?.estado)) { suma += (f.declaracion && conSigno(f.declaracion.resultado, f.declaracion.importe)) ?? 0; continue }
      const d = e.retenciones[`${f.ejercicio}|${f.periodo}`]
      if (d?.ok) { const r = Math.round(retenidoDe(d.datos, f.modelo) * 100) / 100; estimadoRet[f.modelo] = r; suma += r; retEstimado = true }
      else { falta = true; if (d && !d.ok) avisos.push(`Las retenciones del ${f.modelo} no se han podido leer: ${d.error}`) }
    }
    retValor = falta ? null : Math.round(suma * 100) / 100
    const plazos = [...new Set(fRet.map((f) => ddmm(f.presentacion)))]
    retNota = `${fRet.map((f) => f.modelo).join(' y ')} · ${fRet.every((f) => estaPresentada(f.declaracion?.estado)) ? 'presentado' : `hasta el ${plazos.join(' y ')}`}`
  }

  // ── Sociedades del año ──
  const presentaSociedades = modelos.has('200') || modelos.has('202')
  const res = e.resultadoAntesDeImpuestos
  const tramo = mes.slice(5, 7) === '01' ? 'enero' : `enero a ${MESES[Number(mes.slice(5, 7)) - 1]}`
  const soc: CifraImpuesto = !presentaSociedades
    ? { id: 'sociedades', titulo: 'Sociedades del año (estimado)', valor: null, nota: 'no presenta el 200' }
    : res <= 0
      ? { id: 'sociedades', titulo: 'Sociedades del año (estimado)', valor: 0, nota: `va en pérdidas: ${cifra(res)} de ${tramo}`,
          detalle: 'Con pérdidas no sale impuesto a pagar.' }
      : { id: 'sociedades', titulo: 'Sociedades del año (estimado)', valor: Math.round(res * TIPO_GENERAL_SOCIEDADES) / 100,
          nota: `el ${TIPO_GENERAL_SOCIEDADES} % de ${cifra(res)} (${tramo})`,
          detalle: `Al tipo general del ${TIPO_GENERAL_SOCIEDADES} %, sin ajustes ni bases negativas de otros años.` }

  // ── Pagos a cuenta hechos ──
  const pagos = presentados.filter((p) => p.modelo === '202' && p.ejercicio === y && estaPresentada(p.estado) && p.plazo <= fin)
    .sort((a, b) => a.plazo.localeCompare(b.plazo))
  const mesesPago = [...new Set(pagos.map((p) => MESES[Number(p.plazo.slice(5, 7)) - 1]))]
  const pagosNota = !presentaSociedades ? 'no presenta el 202'
    : pagos.length ? `202 de ${mesesPago.length > 1 ? `${mesesPago.slice(0, -1).join(', ')} y ${mesesPago[mesesPago.length - 1]}` : mesesPago[0]}`
    : `ningún 202 presentado en ${y}`
  const pagosValor = presentaSociedades ? Math.round(pagos.reduce((a, p) => a + Math.abs(p.importe ?? 0), 0) * 100) / 100 : null

  // ── La lista ──
  const hechos = presentados.filter((p) => estaPresentada(p.estado) && p.plazo <= fin)
  const ultimoPlazo = hechos.reduce<string | null>((a, p) => (!a || p.plazo > a ? p.plazo : a), null)
  const filas: FilaImpuesto[] = hechos.filter((p) => p.plazo === ultimoPlazo)
    .sort((a, b) => ORDEN(a.modelo) - ORDEN(b.modelo))
    .map((p) => ({
      clave: p.id, modelo: p.modelo, nombre: nombreModelo(p.modelo, p.nombre), periodo: periodoLista(p.ejercicio, p.periodo), estado: 'presentado',
      importe: conSigno(p.resultado, p.importe), estimado: false,
      cuando: p.presentada ? ddmmaaaa(p.presentada) : '', justificante: p.justificante_pdf,
    }))
  const yaEnLista = new Set(filas.map((f) => f.clave))
  for (const f of [...cal.filas].sort((a, b) => a.presentacion.localeCompare(b.presentacion) || ORDEN(a.modelo) - ORDEN(b.modelo))) {
    if (f.declaracion && yaEnLista.has(f.declaracion.id)) continue
    if (estaPresentada(f.declaracion?.estado)) continue
    const noHaceFalta = f.declaracion?.estado === 'not_required'
    let importe: number | null = null
    let estimado = false
    if (!noHaceFalta && f === f303 && ivaValor !== null) { importe = ivaValor; estimado = true }
    if (!noHaceFalta && fRet.includes(f) && estimadoRet[f.modelo] !== undefined) { importe = estimadoRet[f.modelo]; estimado = true }
    filas.push({
      clave: `${f.modelo}|${f.ejercicio}|${f.periodo}`, modelo: f.modelo, nombre: nombreModelo(f.modelo, f.nombre), periodo: periodoLista(f.ejercicio, f.periodo),
      estado: noHaceFalta ? 'no_hace_falta' : 'por_presentar', importe, estimado, cuando: `vence ${ddmm(f.presentacion)}`, justificante: null,
    })
  }

  return {
    cifras: [
      { id: 'iva', titulo: ivaTitulo, valor: ivaValor, nota: ivaNota, detalle: ivaDetalle },
      { id: 'retenciones', titulo: retEstimado ? 'Retenciones (estimado)' : 'Retenciones', valor: retValor, nota: retNota },
      soc,
      { id: 'pagos', titulo: 'Pagos a cuenta hechos', valor: pagosValor, nota: pagosNota },
    ],
    filas,
    avisos,
  }
}

const ORDEN_MODELOS = ['303', '130', '131', '111', '115', '202', '200', '390', '190', '180', '347', '349']
function ORDEN(m: string): number { const i = ORDEN_MODELOS.indexOf(m); return i < 0 ? ORDEN_MODELOS.length : i }

export const TEXTO_ESTADO: Record<FilaImpuesto['estado'], string> = { presentado: 'Presentado', por_presentar: 'Por presentar', no_hace_falta: 'No hace falta' }

/** El importe de la lista: «3.880,40», «4.210,00 (est.)», vacío sin importe. */
export function importeLista(f: Pick<FilaImpuesto, 'importe' | 'estimado'>): string {
  if (f.importe === null) return ''
  return `${cifra(f.importe)}${f.estimado ? ' (est.)' : ''}`
}
