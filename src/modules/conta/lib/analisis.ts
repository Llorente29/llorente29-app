// src/modules/conta/lib/analisis.ts
//
// E6p · Lo que pinta la pantalla «Análisis» (Listados › Analítica; maqueta E6, estado 7 «Resumen» y estado a «Cuenta de
// resultados», aprobadas por Julio el 07/12), sacado de los datos de conta_informe_cliente (E6d, lib/informeCliente.ts).
// Núcleo puro: aquí no se lee nada ni se pinta nada; se prueba sin React (tests/unit/modules/conta/e6p/analisis.test.ts).
//
// Las cifras salen de la base y aquí solo se dividen para los porcentajes. Lo que la base aún no da no se inventa: sale
// «—» con su porqué (la materia prima y el alquiler por local, lo que deja cada 100 € por canal sin gastos por canal).

import { comprobarInforme, lineaBalance, lineaPyg, resultado, type Aviso, type FilaAnalitica, type InformeCliente } from './informeCliente'

export const AUN_NO = 'Aún no está en Sumied'

// ── Las pestañas de la maqueta ────────────────────────────────────────────────────────────────────────────────────────

export type IdPestana = 'resumen' | 'pyg' | 'balance' | 'tesoreria' | 'analitica' | 'impuestos' | 'comparar' | 'presupuesto'
export const PESTANAS: readonly { id: IdPestana; nombre: string; lista: boolean }[] = [
  { id: 'resumen', nombre: 'Resumen', lista: true },
  { id: 'pyg', nombre: 'Cuenta de resultados', lista: true },
  { id: 'balance', nombre: 'Balance y ratios', lista: false },
  { id: 'tesoreria', nombre: 'Tesorería', lista: false },
  { id: 'analitica', nombre: 'Analítica', lista: false },
  { id: 'impuestos', nombre: 'Impuestos', lista: false },
  { id: 'comparar', nombre: 'Comparar años', lista: false },
  { id: 'presupuesto', nombre: 'Presupuesto', lista: false },
]

// ── Formato ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const MENOS = '−'
/** 75803.36 → «75.803,36»; −892.05 → «−892,05» (con el punto de miles también en las de cuatro cifras, como ERP10). */
export function cifra(n: number, decimales = 2): string {
  const f = 10 ** decimales
  const c = Math.round(Math.abs(n) * f)
  if (c === 0) return decimales ? `0,${'0'.repeat(decimales)}` : '0'
  const entero = Math.floor(c / f).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const resto = decimales ? `,${(c % f).toString().padStart(decimales, '0')}` : ''
  return `${n < 0 ? MENOS : ''}${entero}${resto}`
}
/** 35.64 → «35,6 %». */
export const pct = (n: number, decimales = 1): string => `${cifra(n, decimales)} %`

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «2026-10» → «octubre 2026». */
export const nombreMes = (mes: string): string => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`
/** «2026-10» → «Octubre». */
export const mesSolo = (mes: string): string => { const m = MESES[Number(mes.slice(5, 7)) - 1]; return m.charAt(0).toUpperCase() + m.slice(1) }
/** «2026-10» → «oct». */
export const mesCorto = (mes: string): string => MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3)
const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`

function sumarMeses(mes: string, n: number): string {
  const t = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}
/** El mes que se abre: el anterior a hoy (el último que puede estar cerrado). «2026-12-08» → «2026-11». */
export const mesPorDefecto = (hoy: string): string => sumarMeses(hoy.slice(0, 7), -1)
/** Los meses del selector: del de hoy hacia atrás, dos años. */
export const mesesParaElegir = (hoy: string, n = 24): string[] => Array.from({ length: n }, (_, i) => sumarMeses(hoy.slice(0, 7), -i))

// ── Las referencias de los ratios ─────────────────────────────────────────────────────────────────────────────────────

