// src/modules/conta/lib/analiticaMeses.ts
//
// E6an · Lo que pinta la pestaña «Analítica» de Listados › Analítica › Análisis (maqueta E6: estado 6, «Resultados por
// local», y el estado 7 para la lectura y los meses). Núcleo puro: tipos, paso del JSON de la base a los nombres del
// cliente, las cuentas de cada columna y las frases que interpretan. Aquí no se lee ni se pinta nada; se prueba sin React
// (tests/unit/modules/conta/e6an/analitica.test.ts).
//
// De dónde sale cada cosa:
//   · Por local y por marca: conta_analitica_meses (migración 20261216T0410; solo lee): los 24 meses hasta el mes, con
//     ingresos, materia prima, personal, alquiler, comisiones (623), otros gastos y resultado de cada local o marca, lo
//     común y lo sin asignar aparte. Los mismos apuntes que conta_informe_cliente: el total del mes es su resultado.
//   · Por plataforma: conta_informe_plataformas (E6pdf, #1057), mes a mes: comisión y promociones de cada plataforma.
//     Catcher y la demás 623 que no es de una plataforma van aparte (Julio, 08/12: Catcher es REPARTO, no plataforma).
//
// Lo que la base no da no se inventa: las ventas por plataforma (la contabilidad las lleva por marca) y los gastos por
// marca (las facturas no llevan marca) salen como lo que son, con su porqué en pantalla.

import { cifra, mesCorto, nombreMes, pct, REFERENCIAS_POR_DEFECTO, type Referencia } from './analisis'
import type { InformePlataformas } from './informePlataformas'
import { UMBRALES } from '@/modules/conta/analisis/umbrales'

// ── Los datos ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export type EjeAnalitica = 'local' | 'marca'
export type TipoFila = 'asignado' | 'comun' | 'comun_sin_repartir' | 'sin_asignar'

export interface Partidas { ingresos: number; materiaPrima: number; personal: number; alquiler: number; comisiones: number; otros: number; resultado: number }
export interface FilaMes extends Partidas { eje: EjeAnalitica; id: string | null; tipo: TipoFila; nombre: string; mes: string }

export interface AnaliticaMeses {
  /** «2026-10». */
  mes: string
  /** El primer mes de la ventana de 24 («2024-11»). */
  desde: string
  comunSeReparte: boolean
  /** El primer mes de la ventana con algún apunte con local (o con marca); null si ninguno. */
  primerMesConLocal: string | null
  primerMesConMarca: string | null
  filas: FilaMes[]
}

type J = Record<string, unknown>
const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v))
const t = (v: unknown): string | null => (v === null || v === undefined ? null : String(v))

export function aAnaliticaMeses(json: unknown): AnaliticaMeses {
  const j = (json && typeof json === 'object' ? json : {}) as J
  const filas = (Array.isArray(j.filas) ? (j.filas as J[]) : []).map((f): FilaMes => ({
    eje: f.eje === 'marca' ? 'marca' : 'local', id: t(f.id), tipo: String(f.tipo) as TipoFila, nombre: String(f.nombre ?? ''), mes: String(f.mes),
    ingresos: n(f.ingresos), materiaPrima: n(f.materia_prima), personal: n(f.personal), alquiler: n(f.alquiler), comisiones: n(f.comisiones),
    otros: n(f.otros), resultado: n(f.resultado),
  }))
  return {
    mes: String(j.mes), desde: String(j.desde), comunSeReparte: j.comun_se_reparte === true,
    primerMesConLocal: t(j.primer_mes_con_local), primerMesConMarca: t(j.primer_mes_con_marca), filas,
  }
}

// ── Meses ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function sumarMeses(mes: string, k: number): string {
  const x = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + k
  return `${Math.floor(x / 12)}-${String((x % 12) + 1).padStart(2, '0')}`
}
/** Los 12 meses que acaban en `mes`, del más viejo al más nuevo. */
export const doceMeses = (mes: string): string[] => Array.from({ length: 12 }, (_, i) => sumarMeses(mes, i - 11))
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «2026-09» → «septiembre». */
export const soloMes = (mes: string): string => MESES[Number(mes.slice(5, 7)) - 1]

