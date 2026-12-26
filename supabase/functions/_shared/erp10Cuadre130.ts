// supabase/functions/_shared/erp10Cuadre130.ts
//
// CN3b (19/12) · EL 130 DEL CUADRE: una sola calculadora (`calcular130`, la de la pantalla) alimentada dos veces: con los documentos de
// Sumied (su libro) y con los de ERP10, en la forma corta del cuadre. PURO: sin red ni base. Lo prueba tests/conta/cuadre/erp10Cuadre130.test.ts.
//
// Del libro de cada lado salen tres números: lo que computa en ingresos (con los suplidos de las emitidas, CUA1), las retenciones de las
// emitidas y lo que computa en gastos. Todo se acumula desde el 1 de enero hasta el fin del trimestre, por la fecha del documento (la de
// ERP10; la de Sumied, la del 130: `fecha130` en las recibidas y otros gastos que lo saben). Los datos que no vienen de ERP10 (rendimiento
// anterior, amortización, personal, 130 presentados de los trimestres anteriores) se toman de Sumied en los dos lados.

import { baseDe, suplidoDe, suplidoFueraDeGrupos, type DiferenciaCuadre, type DocCuadre } from './erp10Cuadre.ts'
import { GRUPO_IVA_DEVENGADO, GRUPO_IVA_SOPORTADO } from './erp10EstimacionTraer.ts'
import { calcular130, CASILLAS_130, type Casillas, type Presentado } from './estimacion/modelo130.ts'
import { anotacionesExistencias, type Existencias } from './estimacion/existencias.ts'
import { amortizacionFichas, anotacionesPersonal, type Bien, type Personal } from './estimacion/bienes.ts'
import { limitesTrimestre, type Trimestre } from './estimacion/libro.ts'
import type { Regimen } from './estimacion/regimen.ts'
import { porcentaje130, type Referencia130 } from './estimacion/pagoFraccionado130.ts'

/** El catálogo de grupos: código → si computa para una casilla del 130 (casilla130 no vacía). */
export type CatalogoComputa = ReadonlyMap<string, boolean>

export interface Datos130 {
  regimen: Regimen
  ingresos: CatalogoComputa
  gastos: CatalogoComputa
  rendimientoAnterior: number | null
  /** La amortización tecleada del año, de las actividades sin fichas de bienes (céntimos). */
  amortizacionAnual: number
  bienes: readonly Bien[]
  /** El año en curso (Madrid): las fichas amortizan hasta él. */
  anioEnCurso: number
  personal: readonly Personal[]
  /** EXI1 · Las existencias del año (la variación va al libro el 31/12, en los dos lados). */
  existencias?: readonly Existencias[]
  /** Los 130 presentados del año (cualquier trimestre; se usan los anteriores al calculado). */
  presentados: readonly Presentado[]
  /** P27 · La Renta de dos años antes (cifra de negocios…): decide el 19 % o el 20 % de la casilla 04, como en la pantalla. */
  renta?: Referencia130 | null
  /** P27 · La llave de 2027 del RDL 43/2026. Sin poner: RDL_43_2026_CONVALIDADO (lo cambian las pruebas). */
  llave2027?: boolean
}

export interface Libro130 { ingresosComputables: number; retenciones: number; gastosComputables: number }

/** El documento partido por grupos: uno solo, o los de su reparto (GRP1). El suplido que no esté ya en un grupo (A1), al principal. */
function partes(d: DocCuadre): { grupo: string | null; base: number; suplido: number }[] {
  // COM1 · El I.V.A. que va al gasto, en su grupo (el 19), como ERP10; lo demás, como si no lo llevara.
  if (d.libro === 'recibida' && d.ivaGasto !== undefined) {
    const { ivaGasto, gasto, ...resto } = d
    const sinIva = (gasto ?? baseDe(d) + ivaGasto) - ivaGasto
    return [...partes(sinIva === baseDe(d) ? resto : { ...resto, gasto: sinIva }), { grupo: GRUPO_IVA_SOPORTADO, base: ivaGasto, suplido: 0 }]
  }
  // VEN1 · El I.V.A. de una venta que cuenta como ingreso, en su grupo (el 06), como ERP10.
  if (d.libro === 'emitida' && d.ivaIngreso !== undefined) {
    const { ivaIngreso, ...resto } = d
    return [...partes(resto), { grupo: GRUPO_IVA_DEVENGADO, base: ivaIngreso, suplido: 0 }]
  }
  if (d.grupos && d.grupos.length > 1) {
    const fuera = d.suplidoNoComputa ? 0 : suplidoFueraDeGrupos(d)
    return d.grupos.map((g) => ({ grupo: g.grupo, base: g.importe, suplido: g.grupo === d.grupo ? fuera : 0 }))
  }
  // REQ3 · Una recibida cuenta lo que va al gasto (ImporteGasto de ERP10) si no es su base, como ERP10.
  return [{ grupo: d.grupo, base: d.libro === 'recibida' && d.gasto !== undefined ? d.gasto : baseDe(d), suplido: d.suplidoNoComputa ? 0 : suplidoDe(d) }]
}

