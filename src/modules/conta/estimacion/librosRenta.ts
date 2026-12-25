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
import { computaPorGrupo, type Grupo, type Libro, type Trimestre } from './libro'
import { calcular130, rendimientoAnterior130, type Casillas, type Presentado } from './modelo130'
import { rendimientoRenta, type ResultadoRenta } from './renta'
import type { DatosEstimacion } from './useEstimacion'

/** Lo ya pagado de la renta del año: las retenciones de los libros y los 130. */
export interface PagosDelAnio {
  /** El pago fraccionado que presenta: sin poner, el 130; en módulos, el 131. */
  modelo?: '131'
  /** Lo retenido por sus clientes en el año (0599). Nunca negativo. */
  retenciones: number
  /** La suma de los 130 presentados que salieron a ingresar (0604). */
  pagado: number
  presentados: Trimestre[]
  /** Los trimestres del año sin 130 presentado en Sumied. */
  sinPresentar: Trimestre[]
  /** Lo que saldría a pagar en el 130 del 4T con los libros de hoy, si no está presentado; null si no hay ninguno del año presentado (puede que no tenga que presentarlo). */
  previsto4T: number | null
  /** Los trimestres ya cerrados cuyo 130 no está en Sumied y se ha sacado de los libros: es lo que tuvo que salir, no lo que consta pagado. */
  estimados: Trimestre[]
  /** Lo que salió a ingresar en esos, en total. */
  estimado: number
  /** Al menos el 70 % de lo facturado lleva retención: no está obligado al 130 (art. 109 del Reglamento del IRPF) y no se le supone ninguno. */
  casiTodoRetenido: boolean
}

export function pagosDelAnio(retenciones: number, presentados: readonly Presentado[], resultado4T: number, estimados: readonly Pick<Estimado130, 'trimestre' | 'casillas'>[] = [], casiTodoRetenido = false): PagosDelAnio {
  const t = ([1, 2, 3, 4] as Trimestre[])
  const si = t.filter((q) => presentados.some((p) => p.trimestre === q))
  const suma = (xs: readonly { casillas: Casillas }[]) => xs.reduce((s, p) => s + Math.max(0, p.casillas['19']), 0)
  return {
    retenciones: Math.max(0, retenciones),
    pagado: suma(presentados),
    presentados: si, sinPresentar: t.filter((q) => !si.includes(q)),
    previsto4T: (si.length || estimados.length) && !si.includes(4) && !estimados.some((x) => x.trimestre === 4) ? Math.max(0, resultado4T) : null,
    estimados: estimados.map((x) => x.trimestre), estimado: suma(estimados), casiTodoRetenido,
  }
}

export type Estimado130 = Presentado
const finDe = (anio: number, t: Trimestre) => `${anio}-${['03-31', '06-30', '09-30', '12-31'][t - 1]}`

/** Lo que computa un libro hasta un día, como la casilla 01 o 02 del 130, y lo retenido. */
export function acumuladoHasta(libro: Pick<Libro, 'anotaciones'>, grupos: readonly Grupo[], dia: string): { computable: number; retencion: number } {
  const cuenta = new Set(grupos.filter((g) => g.casilla130).map((g) => g.codigo))
  let computable = 0, retencion = 0
  for (const a of libro.anotaciones) {
    if (a.fecha > dia) continue
    retencion += a.retencion
    for (const c of computaPorGrupo(a)) if (c.grupo && cuenta.has(c.grupo)) computable += c.importe
    if (a.grupo && cuenta.has(a.grupo)) computable += a.suplido ?? 0
  }
  return { computable, retencion }
}

/** ¿Al menos el 70 % de lo facturado del año lleva retención? La ley mira el año anterior; a falta de él, el de los libros. */
export function casiTodoConRetencion(ingresos: Pick<Libro, 'anotaciones'>): boolean {
  let total = 0, con = 0
  for (const a of ingresos.anotaciones) { total += a.base; if (a.retencion > 0) con += a.base }
  return total > 0 && con >= total * 0.7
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
  const rendimientoAnterior = rendimientoAnterior130({
    anio, tecleado: d.ajustes.rendimientoAnterior, cuartoAnterior: presentadosDe(d.modsAnterior.modelos).find((p) => p.trimestre === 4) ?? null,
    inicios: e.actividades.map((x) => x.inicio ?? null),
  })?.importe ?? null
  const el130 = (trimestre: Trimestre, ingresosComputables: number, retenciones: number, gastosComputables: number, anteriores: readonly Presentado[]) => calcular130({
    regimen: e.regimen, ejercicio: anio, trimestre, ingresosComputables, retenciones, gastosComputables,
    amortizacionAnual: [...tecleada.values()].reduce((s, x) => s + x, 0), amortizacionFichas: amortizacionFichas(d.bienes, anio, trimestre, anioHoy),
    anteriores: [...anteriores], rendimientoAnterior,
  })
  // Los 130 que no están en Sumied (ERP10 no los da por su conexión) se sacan de los mismos libros, encadenados. Solo los trimestres ya cerrados.
  const casi = presentados.length === 0 && casiTodoConRetencion(d.libros.ingresos)
  const estimados: Estimado130[] = []
  if (!casi) for (const t of [1, 2, 3] as Trimestre[]) {
    if (presentados.some((p) => p.trimestre === t) || finDe(anio, t) >= hoy) continue
    const i = acumuladoHasta(d.libros.ingresos, d.gi, finDe(anio, t)), g = acumuladoHasta(d.libros.gastos, e.grupos, finDe(anio, t))
    estimados.push({ trimestre: t, casillas: el130(t, i.computable, i.retencion, g.computable, [...presentados, ...estimados]).casillas, origen: 'sumied', presentadoEl: '', presentadoEn: '' })
  }
  const r130 = el130(4, d.libros.ingresos.computable, d.libros.ingresos.totales.retencion, d.libros.gastos.computable, [...presentados, ...estimados])
  const renta = rendimientoRenta({
    regimen: e.regimen, ejercicio: anio, actividades: e.actividades, ingresos: d.libros.ingresos.anotaciones,
    gastos: [...d.libros.gastos.anotaciones, ...anotacionesAmortizacion(d.bienes, anio, [1, 2, 3, 4], anioHoy, porDefecto)],
    gruposIngresos: d.gi, gruposGastos: e.grupos, amortizacionTecleada: tecleada,
    del130: { ingresos: r130.casillas['01'], gastosSinDificil: r130.casillas['02'] - r130.desglose.dificil },
  })
  return { renta, pagos: pagosDelAnio(d.libros.ingresos.totales.retencion, presentados, r130.casillas['19'], estimados, casi) }
}

/** Por qué no se pasan a la declaración (REN2): lo que no cuadra con el 130 o tiene un aviso en rojo no se pasa. Null: se puede. */
export function porQueNoSePasa(r: ResultadoRenta, anio: number): string | null {
  if (r.actividades.length === 0) return `Sin ingresos ni gastos en ${anio}: no hay nada que pasar.`
  if (!r.cuadre130.cuadra) return 'No cuadra con el 130 del 4T: no se pasa a la declaración hasta que cuadre.'
  return r.avisos.some((x) => x.tono === 'mal') ? 'Hay avisos en rojo (actividad por asignar…): corrígelos antes de pasar.' : null
}
