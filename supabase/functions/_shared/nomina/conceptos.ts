// NOM1b · Los conceptos de la nómina del día que se calcula y el importe de cada uno.
// Puro: recibe las filas de lab_concepto_en(fecha) y los datos de la persona, y no lee nada.
//
// Cada concepto: su valor de un mes entero (la fórmula o, si no tiene, el importe), repartido por días u horas si toca, y redondeado una sola vez.
// Una fórmula que nombra a otro concepto coge el del mes entero, para no repartir dos veces.
// Si falta algo, ese concepto no se calcula y dice qué falta: nunca cero.

import { calcularFormula, DatoMalo, escribirCentimos, escribirNumero, Fraccion, leerFormula, type Datos, type Formula } from './formulas.ts'

export type Clase = 'salarial' | 'no_salarial' | 'prestacion' | 'indemnizacion' | 'especie' | 'deduccion'
/** exceso: solo lo que pasa del límite exento. prorrata: no el mes que se paga, porque ya cotiza repartido entre los doce. */
export type Cotiza = 'si' | 'no' | 'exceso' | 'prorrata'

/** Una fila de lab_concepto_en, tal cual. */
export interface FilaConcepto {
  codigo: string
  propio: boolean
  padre: string | null
  padre_base: boolean | null
  desde: string
  nombre: string
  clase: Clase
  cotiza_cc: Cotiza
  cotiza_at: Cotiza
  /** atrasos: los de años anteriores, que llevan su retención fija (lab_regla, retencion_atrasos) y no la de la persona. */
  tributa: 'si' | 'no' | 'exceso' | 'atrasos'
  exento_clave: string | null
  exento_ambito: Record<string, string | number | boolean> | null
  exento_por: 'dia' | 'unidad' | 'persona_anio' | 'indemnizacion_legal' | null
  hora_extra: 'resto' | 'fuerza_mayor' | null
  /** doce_anteriores: lo que cotiza se reparte entre los doce meses anteriores. */
  liquidacion: 'mes' | 'tramitacion' | 'atrasos' | 'vacaciones' | 'doce_anteriores'
  en_extra: boolean
  en_vacaciones: boolean
  en_it: boolean
  proporcional: 'dias' | 'horas' | 'nada'
  formula: string | null
  cra: string | null
  cuenta: string | null
  orden: number
  norma: string | null
  nota: string | null
  por_revisar: boolean
}

/** Lo que se sabe de un concepto en este mes. Los importes, en céntimos; lo demás, un número o un texto con punto decimal.
 *  Un concepto puede venir varias veces si cada una trae sus unidades: tres dietas a 30 € y una a 20 €. */
export interface Entrada {
  codigo: string
  importe?: number
  /** La parte de la jornada, si el importe es el de jornada completa (el de una tabla). Así se redondea una sola vez. */
  jornada?: number | string
  precio?: number
  unidades?: number | string
}
/** Lo que vale para todos los conceptos de la persona en este tramo del mes. */
export interface DatosDelMes {
  dias?: number | string
  dias_mes?: number | string
  horas?: number | string
  horas_mes?: number | string
  coeficiente?: number | string
  antiguedad?: number | string
}

/** El importe, en céntimos y siempre en positivo: es la clase la que dice que un descuento se resta.
 *  `exacto`, sin redondear: un mes en varios tramos se suma con él y se redondea una vez (1.000 € en tres tramos de 10 días no son 999,99).
 *  `unidades`, para el límite exento de cada día o de cada kilómetro. `entrada`, de qué entrada sale. */
export interface Linea { codigo: string; nombre: string; concepto: FilaConcepto; centimos: number; exacto: Fraccion; unidades: Fraccion | null; cuenta: string; entrada: number }
export interface NoCalculado { codigo: string; nombre: string; faltan: string[] }
export interface Calculo {
  lineas: Linea[]
  /** Con algo aquí, la nómina no se calcula. */
  noCalculados: NoCalculado[]
  /** Los usados que nadie ha revisado: la nómina sale «Provisional». */
  porRevisar: FilaConcepto[]
}

const IMPORTE_FIJO = 'unidades * precio'
type Valor = { v: Fraccion; cuenta: string; factor: boolean } | { faltan: string[] }

/** Un dato que no se puede manejar deja sin calcular ese concepto, no la nómina entera sin explicación. */
function intentar<T extends object | number>(f: () => T): T | { faltan: string[] } {
  try { return f() } catch (e) {
    if (e instanceof DatoMalo) return { faltan: [e.message] }
    throw e
  }
}

