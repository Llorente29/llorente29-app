// src/modules/conta/estimacion/librosRenta.ts
//
// REN4 (24/12) · Lo que la Renta saca de los libros de una empresa en estimación directa, en un solo sitio: lo usan «Rendimiento para la
// Renta» (REN1, una empresa) y «Preparar pre-rentas» (todas de una vez). Además del rendimiento, las retenciones que le han hecho sus
// clientes (la casilla 06 del 130 del 4T) y lo pagado con cada 130.
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { leerBienes } from '@/modules/conta/services/bienesService'
import { leerActividades, leerGrupos, leerReglas, leerRegimen } from '@/modules/conta/services/estimacionService'
import { leerAjustes130, leerLibros130, leerModelos, presentadosDe } from '@/modules/conta/services/modelo130Service'
import { amortizacionFichas, anotacionesAmortizacion } from './bienes'
import type { Trimestre } from './libro'
import { calcular130, rendimientoAnterior130, type Presentado } from './modelo130'
import { rendimientoRenta, type ResultadoRenta } from './renta'
import type { DatosEstimacion } from './useEstimacion'

/** Lo ya pagado de la renta del año: las retenciones de los libros y los 130. */
export interface PagosDelAnio {
  /** Lo retenido por sus clientes en el año (0599). Nunca negativo. */
  retenciones: number
  /** La suma de los 130 presentados que salieron a ingresar (0604). */
  pagado: number
  presentados: Trimestre[]
  /** Los trimestres del año sin 130 presentado en Sumied. */
  sinPresentar: Trimestre[]
  /** Lo que saldría a pagar en el 130 del 4T con los libros de hoy, si no está presentado; null si no hay ninguno del año presentado (puede que no tenga que presentarlo). */
  previsto4T: number | null
}

export function pagosDelAnio(retenciones: number, presentados: readonly Presentado[], resultado4T: number): PagosDelAnio {
  const t = ([1, 2, 3, 4] as Trimestre[])
  const si = t.filter((q) => presentados.some((p) => p.trimestre === q))
  return {
    retenciones: Math.max(0, retenciones),
    pagado: presentados.reduce((s, p) => s + Math.max(0, p.casillas['19']), 0),
    presentados: si, sinPresentar: t.filter((q) => !si.includes(q)),
    previsto4T: si.length && !si.includes(4) ? Math.max(0, resultado4T) : null,
  }
}

export async function leerDatosEstimacion(accountId: string, companyId: string): Promise<DatosEstimacion> {
  const [regimen, actividades, grupos] = await Promise.all([leerRegimen(accountId, companyId), leerActividades(accountId, companyId), leerGrupos('gastos')])
  return { regimen, actividades, reglas: await leerReglas(accountId, companyId, actividades), grupos }
}

export async function leerLibrosRenta(a: string, c: string, anio: number, e: DatosEstimacion) {
  const [mods, modsAnterior, ajustes, gi, bienes] = await Promise.all([leerModelos(a, c, anio), leerModelos(a, c, anio - 1), leerAjustes130(a, c, anio), leerGrupos('ingresos'), leerBienes(a, c)])
  const libros = await leerLibros130({ accountId: a, companyId: c, ejercicio: anio, trimestre: 4, presentados: mods.modelos, presentadosAnterior: modsAnterior.modelos,
    actividades: e.actividades, reglas: e.reglas, gruposIngresos: gi, gruposGastos: e.grupos })
  return { mods, modsAnterior, ajustes, libros, gi, bienes: bienes.bienes }
}
export type LibrosRenta = Awaited<ReturnType<typeof leerLibrosRenta>>

/** El rendimiento y los pagos, de lo leído. Lanza si el régimen no es estimación directa. */
export function calcularLibrosRenta(e: DatosEstimacion, d: LibrosRenta, anio: number, hoy: string = hoyEnMadrid()): { renta: ResultadoRenta; pagos: PagosDelAnio } {
  const anioHoy = Number(hoy.slice(0, 4))
  // Como el 130: una actividad con fichas de bienes amortiza por sus fichas; sin fichas, la tecleada en su ficha.
  const porDefecto = e.reglas.actividadPorDefecto?.id ?? null
  const conFichas = new Set(d.bienes.map((b) => b.actividadId ?? porDefecto))
  const tecleada = new Map(e.actividades.filter((x) => !conFichas.has(x.id)).map((x) => [x.id, d.ajustes.amortizaciones.get(x.id) ?? 0] as [string, number]))
  const presentados = presentadosDe(d.mods.modelos)
  const r130 = calcular130({
    regimen: e.regimen, ejercicio: anio, trimestre: 4, ingresosComputables: d.libros.ingresos.computable, retenciones: d.libros.ingresos.totales.retencion,
    gastosComputables: d.libros.gastos.computable, amortizacionAnual: [...tecleada.values()].reduce((s, x) => s + x, 0),
    amortizacionFichas: amortizacionFichas(d.bienes, anio, 4, anioHoy), anteriores: presentados,
    rendimientoAnterior: rendimientoAnterior130({
      anio, tecleado: d.ajustes.rendimientoAnterior, cuartoAnterior: presentadosDe(d.modsAnterior.modelos).find((p) => p.trimestre === 4) ?? null,
      inicios: e.actividades.map((x) => x.inicio ?? null),
    })?.importe ?? null,
  })
  const renta = rendimientoRenta({
    regimen: e.regimen, ejercicio: anio, actividades: e.actividades, ingresos: d.libros.ingresos.anotaciones,
    gastos: [...d.libros.gastos.anotaciones, ...anotacionesAmortizacion(d.bienes, anio, [1, 2, 3, 4], anioHoy, porDefecto)],
    gruposIngresos: d.gi, gruposGastos: e.grupos, amortizacionTecleada: tecleada,
    del130: { ingresos: r130.casillas['01'], gastosSinDificil: r130.casillas['02'] - r130.desglose.dificil },
  })
  return { renta, pagos: pagosDelAnio(d.libros.ingresos.totales.retencion, presentados, r130.casillas['19']) }
}

/** Por qué no se pasan a la declaración (REN2): lo que no cuadra con el 130 o tiene un aviso en rojo no se pasa. Null: se puede. */
export function porQueNoSePasa(r: ResultadoRenta, anio: number): string | null {
  if (r.actividades.length === 0) return `Sin ingresos ni gastos en ${anio}: no hay nada que pasar.`
  if (!r.cuadre130.cuadra) return 'No cuadra con el 130 del 4T: no se pasa a la declaración hasta que cuadre.'
  return r.avisos.some((x) => x.tono === 'mal') ? 'Hay avisos en rojo (actividad por asignar…): corrígelos antes de pasar.' : null
}