// ── Las columnas ──────────────────────────────────────────────────────────────────────────────────────────────────────

export const CERO: Partidas = Object.freeze({ ingresos: 0, materiaPrima: 0, personal: 0, alquiler: 0, comisiones: 0, otros: 0, resultado: 0 })
const CLAVES: readonly (keyof Partidas)[] = ['ingresos', 'materiaPrima', 'personal', 'alquiler', 'comisiones', 'otros', 'resultado']
const r2 = (x: number) => Math.round(x * 100) / 100
export function sumar(fs: readonly Partidas[]): Partidas {
  const s = { ...CERO }
  for (const f of fs) for (const k of CLAVES) s[k] += f[k]
  for (const k of CLAVES) s[k] = r2(s[k])
  return s
}
export const gastos = (p: Partidas): number => r2(p.materiaPrima + p.personal + p.alquiler + p.comisiones + p.otros)
const hay = (p: Partidas) => Math.round(p.ingresos * 100) !== 0 || Math.round(gastos(p) * 100) !== 0

export type TipoColumna = TipoFila | 'total'
export interface Columna {
  clave: string; nombre: string; tipo: TipoColumna
  mes: Partidas
  /** El mes anterior y el mismo mes del año pasado (CERO si no tuvo nada). */
  anterior: Partidas; anioPasado: Partidas
  /** Los 12 meses que acaban en el mes (CERO los que no tuvo nada). */
  serie: { mes: string; p: Partidas }[]
}

/** Cómo se llama cada fila que no es un local o una marca (Julio, 08/12: «Común (sin repartir entre locales)»). */
export function nombreDeTipo(tipo: TipoFila, eje: EjeAnalitica, local: string, marca: string): string | null {
  if (tipo === 'comun') return 'Común (repartido con la regla)'
  if (tipo === 'comun_sin_repartir') return `Común (sin repartir entre ${plural(local)})`
  if (tipo === 'sin_asignar') return eje === 'marca' ? `Sin ${marca.toLowerCase()}` : 'Sin asignar'
  return null
}
export const plural = (s: string): string => { const x = s.toLowerCase(); return /[aeiouáéíóú]$/.test(x) ? `${x}s` : `${x}es` }

/**
 * Las columnas de un eje: un local (o marca) por cada uno con algo en los 12 meses, de más a menos ingresos del mes; lo
 * común; lo sin asignar; y el total. Cada una con su mes, el anterior, el del año pasado y sus 12 meses.
 */
export function columnas(a: AnaliticaMeses, eje: EjeAnalitica, nombres: { local: string; marca: string } = { local: 'Local', marca: 'Marca' }): Columna[] {
  const filas = a.filas.filter((f) => f.eje === eje)
  const doce = doceMeses(a.mes)
  const enDoce = new Set(doce)
  const anterior = sumarMeses(a.mes, -1), anioPasado = sumarMeses(a.mes, -12)
  const grupos = new Map<string, { nombre: string; tipo: TipoFila; filas: FilaMes[] }>()
  for (const f of filas) {
    const clave = f.tipo === 'asignado' ? (f.id ?? f.nombre) : f.tipo
    const g = grupos.get(clave) ?? { nombre: f.tipo === 'asignado' ? f.nombre : (nombreDeTipo(f.tipo, eje, nombres.local, nombres.marca) ?? f.nombre), tipo: f.tipo, filas: [] }
    g.filas.push(f); grupos.set(clave, g)
  }
  const deMes = (fs: readonly FilaMes[], m: string) => sumar(fs.filter((f) => f.mes === m))
  const col = (clave: string, nombre: string, tipo: TipoColumna, fs: readonly FilaMes[]): Columna => ({
    clave, nombre, tipo, mes: deMes(fs, a.mes), anterior: deMes(fs, anterior), anioPasado: deMes(fs, anioPasado),
    serie: doce.map((m) => ({ mes: m, p: deMes(fs, m) })),
  })
  const orden: Record<TipoFila, number> = { asignado: 0, comun: 1, comun_sin_repartir: 2, sin_asignar: 3 }
  const cols = [...grupos.entries()]
    .filter(([, g]) => g.filas.some((f) => enDoce.has(f.mes) && hay(f)))
    .map(([clave, g]) => col(clave, g.nombre, g.tipo, g.filas))
    .sort((x, y) => orden[x.tipo as TipoFila] - orden[y.tipo as TipoFila] || y.mes.ingresos - x.mes.ingresos || x.nombre.localeCompare(y.nombre, 'es'))
  cols.push(col('total', 'Total', 'total', filas))
  return cols
}