export interface Referencia { desde?: number; hasta?: number }
/**
 * PENDIENTE (propuesta E5/E6, 07/12): las referencias las fija el DESPACHO, en Configuración › Valores para las empresas,
 * y hoy no hay dónde guardarlas. Hasta entonces, estos valores por defecto (los de la maqueta E6; no salen de ninguna
 * fuente) y la pantalla dice que son «por defecto».
 */
export const REFERENCIAS_POR_DEFECTO = {
  materiaPrima: { desde: 28, hasta: 35 },
  personal: { desde: 25, hasta: 32 },
  materiaPrimaYPersonal: { hasta: 60 },
  alquiler: { hasta: 10 },
  resultado: { desde: 10 },
} as const satisfies Record<string, Referencia>

export function textoReferencia(r: Referencia): string {
  if (r.desde !== undefined && r.hasta !== undefined) return `${cifra(r.desde, 0)} – ${cifra(r.hasta, 0)} %`
  if (r.hasta !== undefined) return `hasta ${cifra(r.hasta, 0)} %`
  return `desde ${cifra(r.desde ?? 0, 0)} %`
}

export type Punto = 'bien' | 'vigilar' | 'corregir' | 'sinDato'
/**
 * Menos de 2 puntos fuera de la referencia, a vigilar (ámbar); más, a corregir (rojo).
 * Julio (08/12): quedarse por debajo con un 0 (lo que se ve como «0,0 %») no es ir mal, es que no hay dato (p. ej. el
 * personal de un local sin nóminas): sin dato, en gris.
 */
export const MARGEN_VIGILAR = 2
export function punto(valor: number | null, r: Referencia | null): Punto | null {
  if (valor === null || !r) return null
  if (Math.abs(valor) < 0.05 && r.desde !== undefined && r.desde > 0) return 'sinDato'
  const fuera = Math.max(r.desde !== undefined ? r.desde - valor : 0, r.hasta !== undefined ? valor - r.hasta : 0)
  if (fuera <= 0) return 'bien'
  return fuera < MARGEN_VIGILAR ? 'vigilar' : 'corregir'
}
export const TEXTO_PUNTO: Record<Punto, string> = { bien: 'dentro de la referencia', vigilar: 'a vigilar', corregir: 'a corregir', sinDato: 'sin dato' }

// ── ¿Cuánto se lleva cada cosa de lo que vende? ───────────────────────────────────────────────────────────────────────

export type Eje = 'local' | 'marca' | 'canal'
export interface ColumnaReparto {
  clave: string; nombre: string; tipo: 'asignado' | 'comun' | 'sin_asignar' | 'total'
  ingresos: number; gastos: number; personal: number; resultado: number
}

const filasDelEje = (inf: InformeCliente, eje: Eje): FilaAnalitica[] =>
  eje === 'local' ? inf.analitica.porLocal : eje === 'marca' ? inf.analitica.porMarca : inf.analitica.porCanal

/**
 * Una columna por local (o marca, o canal) con algo este mes; «Común» si se reparte con la regla de la empresa; «Sin
 * asignar» con lo que no tiene y con lo «común» que no tiene regla de reparto (es un hueco: Julio, 08/12); y el total.
 */
export function columnasDelEje(inf: InformeCliente, eje: Eje): ColumnaReparto[] {
  const filas = filasDelEje(inf, eje)
  const suma = (fs: FilaAnalitica[]) => fs.reduce((a, f) => ({ ingresos: a.ingresos + f.ingresos, gastos: a.gastos + f.gastos, personal: a.personal + f.personal, resultado: a.resultado + f.resultado }),
    { ingresos: 0, gastos: 0, personal: 0, resultado: 0 })
  const cols: ColumnaReparto[] = filas.filter((f) => f.tipo === 'asignado').map((f) => ({ clave: f.id ?? f.nombre, nombre: f.nombre, tipo: 'asignado', ...suma([f]) }))
  const comun = filas.filter((f) => f.tipo === 'comun')
  if (comun.length) cols.push({ clave: 'comun', nombre: 'Común', tipo: 'comun', ...suma(comun) })
  const sin = filas.filter((f) => f.tipo === 'sin_asignar' || f.tipo === 'comun_sin_repartir')
  if (sin.length) cols.push({ clave: 'sin', nombre: 'Sin asignar', tipo: 'sin_asignar', ...suma(sin) })
  cols.push({ clave: 'total', nombre: 'Total', tipo: 'total', ...suma(filas) })
  return cols
}