/** Lo que cuenta de un lado: ingresos (emitidas y otros ingresos) y gastos (recibidas y otros gastos) del trimestre, acumulado desde el 1 de enero. */
export function libro130(docs: readonly DocCuadre[], d: Datos130, ejercicio: number, trimestre: Trimestre): Libro130 {
  const { desde, hasta } = limitesTrimestre(ejercicio, trimestre, 'acumulado')
  const dentro = (x: DocCuadre) => { const f = x.fecha130 ?? x.fecha; return !!f && f >= desde && f <= hasta }
  let ing = 0, ret = 0, gas = 0
  for (const x of docs) {
    if (!dentro(x)) continue
    if (x.libro === 'emitida' || x.libro === 'otro_ingreso') {
      for (const p of partes(x)) if (p.grupo && d.ingresos.get(p.grupo)) ing += p.base + p.suplido
      if (x.libro === 'emitida') ret += x.retencion?.cuota ?? 0
    } else {
      for (const p of partes(x)) if (p.grupo && d.gastos.get(p.grupo)) gas += p.base
    }
  }
  // El personal del mes (018) es gasto del libro en los dos lados (se toma de Sumied).
  for (const a of anotacionesPersonal(d.personal, desde, hasta)) if (a.grupo && d.gastos.get(a.grupo)) gas += a.base
  // EXI1 · La variación de existencias (31/12): gasto si bajan, ingreso si suben.
  for (const a of anotacionesExistencias(d.existencias ?? [], 'gastos', desde, hasta)) if (a.grupo && d.gastos.get(a.grupo)) gas += a.base
  for (const a of anotacionesExistencias(d.existencias ?? [], 'ingresos', desde, hasta)) if (a.grupo && d.ingresos.get(a.grupo)) ing += a.base
  return { ingresosComputables: ing, retenciones: ret, gastosComputables: gas }
}

/** Las casillas del 130 de un trimestre con los documentos de un lado. */
export function casillas130De(docs: readonly DocCuadre[], d: Datos130, ejercicio: number, trimestre: Trimestre): Casillas {
  const l = libro130(docs, d, ejercicio, trimestre)
  return calcular130({
    regimen: d.regimen, ejercicio, trimestre, ingresosComputables: l.ingresosComputables, retenciones: l.retenciones, gastosComputables: l.gastosComputables,
    amortizacionAnual: d.amortizacionAnual, amortizacionFichas: amortizacionFichas(d.bienes, ejercicio, trimestre, d.anioEnCurso),
    anteriores: d.presentados.filter((p) => p.trimestre < trimestre), rendimientoAnterior: d.rendimientoAnterior,
    porcentajePago: porcentaje130(ejercicio, d.renta ?? null, d.llave2027).porcentaje,
  }).casillas
}

/** Casilla a casilla: las que difieren entre Sumied y ERP10, como diferencias de nivel 2 (céntimos). */
export function compararCasillas(libro: 'modelo303' | 'modelo130', ejercicio: number, trimestre: number, sumied: Readonly<Record<string, number>>, erp10: Readonly<Record<string, number>>): DiferenciaCuadre[] {
  const out: DiferenciaCuadre[] = []
  const claves = [...new Set([...Object.keys(sumied), ...Object.keys(erp10)])].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
  for (const k of claves) {
    const a = sumied[k] ?? 0, b = erp10[k] ?? 0
    if (a === b) continue
    out.push({
      clave: `${libro}|${ejercicio}|T${trimestre}|${k}`, nivel: 2, libro, ejercicio, actividad: null, numero: null, campo: k,
      valor_sumied: String(a), valor_erp10: String(b), diferencia: a - b, trimestre, origen: null, doc_id: null,
    })
  }
  return out
}

export { CASILLAS_130 }