/** Las que salen en la tabla del mes: las que tienen algo en el mes, y el total. */
export const columnasDelMes = (cols: readonly Columna[]): Columna[] => cols.filter((c) => c.tipo === 'total' || hay(c.mes))

// ── Porcentajes y variaciones ─────────────────────────────────────────────────────────────────────────────────────────

/** % de `parte` sobre `todo` (null si `todo` no es positivo). */
export const sobre = (parte: number, todo: number): number | null => (todo > 0 ? (parte / todo) * 100 : null)

/** El margen de una columna: el resultado sobre sus ingresos (null sin ingresos). */
export const margen = (p: Partidas): number | null => sobre(p.resultado, p.ingresos)

/** «+1.234,56 €» / «−87,00 €» (la diferencia, con signo). */
export const conSigno = (x: number): string => `${x > 0 ? '+' : ''}${cifra(x)} €`

// ── La cuenta de resultados por columna (el estado 6 de la maqueta) ───────────────────────────────────────────────────

export interface FilaCuenta {
  id: keyof Partidas | 'margen' | 'peso'
  texto: string
  /** Lo que se ve en cada columna: un importe (con su signo: los gastos, en negativo) o un % (margen y peso). */
  valores: (number | null)[]
  clase: 'ingreso' | 'gasto' | 'resultado' | 'pct'
  referencia: Referencia | null
}

export function filasCuenta(cols: readonly Columna[]): FilaCuenta[] {
  const total = cols.find((c) => c.tipo === 'total')?.mes ?? CERO
  const R = REFERENCIAS_POR_DEFECTO
  const g = (id: keyof Partidas, texto: string, ref: Referencia | null = null): FilaCuenta => ({ id, texto, clase: 'gasto', referencia: ref, valores: cols.map((c) => -c.mes[id]) })
  return [
    { id: 'ingresos', texto: 'Ingresos', clase: 'ingreso', referencia: null, valores: cols.map((c) => c.mes.ingresos) },
    g('materiaPrima', 'Materia prima (60 y 61)', R.materiaPrima),
    g('personal', 'Personal (64)', R.personal),
    g('alquiler', 'Alquiler (621)', R.alquiler),
    g('comisiones', 'Plataformas y otros servicios (623)'),
    g('otros', 'Otros gastos'),
    { id: 'resultado', texto: 'Resultado', clase: 'resultado', referencia: null, valores: cols.map((c) => c.mes.resultado) },
    { id: 'margen', texto: '% sobre sus ingresos', clase: 'pct', referencia: R.resultado, valores: cols.map((c) => margen(c.mes)) },
    { id: 'peso', texto: 'Peso en los ingresos del total', clase: 'pct', referencia: null, valores: cols.map((c) => (c.tipo === 'total' ? null : sobre(c.mes.ingresos, total.ingresos))) },
  ]
}

/** El % que se lleva una partida de gasto sobre los ingresos de su columna (para el punto de la referencia). */
export const pesoGasto = (c: Columna, id: keyof Partidas): number | null => sobre(c.mes[id], c.mes.ingresos)

// ── Lo que pinta «Mes a mes» ──────────────────────────────────────────────────────────────────────────────────────────

export interface Barras { valores: { mes: string; etiqueta: string; valor: number; alto: number; negativa: boolean; actual: boolean; vacio: boolean }[] }