export interface FilaReparto { id: string; texto: string; referencia: Referencia | null; valores: (number | null)[]; fuerte?: boolean }

/** Lo que se lleva cada cosa, en % de los ingresos de su columna. null: la base aún no lo da por columna (sale «—»). */
export function filasReparto(inf: InformeCliente, cols: readonly ColumnaReparto[]): FilaReparto[] {
  const delMes = inf.serie.find((s) => s.mes === inf.mes)
  const compras = delMes ? delMes.compras : -(lineaPyg(inf, '4')?.mes ?? 0)
  const alquiler = -(inf.pyg.subgrupos.find((g) => g.codigo === '621')?.mes ?? 0)
  const sobre = (n: number, c: ColumnaReparto) => (c.ingresos > 0 ? (n / c.ingresos) * 100 : null)
  const soloTotal = (n: number) => cols.map((c) => (c.tipo === 'total' ? sobre(n, c) : null))
  const R = REFERENCIAS_POR_DEFECTO
  return [
    { id: 'materiaPrima', texto: 'Materia prima (compras)', referencia: R.materiaPrima, valores: soloTotal(compras) },
    { id: 'personal', texto: 'Personal', referencia: R.personal, valores: cols.map((c) => sobre(c.personal, c)) },
    { id: 'materiaPrimaYPersonal', texto: 'Materia prima + personal', referencia: R.materiaPrimaYPersonal, valores: cols.map((c) => (c.tipo === 'total' ? sobre(compras + c.personal, c) : null)) },
    { id: 'alquiler', texto: 'Alquiler', referencia: R.alquiler, valores: soloTotal(alquiler) },
    { id: 'gastosSinPersonal', texto: 'Todos los gastos menos el personal', referencia: null, valores: cols.map((c) => sobre(c.gastos - c.personal, c)) },
    { id: 'resultado', texto: 'Resultado', referencia: R.resultado, valores: cols.map((c) => sobre(c.resultado, c)), fuerte: true },
  ]
}

// ── Lo que hay que mirar este mes ─────────────────────────────────────────────────────────────────────────────────────

export interface FraseAviso { tono: 'mal' | 'aviso' | 'info' | 'bien'; fuerte: string; resto: string }