export function calcularConceptos(filas: readonly FilaConcepto[], entradas: readonly Entrada[], mes: DatosDelMes): Calculo {
  const conceptos = new Map<string, FilaConcepto>()
  for (const f of filas) {
    if (conceptos.has(f.codigo)) throw new Error(`El concepto «${f.codigo}» viene dos veces.`)
    conceptos.set(f.codigo, f)
  }
  const entradasDe = new Map<string, Entrada[]>()
  for (const e of entradas) entradasDe.set(e.codigo, [...(entradasDe.get(e.codigo) ?? []), e])
  const delMes: Datos = {}
  const mesLeido = intentar(() => {
    for (const k of ['dias', 'dias_mes', 'horas', 'horas_mes', 'coeficiente', 'antiguedad'] as const) {
      const v = mes[k]
      if (v !== undefined) delMes[k] = Fraccion.leer(v)
    }
    return delMes
  })
  const formulas = new Map<string, Formula>()
  const hechos = new Map<string, Valor[]>()
  const abiertos = new Set<string>()

  /** Lo que vale cada entrada del concepto en un mes entero, sin repartir y sin redondear. Sin entradas, lo que diga su fórmula. */
  const valores = (codigo: string): Valor[] => {
    const hecho = hechos.get(codigo)
    if (hecho) return hecho
    const c = conceptos.get(codigo)
    const suyas = entradasDe.get(codigo) ?? [undefined]
    const todas = (falta: string): Valor[] => suyas.map(() => ({ faltan: [falta] }))
    if (!c) return todas(`El concepto «${codigo}» no existe ese día, o no se ha dicho qué es.`)
    // Al guardar ya se comprueba que no haya ciclos; aquí, por si las filas no vienen de ahí.
    if (abiertos.has(codigo)) return todas(`La fórmula de «${c.nombre}» acaba necesitándose a sí misma.`)
    if ('faltan' in mesLeido) return todas(mesLeido.faltan[0])
    abiertos.add(codigo)
    const v = suyas.length > 1 && suyas.some((e) => e?.unidades === undefined) ? todas(`«${c.nombre}» viene ${suyas.length} veces y no todas dicen cuántas unidades son.`)
      : suyas.map((e) => intentar(() => calcular(c, e)))
    abiertos.delete(codigo)
    hechos.set(codigo, v)
    return v
  }
  /** El concepto entero, para las fórmulas que lo nombran. */
  const mesEntero = (codigo: string): Fraccion | string[] => {
    let suma = Fraccion.de(0n)
    for (const v of valores(codigo)) {
      if ('faltan' in v) return v.faltan
      suma = suma.mas(v.v)
    }
    return suma
  }
  const calcular = (c: FilaConcepto, e: Entrada | undefined): Valor => {
    const datos: Datos = { ...delMes }
    if (e?.importe !== undefined) datos.importe = e.jornada === undefined ? Fraccion.centimos(e.importe) : Fraccion.centimos(e.importe).por(Fraccion.leer(e.jornada))
    if (e?.precio !== undefined) datos.precio = Fraccion.centimos(e.precio)
    if (e?.unidades !== undefined) datos.unidades = Fraccion.leer(e.unidades)
    if (datos.importe && datos.precio && datos.unidades && datos.unidades.por(datos.precio).aCentimos() !== e?.importe) {
      return { faltan: [`El importe de «${c.nombre}» no es el de sus unidades por su precio.`] }
    }
    if (!datos.unidades && (c.exento_por === 'dia' || c.exento_por === 'unidad') && [c.cotiza_cc, c.cotiza_at, c.tributa].includes('exceso')) {
      return { faltan: [`Falta de cuántos ${c.exento_por === 'dia' ? 'días' : 'kilómetros'} es «${c.nombre}»: sin eso no se sabe lo que está exento.`] }
    }
    // Un importe ya cerrado (el total de unas horas, lo que manda un juzgado) vale sin fórmula si no viene su precio.
    if (c.formula === null || (c.formula === IMPORTE_FIJO && datos.importe && !datos.precio)) {
      if (!datos.importe) return { faltan: [`Falta el importe de «${c.nombre}».`] }
      const suyo = e?.jornada === undefined ? '' : ` × ${escribirNumero(Fraccion.leer(e.jornada))}`
      return { v: datos.importe, cuenta: `${escribirCentimos(e?.importe ?? 0)}${suyo}`, factor: true }
    }
    let f = formulas.get(c.codigo)
    if (!f) {
      const leida = leerFormula(c.formula)
      if (!leida.ok) return { faltan: [`La fórmula de «${c.nombre}» está mal: ${leida.error}`] }
      f = leida.formula
      formulas.set(c.codigo, f)
    }
    const deOtros: string[] = []
    const r = calcularFormula(f, {
      datos,
      hay: (otro) => entradasDe.has(otro),
      concepto: (otro) => {
        const v = mesEntero(otro)
        if (Array.isArray(v)) { deOtros.push(...v); return null }
        return v
      },
    })
    if (!r.ok) return { faltan: [...new Set(deOtros.length ? [...deOtros, ...r.faltan.filter((x) => !x.startsWith('Falta lo que vale'))] : r.faltan)] }
    return { v: r.valor, cuenta: r.cuenta, factor: r.factor }
  }
  const repartir = (c: FilaConcepto, v: { v: Fraccion; cuenta: string; factor: boolean }): Valor => {
    if (c.proporcional === 'nada') return v
    const [hay, total, faltaHay, faltaTotal] = c.proporcional === 'dias'
      ? [delMes.dias, delMes.dias_mes, 'Faltan los días.', 'Faltan los días del mes.'] : [delMes.horas, delMes.horas_mes, 'Faltan las horas.', 'Faltan las horas del mes.']
    if (!hay || !total) return { faltan: [...(hay ? [] : [faltaHay]), ...(total ? [] : [faltaTotal])] }
    if (total.comparar(Fraccion.de(0n)) <= 0 || hay.comparar(total) > 0 || hay.n < 0n) return { faltan: ['Los días o las horas no cuadran con los del mes.'] }
    if (hay.comparar(total) === 0) return v
    return { v: v.v.por(hay).entre(total), cuenta: `${v.factor ? v.cuenta : `(${v.cuenta})`} × ${escribirNumero(hay)} / ${escribirNumero(total)}`, factor: true }
  }

  const lineas: Linea[] = [], noCalculados: NoCalculado[] = []
  const vistas = new Map<string, number>()
  entradas.forEach((e, entrada) => {
    const c = conceptos.get(e.codigo), cual = vistas.get(e.codigo) ?? 0
    vistas.set(e.codigo, cual + 1)
    const entero = valores(e.codigo)[cual]
    const linea = intentar((): Linea | { faltan: string[] } => {
      if (!c || 'faltan' in entero) return { faltan: 'faltan' in entero ? entero.faltan : [] }
      const v = repartir(c, entero)
      if ('faltan' in v) return v
      const centimos = v.v.aCentimos()
      if (centimos < 0 && c.clase === 'deduccion') return { faltan: ['Un descuento se escribe en positivo.'] }
      return { codigo: c.codigo, nombre: c.nombre, concepto: c, centimos, exacto: v.v, unidades: e.unidades === undefined ? null : Fraccion.leer(e.unidades), cuenta: v.cuenta, entrada }
    })
    if ('faltan' in linea) noCalculados.push({ codigo: e.codigo, nombre: c?.nombre ?? e.codigo, faltan: linea.faltan })
    else lineas.push(linea)
  })
  lineas.sort((a, b) => a.concepto.orden - b.concepto.orden || (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : a.entrada - b.entrada))
  // También los que solo se nombran en una fórmula: si uno está sin revisar, el resultado también.
  const usados = [...hechos.keys()].map((k) => conceptos.get(k)).filter((c): c is FilaConcepto => c !== undefined)
  return { lineas, noCalculados, porRevisar: usados.filter((c) => c.por_revisar) }
}