/** Las 12 barras de una columna, de la cifra que se pida; `alto` es la parte (0 a 1) de la mayor de TODAS las filas. */
export function barras(c: Columna, cifraDe: (p: Partidas) => number, maximo: number, mes: string): Barras {
  return {
    valores: c.serie.map((s) => {
      const v = cifraDe(s.p)
      return { mes: s.mes, etiqueta: mesCorto(s.mes), valor: v, alto: maximo ? Math.min(1, Math.abs(v) / maximo) : 0, negativa: v < 0, actual: s.mes === mes, vacio: !hay(s.p) }
    }),
  }
}
export const maximoDe = (cols: readonly Columna[], cifraDe: (p: Partidas) => number): number =>
  Math.max(0, ...cols.filter((c) => c.tipo !== 'total').flatMap((c) => c.serie.map((s) => Math.abs(cifraDe(s.p)))))

// ── Lo que dice la pantalla (las frases que interpretan) ──────────────────────────────────────────────────────────────

export interface Frase { tono: 'mal' | 'aviso' | 'info' | 'bien'; fuerte: string; resto: string }
const ORDEN: Record<Frase['tono'], number> = { mal: 0, aviso: 1, bien: 2, info: 3 }

const PARTIDAS_GASTO: readonly { id: keyof Partidas; texto: string }[] = [
  { id: 'materiaPrima', texto: 'la materia prima' }, { id: 'personal', texto: 'el personal' }, { id: 'alquiler', texto: 'el alquiler' },
  { id: 'comisiones', texto: 'las plataformas y otros servicios' }, { id: 'otros', texto: 'los otros gastos' },
]

/** De dos columnas (una y «las demás»), la partida en que más se separan (más de 2 puntos sobre sus ingresos). */
function laQueMasSepara(una: Partidas, demas: Partidas, aFavor: boolean): { texto: string; suyo: number; otros: number; id: keyof Partidas } | null {
  if (una.ingresos <= 0 || demas.ingresos <= 0) return null
  let mejor: { texto: string; suyo: number; otros: number; id: keyof Partidas; d: number } | null = null
  for (const p of PARTIDAS_GASTO) {
    // Una partida a cero en uno de los dos lados es, casi siempre, que falta el dato (un local sin nóminas apuntadas):
    // no explica nada y se dice aparte.
    if (Math.round(una[p.id] * 100) === 0 || Math.round(demas[p.id] * 100) === 0) continue
    const suyo = (una[p.id] / una.ingresos) * 100, otros = (demas[p.id] / demas.ingresos) * 100
    const d = aFavor ? otros - suyo : suyo - otros
    if (d > 2 && (!mejor || d > mejor.d)) mejor = { texto: p.texto, suyo, otros, id: p.id, d }
  }
  return mejor
}