const listaMeses = (ms: readonly string[]) => {
  const n = ms.map(nombreMes)
  return n.length <= 1 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`
}
const oPct = (p: number | null) => (p === null ? '' : ` (${pct(p)})`)

function fraseDe(a: Aviso, local: string): FraseAviso | null {
  switch (a.tipo) {
    case 'sin_local': {
      if (a.gastoSinLocal <= 0 && a.ingresoSinLocal <= 0 && a.ingresoSinMarca <= 0) return null
      const partes: string[] = []
      if (a.gastoSinLocal > 0) {
        partes.push(`Es el ${pct(a.pctGastoSinLocal ?? 0)} de los gastos${!a.comunSeReparte && a.gastoComun > 0 ? `, con lo «común» sin regla de reparto (${cifra(a.gastoComun)} €)` : ''}.`)
      }
      if (a.comunSeReparte && a.gastoComun > 0) partes.push(`Lo común (${cifra(a.gastoComun)} €) se reparte con la regla de la empresa.`)
      const ing = [a.ingresoSinLocal > 0 ? `${cifra(a.ingresoSinLocal)} € de ingresos${oPct(a.pctIngresoSinLocal)} sin ${local}` : null,
        a.ingresoSinMarca > 0 ? (Math.round(a.ingresoSinMarca * 100) === Math.round(a.ingresoSinLocal * 100) ? 'y tampoco marca' : `${cifra(a.ingresoSinMarca)} €${oPct(a.pctIngresoSinMarca)} sin marca`) : null].filter(Boolean)
      if (ing.length) partes.push(`${ing.join(a.ingresoSinLocal > 0 && Math.round(a.ingresoSinMarca * 100) === Math.round(a.ingresoSinLocal * 100) ? ' ' : '; ')}.`.replace(/^./, (c) => c.toUpperCase()))
      const fuerte = a.gastoSinLocal > 0 ? `${cifra(a.gastoSinLocal)} € de gasto sin ${local}.` : a.ingresoSinLocal > 0 ? `Ingresos sin ${local}.` : 'Ingresos sin marca.'
      return { tono: a.nivel === 'aviso' ? 'aviso' : 'info', fuerte, resto: partes.join(' ') }
    }
    case 'compras_bajas':
      return { tono: 'aviso', fuerte: `Compras muy bajas en ${listaMeses(a.meses.map((m) => m.mes))}.`,
        resto: `Frente a ${cifra(a.mediana)} € de un mes normal: puede que falten facturas de proveedores.` }
    case 'nominas_faltan':
      return { tono: 'aviso', fuerte: `Faltan las nóminas de ${listaMeses(a.meses)}.`, resto: 'No hay sueldos apuntados en ese mes.' }
    case 'sin_amortizaciones':
      return { tono: 'aviso', fuerte: 'No hay amortizaciones este año.', resto: `Hay ${cifra(a.inmovilizado)} € de inmovilizado: el resultado real será algo peor.` }
    case 'local_sin_personal': {
      const nombres = a.locales.map((l) => l.nombre)
      const lista = nombres.length <= 1 ? (nombres[0] ?? '') : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
      return { tono: 'info', fuerte: `${lista}: ${nombres.length === 1 ? 'vende y no tiene' : 'venden y no tienen'} coste de personal.`,
        resto: `${nombres.length === 1 ? 'Su resultado sale' : 'Sus resultados salen'} más alto de lo real.` }
    }
    case 'cuentas_sin_sitio': {
      const c = a.cuentas.map((x) => x.cuenta)
      return { tono: 'aviso', fuerte: `${c.length === 1 ? 'Una cuenta' : `${c.length} cuentas`} sin sitio en el modelo oficial.`,
        resto: `${c.slice(0, 4).join(', ')}${c.length > 4 ? '…' : ''}: su saldo no sale en la cuenta de resultados ni en el balance.` }
    }
  }
}

const ORDEN_TONO: Record<FraseAviso['tono'], number> = { mal: 0, aviso: 1, info: 2, bien: 3 }

/** Los avisos que saca la base, en frases; primero lo que no cuadra. Si no hay ninguno que pida mirar, lo dice. */
export function frasesDeAvisos(inf: InformeCliente, local = 'local'): FraseAviso[] {
  const mal: FraseAviso[] = comprobarInforme(inf).map((x) => ({ tono: 'mal', fuerte: `${x.que}.`, resto: x.diferencia ? `Diferencia: ${cifra(x.diferencia)} €. Hay que mirarlo antes de dárselo al cliente.` : 'Hay que mirarlo antes de dárselo al cliente.' }))
  const frases = [...mal, ...inf.avisos.map((a) => fraseDe(a, local)).filter((f): f is FraseAviso => f !== null)]
  if (!frases.some((f) => f.tono === 'mal' || f.tono === 'aviso')) {
    frases.push({ tono: 'bien', fuerte: 'Nada raro este mes', resto: `en lo que Sumied mira solo: el gasto sin ${local}, las compras, las nóminas y las amortizaciones.` })
  }
  return frases.sort((a, b) => ORDEN_TONO[a.tono] - ORDEN_TONO[b.tono])
}

// ── Resultado mes a mes ───────────────────────────────────────────────────────────────────────────────────────────────

export interface Barra { mes: string; etiqueta: string; valor: number; alto: number; negativa: boolean; actual: boolean }

/** Las barras de los 12 meses: `alto` es la parte (0 a 1) de la mayor en valor absoluto; las negativas van hacia abajo. */
export function barrasSerie(inf: InformeCliente): { barras: Barra[]; hayNegativas: boolean; hayPositivas: boolean } {
  const max = Math.max(0, ...inf.serie.map((s) => Math.abs(s.resultado)))
  const barras = inf.serie.map((s) => ({ mes: s.mes, etiqueta: mesCorto(s.mes), valor: s.resultado, alto: max ? Math.abs(s.resultado) / max : 0, negativa: s.resultado < 0, actual: s.mes === inf.mes }))
  return { barras, hayNegativas: barras.some((b) => b.negativa && b.alto > 0), hayPositivas: barras.some((b) => !b.negativa && b.alto > 0) }
}

/** «el mejor de los últimos 12 meses» / «el mejor mes desde junio» / null (no es mejor que el mes de antes). */
export function comoVaElMes(inf: InformeCliente): string | null {
  const i = inf.serie.findIndex((s) => s.mes === inf.mes)
  if (i < 1) return null
  const v = inf.serie[i].resultado
  let j = i - 1
  while (j >= 0 && inf.serie[j].resultado < v) j--
  if (j < 0) return `el mejor de los últimos ${i + 1} meses`
  if (j === i - 1) return null
  return `el mejor mes desde ${MESES[Number(inf.serie[j].mes.slice(5, 7)) - 1]}`
}

// ── ¿Qué deja cada 100 € vendidos? ────────────────────────────────────────────────────────────────────────────────────

export type PorCanal =
  | { hay: true; filas: { nombre: string; gasto: number; queda: number }[] }
  | { hay: false; motivo: string }

/**
 * Solo si hay datos por canal: cada canal con ventas este mes lleva también sus gastos. Si las ventas llevan canal y los
 * gastos no, lo que «deja» saldría a 100 € y engañaría: se dice que falta el canal en los gastos.
 */
export function porCanal(inf: InformeCliente): PorCanal {
  const asignados = inf.analitica.porCanal.filter((f) => f.tipo === 'asignado' && f.ingresos > 0)
  const ingresos = inf.analitica.porCanal.reduce((a, f) => a + f.ingresos, 0)
  if (!asignados.length) return { hay: false, motivo: 'Falta el canal: ni las ventas ni los gastos de este mes dicen por dónde se vendió (en el local, Glovo, Uber Eats…).' }
  if (asignados.some((f) => f.gastos <= 0)) {
    const conCanal = asignados.reduce((a, f) => a + f.ingresos, 0)
    return { hay: false, motivo: `Falta el canal en los gastos: las ventas sí lo llevan (${cifra(conCanal)} € de ${cifra(ingresos)} €), pero las compras y las comisiones no. Cuando lo lleven, aquí sale lo que deja cada 100 € vendidos.` }
  }
  return { hay: true, filas: asignados.map((f) => { const queda = (f.resultado / f.ingresos) * 100; return { nombre: f.nombre, queda, gasto: Math.max(0, Math.min(100, 100 - queda)) } }) }
}

// ── Las cifras de arriba ──────────────────────────────────────────────────────────────────────────────────────────────

export interface CifraArriba { id: string; titulo: string; valor: number | null; nota: string; tono?: 'bien' | 'mal' }

/** «×2,8» si se ha multiplicado por dos o más; si no, «+9,3 %». Vacío si antes era cero o cambia de signo. */
export function variacion(actual: number, antes: number): string {
  if (Math.round(antes * 100) === 0 || Math.sign(actual) !== Math.sign(antes)) return ''
  const r = Math.abs(actual) / Math.abs(antes)
  if (r >= 2) return `×${cifra(r, 1)}`
  const v = (r - 1) * 100
  return `${v > 0 ? '+' : v < 0 ? MENOS : ''}${cifra(Math.abs(v), 1)} %`
}

export function cifrasDeArriba(inf: InformeCliente): CifraArriba[] {
  const ventas = lineaPyg(inf, '1')
  const ingresos = ventas?.mes ?? 0
  const aa = inf.periodos.mesAnioAnterior.desde.slice(0, 7)
  const mesAa = `${mesCorto(aa)}. ${aa.slice(0, 4)}`
  const v = ventas ? variacion(ventas.mes, ventas.mesAnioAnterior) : ''
  const resMes = resultado(inf, 'mes')
  const resAnio = resultado(inf, 'anio')
  const desde = inf.periodos.anio.desde.slice(0, 7)
  const tramo = desde === inf.mes ? mesCorto(inf.mes) : `${mesCorto(desde)}–${mesCorto(inf.mes)}`
  const banco = inf.balance.lineas.find((l) => /\.B\.VII$/.test(l.codigo) && l.lado === 'activo') ?? lineaBalance(inf, 'ACT.B.VII')
  return [
    { id: 'ingresos', titulo: `Ingresos de ${MESES[Number(inf.mes.slice(5, 7)) - 1]}`, valor: ingresos,
      nota: v ? `${v} frente a ${mesAa}` : ventas?.mesAnioAnterior ? `${cifra(ventas.mesAnioAnterior)} en ${mesAa}` : `sin ingresos en ${mesAa}` },
    { id: 'resultadoMes', titulo: `Resultado de ${MESES[Number(inf.mes.slice(5, 7)) - 1]}`, valor: resMes, tono: resMes < 0 ? 'mal' : 'bien',
      nota: ingresos > 0 ? `${pct((resMes / ingresos) * 100)} de lo ingresado` : '' },
    { id: 'resultadoAnio', titulo: `Resultado ${tramo} ${inf.mes.slice(0, 4)}`, valor: resAnio, tono: resAnio < 0 ? 'mal' : 'bien',
      nota: `${inf.periodos.anioAnterior.desde.slice(0, 4)}: ${cifra(resultado(inf, 'anioAnterior'))}` },
    { id: 'banco', titulo: 'En el banco', valor: banco ? banco.actual : null, nota: `a ${ddmm(inf.periodos.mes.hasta)}` },
  ]
}

// ── La cuenta de resultados ───────────────────────────────────────────────────────────────────────────────────────────

export type VistaPyg = 'oficial' | 'grupos' | 'subcuenta'
export const VISTAS_PYG: readonly { id: VistaPyg; nombre: string; lista: boolean }[] = [
  { id: 'oficial', nombre: 'Modelo abreviado oficial', lista: true },
  { id: 'grupos', nombre: 'Por grupos de cuentas', lista: true },
  { id: 'subcuenta', nombre: 'Hasta subcuenta', lista: false },
]

export interface FilaPyg {
  clave: string; texto: string; clase: 'linea' | 'total' | 'resultado' | 'grupo' | 'subgrupo'
  /** El prefijo de cuentas para abrir su mayor (solo por grupos: el modelo oficial lo coloca la base). */
  cuenta: string | null
  mes: number; anio: number; anioAnterior: number; vacia: boolean
  /** El mismo mes del año anterior (lo enseña el informe para el cliente, E6i). */
  mesAnioAnterior: number
}

/** «A) RESULTADO DE EXPLOTACIÓN (1 + 2 + …)» → «A) Resultado de explotación»; «1. Importe neto….» → «1. Importe neto…». */
export function textoLinea(t: string): string {
  let x = t.replace(/\s*\([^()]*[+][^()]*\)\s*\.?\s*$/, '').replace(/\.\s*$/, '').trim()
  const letras = x.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '')
  if (letras && letras === letras.toUpperCase()) {
    const m = /^([A-Z]\)\s*)?(.*)$/.exec(x)!
    const resto = m[2].toLowerCase()
    x = `${m[1] ?? ''}${resto.charAt(0).toUpperCase()}${resto.slice(1)}`
  }
  return x
}
const nombreCuenta = (n: string | null, codigo: string) => {
  if (!n) return codigo
  const s = n === n.toUpperCase() ? n.charAt(0) + n.slice(1).toLowerCase() : n
  return `${codigo} ${s}`
}

export function filasPyg(inf: InformeCliente, vista: VistaPyg): FilaPyg[] {
  const cero = (a: number, b: number, c: number) => Math.round(a * 100) === 0 && Math.round(b * 100) === 0 && Math.round(c * 100) === 0
  if (vista === 'grupos') {
    const filas: FilaPyg[] = []
    // Primero los ingresos (7) y luego los gastos (6), como la cuenta de resultados.
    const orden = (c: string) => `${c.startsWith('7') ? 0 : 1}${c}`
    for (const g of [...inf.pyg.grupos].sort((a, b) => orden(a.codigo).localeCompare(orden(b.codigo)))) {
      filas.push({ clave: g.codigo, texto: nombreCuenta(g.nombre, g.codigo), clase: 'grupo', cuenta: g.codigo, mes: g.mes, mesAnioAnterior: g.mesAnioAnterior, anio: g.anio, anioAnterior: g.anioAnterior, vacia: cero(g.mes, g.anio, g.anioAnterior) })
      for (const s of inf.pyg.subgrupos.filter((x) => x.codigo.startsWith(g.codigo)).sort((a, b) => a.codigo.localeCompare(b.codigo))) {
        filas.push({ clave: s.codigo, texto: nombreCuenta(s.nombre, s.codigo), clase: 'subgrupo', cuenta: s.codigo, mes: s.mes, mesAnioAnterior: s.mesAnioAnterior, anio: s.anio, anioAnterior: s.anioAnterior, vacia: cero(s.mes, s.anio, s.anioAnterior) })
      }
    }
    const sum = (k: 'mes' | 'mesAnioAnterior' | 'anio' | 'anioAnterior') => Math.round(inf.pyg.grupos.reduce((a, g) => a + g[k], 0) * 100) / 100
    filas.push({ clave: 'resultado', texto: 'Resultado', clase: 'resultado', cuenta: null, mes: sum('mes'), mesAnioAnterior: sum('mesAnioAnterior'), anio: sum('anio'), anioAnterior: sum('anioAnterior'), vacia: false })
    return filas
  }
  const totales = inf.pyg.lineas.filter((l) => l.total)
  const ultimo = totales[totales.length - 1]?.codigo
  return inf.pyg.lineas.map((l) => ({
    clave: l.codigo, texto: textoLinea(l.texto), cuenta: null,
    clase: !l.total ? 'linea' : l.codigo === ultimo || l.codigo === '=C' ? 'resultado' : 'total',
    mes: l.mes, mesAnioAnterior: l.mesAnioAnterior, anio: l.anio, anioAnterior: l.anioAnterior, vacia: !l.total && cero(l.mes, l.anio, l.anioAnterior),
  }))
}

/** El % sobre ventas de una cifra: en positivo los gastos; con su signo los totales. Vacío sin ventas. */
export function sobreVentas(valor: number, ventas: number, conSigno: boolean): string {
  if (ventas <= 0 || Math.round(valor * 100) === 0) return ''
  const p = ((conSigno ? valor : Math.abs(valor)) / ventas) * 100
  return Math.abs(p - 100) < 0.05 ? '100 %' : pct(p)
}

/** Las ventas (cifra de negocios) de cada columna, para el % sobre ventas. */
export function ventasDe(inf: InformeCliente): { mes: number; anio: number; anioAnterior: number } {
  const l = lineaPyg(inf, '1')
  if (l) return { mes: l.mes, anio: l.anio, anioAnterior: l.anioAnterior }
  const g = (k: 'mes' | 'anio' | 'anioAnterior') => inf.pyg.grupos.filter((x) => x.codigo === '70').reduce((a, x) => a + x[k], 0)
  return { mes: g('mes'), anio: g('anio'), anioAnterior: g('anioAnterior') }
}