/** El caso con el que se enseña el resultado al escribir una fórmula: media quincena de un mes de 30 días a media jornada. */
export const CASO_DE_EJEMPLO = {
  importe: 120000, precio: 1250, unidades: 8, dias: 15, dias_mes: 30, horas: 80, horas_mes: 160, coeficiente: '0.5', antiguedad: 7, concepto: 120000,
} as const

export type Prueba = { ok: true; centimos: number; cuenta: string; usa: string[] } | { ok: false; error: string; en: number | null }
/** Para la pantalla, al escribir: la fórmula sola, con el caso de ejemplo. Los conceptos que nombra valen lo que se diga, o lo del ejemplo. */
export function probarFormula(texto: string, conceptos: Readonly<Record<string, number>> = {}): Prueba {
  const l = leerFormula(texto)
  if (!l.ok) return { ok: false, error: l.error, en: l.en }
  const e = CASO_DE_EJEMPLO
  const r = calcularFormula(l.formula, {
    datos: {
      importe: Fraccion.centimos(e.importe), precio: Fraccion.centimos(e.precio), unidades: Fraccion.leer(e.unidades), dias: Fraccion.leer(e.dias), dias_mes: Fraccion.leer(e.dias_mes),
      horas: Fraccion.leer(e.horas), horas_mes: Fraccion.leer(e.horas_mes), coeficiente: Fraccion.leer(e.coeficiente), antiguedad: Fraccion.leer(e.antiguedad),
    },
    concepto: (c) => Fraccion.centimos(conceptos[c] ?? e.concepto),
  })
  if (!r.ok) return { ok: false, error: r.faltan.join(' '), en: null }
  const centimos = intentar(() => r.valor.aCentimos())
  return typeof centimos === 'number' ? { ok: true, centimos, cuenta: r.cuenta, usa: l.formula.conceptos } : { ok: false, error: centimos.faltan.join(' '), en: null }
}