const lista = (xs: readonly string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`)
const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Las frases de «Por local»: quién gana y quién pierde y por qué, cómo va frente al mes anterior y al año pasado, los huecos. */
export function lecturaLocales(a: AnaliticaMeses, cols: readonly Columna[], local = 'Local'): Frase[] {
  const l = local.toLowerCase(), ls = plural(local)
  const fr: Frase[] = []
  const total = cols.find((c) => c.tipo === 'total')!
  const asign = cols.filter((c) => c.tipo === 'asignado' && c.mes.ingresos > 0)

  if (!a.primerMesConLocal) {
    return [{ tono: 'info', fuerte: `Ningún apunte lleva ${l} todavía.`, resto: `Cuando las facturas, los bancos y las ventas lleven su ${l} (las reglas de cada ${l}), aquí sale lo que gana cada uno.` }]
  }
  if (a.primerMesConLocal > sumarMeses(a.mes, -12)) {
    fr.push({ tono: 'info', fuerte: `Los apuntes llevan ${l} desde ${nombreMes(a.primerMesConLocal)}.`,
      resto: `Antes, todo está en «Sin asignar»: la evolución y la comparación con el año pasado por ${l} empiezan ahí; las del total sí se pueden comparar.` })
  }

  if (asign.length) {
    const porMargen = [...asign].sort((x, y) => (margen(y.mes) ?? 0) - (margen(x.mes) ?? 0))
    const mejor = [...asign].sort((x, y) => y.mes.resultado - x.mes.resultado)[0]
    const demasDe = (c: Columna) => sumar(asign.filter((o) => o !== c).map((o) => o.mes))
    if (mejor.mes.resultado > 0) {
      const porque = asign.length > 1 ? laQueMasSepara(mejor.mes, demasDe(mejor), true) : null
      const sinPersonal = Math.round(mejor.mes.personal * 100) === 0
      fr.push({
        tono: sinPersonal ? 'aviso' : 'bien',
        fuerte: `${mejor.nombre} es ${asign.length > 1 ? `el ${l} que más deja` : `el único ${l} con ventas`}: ${cifra(mejor.mes.resultado)} €, el ${pct(margen(mejor.mes) ?? 0)} de lo que ingresa.`,
        resto: [
          porque ? `${mayus(porque.texto)} se lleva${porque.id === 'comisiones' || porque.id === 'otros' ? 'n' : ''} el ${pct(porque.suyo)} de sus ingresos (en los demás, el ${pct(porque.otros)}).` : '',
          sinPersonal ? `Ojo: no tiene personal apuntado, así que su resultado sale más alto de lo real.` : '',
        ].filter(Boolean).join(' '),
      })
    }
    const peor = porMargen[porMargen.length - 1]
    if (peor && (asign.length > 1 || peor.mes.resultado < 0) && peor !== mejor) {
      const m = margen(peor.mes) ?? 0
      const porque = asign.length > 1 ? laQueMasSepara(peor.mes, demasDe(peor), false) : null
      const pesoV = sobre(peor.mes.ingresos, total.mes.ingresos), pesoR = total.mes.resultado > 0 ? sobre(peor.mes.resultado, total.mes.resultado) : null
      fr.push({
        tono: peor.mes.resultado < 0 ? 'mal' : m < (REFERENCIAS_POR_DEFECTO.resultado.desde ?? 0) ? 'aviso' : 'info',
        fuerte: peor.mes.resultado < 0 ? `${peor.nombre} pierde ${cifra(-peor.mes.resultado)} € este mes.` : `${peor.nombre} es el que menos deja: el ${pct(m)} de lo que ingresa.`,
        resto: [
          porque ? `${mayus(porque.texto)} se lleva${porque.id === 'comisiones' || porque.id === 'otros' ? 'n' : ''} el ${pct(porque.suyo)} de sus ingresos, frente al ${pct(porque.otros)} en los demás.` : '',
          pesoV !== null && pesoR !== null && pesoR >= 0 ? `Hace el ${pct(pesoV)} de los ingresos y aporta el ${pct(pesoR)} del resultado.` : '',
        ].filter(Boolean).join(' '),
      })
    } else if (peor && peor === mejor && asign.length === 1 && peor.mes.resultado < 0) {
      fr.push({ tono: 'mal', fuerte: `${peor.nombre} pierde ${cifra(-peor.mes.resultado)} € este mes.`, resto: '' })
    }

    // Frente al mes anterior y al año pasado: el que más cambia, si tiene con qué compararse.
    for (const [que, cual] of [['anterior', `${soloMes(sumarMeses(a.mes, -1))}`], ['anioPasado', `${nombreMes(sumarMeses(a.mes, -12))}`]] as const) {
      const conDato = asign.filter((c) => hay(c[que]))
      if (!conDato.length) continue
      const c = [...conDato].sort((x, y) => Math.abs(y.mes.resultado - y[que].resultado) - Math.abs(x.mes.resultado - x[que].resultado))[0]
      const d = c.mes.resultado - c[que].resultado
      if (Math.abs(d) < 1) continue
      fr.push({ tono: d > 0 ? 'bien' : 'aviso', fuerte: `${c.nombre}: el resultado ${d > 0 ? 'sube' : 'baja'} ${cifra(Math.abs(d))} € frente a ${cual}.`,
        resto: `De ${cifra(c[que].resultado)} € a ${cifra(c.mes.resultado)} €; los ingresos, de ${cifra(c[que].ingresos)} € a ${cifra(c.mes.ingresos)} €.` })
    }
  }

  const comun = cols.find((c) => c.tipo === 'comun_sin_repartir')
  if (comun && hay(comun.mes)) {
    fr.push({ tono: 'aviso', fuerte: `${cifra(comun.mes.resultado)} € de resultado en «Común (sin repartir entre ${ls})».`,
      resto: `Son ${cifra(comun.mes.ingresos)} € de ingresos y ${cifra(gastos(comun.mes))} € de gastos marcados como comunes sin regla de reparto: hasta que se repartan, el resultado de cada ${l} no está completo. La regla de reparto aún no se puede poner desde Sumied.` })
  }
  const sin = cols.find((c) => c.tipo === 'sin_asignar')
  if (sin && hay(sin.mes)) {
    const pg = sobre(gastos(sin.mes), gastos(total.mes))
    fr.push({ tono: (pg ?? 0) >= UMBRALES.comunSinRepartir ? 'aviso' : 'info', fuerte: `${cifra(gastos(sin.mes))} € de gastos y ${cifra(sin.mes.ingresos)} € de ingresos sin ${l}.`,
      resto: `${pg !== null ? `Es el ${pct(pg)} de los gastos del mes. ` : ''}Con una regla en la ficha de cada ${l} (el proveedor, la tarjeta, el TPV), se asignan solos.` })
  }
  if (!fr.some((f) => f.tono === 'mal' || f.tono === 'aviso')) fr.push({ tono: 'bien', fuerte: 'Todo el mes está repartido por ' + ls + '.', resto: 'No hay gastos ni ingresos sin asignar.' })
  return fr.sort((x, y) => ORDEN[x.tono] - ORDEN[y.tono])
}

/** Las frases de «Por marca»: lo que vende cada una, cuánto se concentra, lo que no lleva marca y si los gastos la llevan. */
export function lecturaMarcas(a: AnaliticaMeses, cols: readonly Columna[], marca = 'Marca'): Frase[] {
  const m = marca.toLowerCase(), ms = plural(marca)
  const fr: Frase[] = []
  const total = cols.find((c) => c.tipo === 'total')!
  const asign = cols.filter((c) => c.tipo === 'asignado' && c.mes.ingresos > 0).sort((x, y) => y.mes.ingresos - x.mes.ingresos)
  if (!a.primerMesConMarca) {
    return [{ tono: 'info', fuerte: `Ningún apunte lleva ${m} todavía.`, resto: `Cuando las ventas lleven su ${m}, aquí sale lo que vende cada una.` }]
  }
  if (a.primerMesConMarca > sumarMeses(a.mes, -12)) {
    fr.push({ tono: 'info', fuerte: `Las ventas llevan ${m} desde ${nombreMes(a.primerMesConMarca)}.`, resto: `Antes, todo está en «Sin ${m}»: la evolución por ${m} empieza ahí.` })
  }
  const sinGastos = asign.length > 0 && asign.every((c) => Math.round(gastos(c.mes) * 100) === 0)
  if (sinGastos) {
    fr.push({ tono: 'info', fuerte: `Los gastos no llevan ${m}: aquí se ve lo que vende cada una, no lo que gana.`,
      resto: `Cuando las compras y las comisiones lleven su ${m}, saldrá el margen de cada una.` })
  }
  if (asign.length) {
    const top = asign[0]
    fr.push({ tono: 'bien', fuerte: `${top.nombre} es la que más vende: ${cifra(top.mes.ingresos)} €, el ${pct(sobre(top.mes.ingresos, total.mes.ingresos) ?? 0)} de los ingresos.`,
      resto: asign.length >= 3 ? `Las tres primeras (${lista(asign.slice(0, 3).map((c) => c.nombre))}) hacen el ${pct(sobre(sumar(asign.slice(0, 3).map((c) => c.mes)).ingresos, sumar(asign.map((c) => c.mes)).ingresos) ?? 0)} de lo que venden las ${ms} con nombre.` : '' })
    const pequenas = asign.filter((c) => (sobre(c.mes.ingresos, total.mes.ingresos) ?? 0) < 2)
    if (pequenas.length >= 2) {
      fr.push({ tono: 'info', fuerte: `${pequenas.length} ${ms} venden menos del 2 % cada una.`, resto: `${lista(pequenas.map((c) => c.nombre))}: entre todas, ${cifra(sumar(pequenas.map((c) => c.mes)).ingresos)} €.` })
    }
    for (const [que, cual] of [['anterior', soloMes(sumarMeses(a.mes, -1))], ['anioPasado', nombreMes(sumarMeses(a.mes, -12))]] as const) {
      const conDato = asign.filter((c) => hay(c[que]))
      if (!conDato.length) continue
      const c = [...conDato].sort((x, y) => Math.abs(y.mes.ingresos - y[que].ingresos) - Math.abs(x.mes.ingresos - x[que].ingresos))[0]
      const d = c.mes.ingresos - c[que].ingresos
      if (Math.abs(d) < 1) continue
      fr.push({ tono: d > 0 ? 'bien' : 'aviso', fuerte: `${c.nombre}: vende ${cifra(Math.abs(d))} € ${d > 0 ? 'más' : 'menos'} que en ${cual}.`, resto: `De ${cifra(c[que].ingresos)} € a ${cifra(c.mes.ingresos)} €.` })
    }
  }
  const sin = cols.find((c) => c.tipo === 'sin_asignar')
  if (sin && sin.mes.ingresos > 0) {
    const p = sobre(sin.mes.ingresos, total.mes.ingresos) ?? 0
    fr.push({ tono: p >= UMBRALES.comunSinRepartir ? 'aviso' : 'info', fuerte: `${cifra(sin.mes.ingresos)} € de ingresos sin ${m} (${pct(p)}).`,
      resto: `Son ventas y otros ingresos cuyo apunte no dice de qué ${m} son (también los de nombres comerciales aún no ligados a su ${m}).` })
  }
  return fr.sort((x, y) => ORDEN[x.tono] - ORDEN[y.tono])
}

// ── Por plataforma ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Qué se le pide a la base por plataforma: los 12 meses y el mismo mes del año pasado. */
export const mesesPlataformas = (mes: string): string[] => [...doceMeses(mes), sumarMeses(mes, -12)]

export interface ColumnaPlataforma {
  clave: string; nombre: string
  comision: number; promociones: number; total: number
  anterior: number | null; anioPasado: number | null
  serie: { mes: string; total: number | null }[]
}
export interface Plataformas {
  /** null: la base no tiene aún lo de las plataformas (la tanda del E6pdf sin aplicar) o no contesta. */
  hay: boolean
  filas: ColumnaPlataforma[]
  total: ColumnaPlataforma
  /** Lo que venden las marcas antes de promociones en el mes (para «el N % de lo que venden»). */
  ventasMarcas: number
  /** La 623 que no es de una plataforma (reparto, otros servicios). */
  fuera: { nombre: string; importe: number }[]
}

/**
 * De lo que devuelve conta_informe_plataformas mes a mes (los 12 meses y el mismo mes del año pasado; null el mes que no
 * se pudo leer) a las filas de la pantalla.
 */
export function plataformas(mes: string, porMes: ReadonlyMap<string, InformePlataformas | null>): Plataformas {
  const doce = doceMeses(mes)
  const delMes = porMes.get(mes) ?? null
  const claves = new Map<string, string>()
  for (const m of [...doce, sumarMeses(mes, -12)]) for (const p of porMes.get(m)?.plataformas ?? []) if (!claves.has(p.clave)) claves.set(p.clave, p.nombre)
  const totalDe = (m: string, clave: string | null): number | null => {
    const d = porMes.get(m)
    if (!d) return null
    const ps = clave === null ? d.plataformas : d.plataformas.filter((p) => p.clave === clave)
    return r2(ps.reduce((s, p) => s + p.comision + p.promociones, 0))
  }
  const fila = (clave: string | null, nombre: string): ColumnaPlataforma => {
    const ps = delMes ? (clave === null ? delMes.plataformas : delMes.plataformas.filter((p) => p.clave === clave)) : []
    const comision = r2(ps.reduce((s, p) => s + p.comision, 0)), promociones = r2(ps.reduce((s, p) => s + p.promociones, 0))
    return { clave: clave ?? 'total', nombre, comision, promociones, total: r2(comision + promociones),
      anterior: totalDe(sumarMeses(mes, -1), clave), anioPasado: totalDe(sumarMeses(mes, -12), clave), serie: doce.map((m) => ({ mes: m, total: totalDe(m, clave) })) }
  }
  const filas = [...claves.entries()].map(([c, nm]) => fila(c, nm)).sort((x, y) => y.total - x.total || x.nombre.localeCompare(y.nombre, 'es'))
  return {
    hay: !!delMes, filas, total: fila(null, 'Total'),
    ventasMarcas: r2((delMes?.marcas ?? []).reduce((s, x) => s + x.ventas, 0)),
    fuera: (delMes?.otros623 ?? []).map((o) => ({ nombre: o.nombre, importe: o.importe })),
  }
}

/** Las frases de «Por plataforma». */
export function lecturaPlataformas(mes: string, p: Plataformas, marca = 'Marca'): Frase[] {
  const fr: Frase[] = []
  if (!p.hay) return [{ tono: 'info', fuerte: 'Lo que cuesta cada plataforma saldrá aquí en cuanto Sumied lo tenga para esta empresa.', resto: '' }]
  fr.push({ tono: 'info', fuerte: 'La contabilidad no dice cuánto se vende por cada plataforma.',
    resto: `Las ventas se apuntan por ${marca.toLowerCase()}, no por plataforma: por eso aquí sale lo que cuesta cada una (comisión y promociones), no lo que deja.` })
  if (!p.filas.length || p.total.total <= 0) {
    fr.push({ tono: 'bien', fuerte: `Ninguna plataforma ha cobrado nada en ${nombreMes(mes)}.`, resto: '' })
    return fr
  }
  const top = p.filas[0]
  fr.push({ tono: 'info', fuerte: `${top.nombre} es la que más cuesta: ${cifra(top.total)} €, el ${pct(sobre(top.total, p.total.total) ?? 0)} de lo que se llevan las plataformas.`,
    resto: `${cifra(top.comision)} € de comisión y ${cifra(top.promociones)} € de promociones.` })
  const sv = sobre(p.total.total, p.ventasMarcas)
  if (sv !== null) {
    fr.push({ tono: sv > UMBRALES.plataformasSobreVentas ? 'aviso' : 'bien',
      fuerte: `Entre comisiones y promociones, las plataformas se llevan ${cifra(p.total.total)} €: el ${pct(sv, 0)} de lo que venden las ${plural(marca)}.`,
      resto: sv > UMBRALES.plataformasSobreVentas ? `Por encima del ${UMBRALES.plataformasSobreVentas} % (lo que cobra una plataforma sin promociones): conviene revisar promociones y precios en plataforma.` : `Por debajo del ${UMBRALES.plataformasSobreVentas} % (lo que cobra una plataforma sin promociones).` })
  }
  for (const f of p.filas) {
    if (f.comision > 0 && f.promociones > (f.comision * UMBRALES.promocionesSobreComision) / 100) {
      fr.push({ tono: 'aviso', fuerte: `${f.nombre}: las promociones (${cifra(f.promociones)} €) son el ${pct(sobre(f.promociones, f.comision) ?? 0, 0)} de su comisión.`,
        resto: 'Conviene medir si traen pedidos que lo compensen.' })
    }
  }
  for (const [que, cual] of [['anterior', soloMes(sumarMeses(mes, -1))], ['anioPasado', nombreMes(sumarMeses(mes, -12))]] as const) {
    const antes = p.total[que]
    if (antes === null || antes <= 0) continue
    const d = p.total.total - antes
    if (Math.abs(d) < 1) continue
    fr.push({ tono: d > 0 ? 'aviso' : 'bien', fuerte: `Las plataformas cuestan ${cifra(Math.abs(d))} € ${d > 0 ? 'más' : 'menos'} que en ${cual}.`, resto: `De ${cifra(antes)} € a ${cifra(p.total.total)} €.` })
  }
  if (p.fuera.length) {
    fr.push({ tono: 'info', fuerte: `No cuenta aquí lo que no es de una plataforma: ${lista(p.fuera.map((o) => `${o.nombre} (${cifra(o.importe)} €)`))}.`,
      resto: 'Es reparto u otros servicios, apuntado también en la 623.' })
  }
  return fr.sort((x, y) => ORDEN[x.tono] - ORDEN[y.tono])
}
