// src/modules/conta/laboral/nominas/anio.ts
//
// ASP6c · Las cuentas de «Nóminas de un trabajador» y de los tres totales, sin React ni base. Salen de las mismas filas que el mes (nom_mes_ver):
// sumar el año es sumar los meses. Solo nóminas mensuales: no hay todavía pagas aparte, atrasos ni tramitación.

import { MESES, calculadas, fuera, nombreCuota, sumaFilas, type DelRecibo, type Fila, type Mes, type Totales, type VistaMes } from './nominas'

export const MES_CORTO = MESES.map((m) => `${m[0].toUpperCase()}${m.slice(1, 3)}`)
const cent = (n: number): number => Math.round(n * 100)
export const suma = (ns: readonly number[]): number => ns.reduce((s, n) => s + cent(n), 0) / 100

/** Los años que se pueden mirar: de 2023 al del mes que viene. El de la dirección, si vale; si no, el de hoy. */
export function aniosQueHay(hoy: Mes): number[] {
  const ultimo = hoy.mes === 12 ? hoy.anio + 1 : hoy.anio
  return Array.from({ length: ultimo - 2023 + 1 }, (_, i) => ultimo - i)
}
export const leerAnio = (texto: string | null, hoy: Mes): number => (aniosQueHay(hoy).includes(Number(texto)) ? Number(texto) : hoy.anio)

/** Las calculadas de un tramo de meses (1 a 12), cada una con su mes. */
export interface DelMes extends Fila { mes: number }
export const hechasDelAnio = (meses: readonly VistaMes[], desde = 1, hasta = 12): DelMes[] =>
  meses.flatMap((v, i) => (i + 1 >= desde && i + 1 <= hasta ? calculadas(v).map((f) => ({ ...f, mes: i + 1 })) : []))

/** Lo que no está en las cifras: las nóminas sin calcular de los meses que ya han llegado. */
export function sinCalcular(meses: readonly VistaMes[], anio: number, hoy: Mes, desde = 1, hasta = 12, persona?: string): { n: number; meses: number[] } {
  let n = 0
  const cuales: number[] = []
  meses.forEach((v, i) => {
    if (i + 1 < desde || i + 1 > hasta || anio * 12 + i > hoy.anio * 12 + hoy.mes - 1) return
    const x = fuera(v).filter((f) => !persona || f.employee_id === persona).length
    if (x) { n += x; cuales.push(i + 1) }
  })
  return { n, meses: cuales }
}
export function fraseSinCalcular(s: { n: number; meses: number[] }): string {
  if (!s.n) return ''
  const nombres = s.meses.map((m) => MESES[m - 1])
  const cuales = nombres.length > 3 ? `${nombres.length} meses` : nombres.join(', ').replace(/, ([^,]+)$/, ' y $1')
  return `Fuera de estas cifras: ${s.n} ${s.n === 1 ? 'nómina sin calcular' : 'nóminas sin calcular'} (${cuales}).`
}
/** Los meses calculados que habría que volver a calcular: su cifra es la de antes. */
export const porRecalcular = (filas: readonly DelMes[]): number => filas.filter((f) => f.cambios.length).length

export const personas = (meses: readonly VistaMes[]): { id: string; nombre: string }[] => {
  const m = new Map<string, string>()
  for (const v of meses) for (const f of v.filas) m.set(f.employee_id, f.nombre)
  return [...m].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

export interface DePersona { id: string; nombre: string; totales: Totales; filas: DelMes[] }
export function porPersona(filas: readonly DelMes[]): DePersona[] {
  const m = new Map<string, DelMes[]>()
  for (const f of filas) m.set(f.employee_id, [...(m.get(f.employee_id) ?? []), f])
  return [...m].map(([id, fs]) => ({ id, nombre: fs[0].nombre, totales: sumaFilas(fs), filas: fs })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

// ── La tabla de conceptos por meses ──
export interface Renglon {
  clave: string
  texto: string
  clase: 'grupo' | 'linea' | 'suma'
  /** Un valor por columna; nulo: no hubo nómina ese mes (no es un cero). */
  valores: (number | null)[]
  total: number | null
  /** Son personas, no dinero. */
  cuenta?: boolean
}

export interface Cuota { recibo_id: string; contingencia: string; importe: number }

const grupo = (clave: string, texto: string): Renglon => ({ clave, texto, clase: 'grupo', valores: [], total: null })

/** Las filas de cada columna (mes) y, de ellas, un importe. Sin nóminas en el mes, hueco. */
function renglon(clave: string, texto: string, porColumna: readonly (readonly DelMes[])[], de: (f: DelMes) => number, clase: 'linea' | 'suma' = 'linea'): Renglon {
  const valores = porColumna.map((fs) => (fs.length ? suma(fs.map(de)) : null))
  return { clave, texto, clase, valores, total: suma(valores.map((v) => v ?? 0)) }
}

function conceptos(porColumna: readonly (readonly DelMes[])[], del: ReadonlyMap<string, DelRecibo>): Renglon[] {
  const nombres = new Map<string, string>()
  for (const fs of porColumna) for (const f of fs) for (const l of del.get(f.recibo_id!)?.lineas ?? []) if (l.clase !== 'deduccion') nombres.set(l.codigo, l.nombre)
  return [...nombres]
    .map(([codigo, nombre]) => renglon(`c:${codigo}`, nombre, porColumna, (f) => suma((del.get(f.recibo_id!)?.lineas ?? []).filter((l) => l.codigo === codigo && l.clase !== 'deduccion').map((l) => l.importe))))
    .sort((a, b) => (b.total ?? 0) - (a.total ?? 0) || a.texto.localeCompare(b.texto, 'es'))
}

const enColumnas = (filas: readonly DelMes[], meses: readonly number[]): DelMes[][] => meses.map((m) => filas.filter((f) => f.mes === m))

/** «Nóminas de un trabajador»: lo que gana, lo que se le descuenta cuota a cuota y el líquido. */
export function tablaDeTrabajador(filas: readonly DelMes[], meses: readonly number[], del: ReadonlyMap<string, DelRecibo>, cuotas: readonly Cuota[], detalle: boolean): Renglon[] {
  const col = enColumnas(filas, meses)
  const suyos = new Set(col.flat().map((f) => f.recibo_id))
  const contingencias = [...new Set(cuotas.filter((c) => suyos.has(c.recibo_id)).map((c) => c.contingencia))]
  const hayOtros = col.flat().some((f) => f.otros)
  return [
    grupo('g:gana', 'Lo que gana'),
    ...(detalle ? conceptos(col, del) : []),
    renglon('devengado', 'Devengado', col, (f) => f.devengado ?? 0, 'suma'),
    grupo('g:descuentos', 'Lo que se le descuenta'),
    ...(detalle
      ? contingencias.map((c) => renglon(`q:${c}`, nombreCuota(c), col, (f) => suma(cuotas.filter((q) => q.recibo_id === f.recibo_id && q.contingencia === c).map((q) => q.importe))))
      : [renglon('ss', 'Seguridad Social', col, (f) => f.ss_trabajador ?? 0)]),
    renglon('irpf', 'IRPF', col, (f) => f.irpf ?? 0),
    ...(hayOtros ? [renglon('otros', 'Otros descuentos', col, (f) => f.otros ?? 0)] : []),
    renglon('descuentos', 'Descuentos', col, (f) => suma([f.ss_trabajador ?? 0, f.irpf ?? 0, f.otros ?? 0]), 'suma'),
    renglon('liquido', 'Líquido', col, (f) => f.liquido ?? 0, 'suma'),
  ]
}

const INDEFINIDO = /^[123]/
const TEMPORAL = /^[45]/

/** «Totales con detalle»: el año de la empresa (o de una persona), mes a mes, con bases y personas. Las personas no se suman en el año. */
export function tablaConDetalle(filas: readonly DelMes[], meses: readonly number[], del: ReadonlyMap<string, DelRecibo>): Renglon[] {
  const col = enColumnas(filas, meses)
  const hay = (k: 'otros' | 'pago_delegado') => col.flat().some((f) => f[k])
  const base = (k: 'irpf' | 'comunes' | 'accidentes') => (f: DelMes) => del.get(f.recibo_id!)?.bases?.[k] ?? 0
  const gente = (clave: string, texto: string, si: (f: DelMes) => boolean, clase: 'linea' | 'suma' = 'linea'): Renglon =>
    ({ clave, texto, clase, cuenta: true, total: null, valores: col.map((fs) => (fs.length ? new Set(fs.filter(si).map((f) => f.employee_id)).size : null)) })
  const contrato = (f: DelMes) => del.get(f.recibo_id!)?.datos?.clave ?? ''
  return [
    grupo('g:ganan', 'Ganan'),
    ...conceptos(col, del),
    renglon('devengado', 'Devengado', col, (f) => f.devengado ?? 0, 'suma'),
    grupo('g:descuentan', 'Se les descuenta'),
    renglon('ss', 'Seguridad Social', col, (f) => f.ss_trabajador ?? 0),
    renglon('irpf', 'IRPF', col, (f) => f.irpf ?? 0),
    ...(hay('otros') ? [renglon('otros', 'Otros descuentos', col, (f) => f.otros ?? 0)] : []),
    renglon('liquido', 'Líquido', col, (f) => f.liquido ?? 0, 'suma'),
    grupo('g:empresa', 'La empresa, además'),
    renglon('cuotas', 'Cuotas de la empresa', col, (f) => f.ss_empresa ?? 0),
    ...(hay('pago_delegado') ? [renglon('delegado', 'Menos pago delegado', col, (f) => -(f.pago_delegado ?? 0))] : []),
    renglon('coste', 'Coste', col, (f) => f.coste ?? 0, 'suma'),
    grupo('g:bases', 'Bases'),
    renglon('b:irpf', 'Base de IRPF', col, base('irpf')),
    renglon('b:comunes', 'Base de comunes', col, base('comunes')),
    renglon('b:accidentes', 'Base de accidentes', col, base('accidentes')),
    grupo('g:personas', 'Personas'),
    gente('fijo', 'Con contrato fijo', (f) => INDEFINIDO.test(contrato(f))),
    gente('temporal', 'Con contrato temporal', (f) => TEMPORAL.test(contrato(f))),
    gente('discapacidad', 'Con discapacidad', (f) => (del.get(f.recibo_id!)?.discapacidad ?? 0) > 0),
    gente('nomina', 'En nómina', () => true, 'suma'),
  ]
}

// ── A medida ──
export interface ColumnaMedida { id: string; texto: string; de: (filas: readonly DelMes[], del: ReadonlyMap<string, DelRecibo>) => number; dias?: boolean }
const deFilas = (k: 'devengado' | 'liquido' | 'irpf' | 'ss_trabajador' | 'ss_empresa' | 'coste' | 'otros' | 'pago_delegado' | 'dias') => (fs: readonly DelMes[]) => suma(fs.map((f) => f[k] ?? 0))
const deBase = (k: 'irpf' | 'comunes' | 'accidentes') => (fs: readonly DelMes[], del: ReadonlyMap<string, DelRecibo>) => suma(fs.map((f) => del.get(f.recibo_id!)?.bases?.[k] ?? 0))

export const COLUMNAS_MEDIDA: { grupo: string; columnas: ColumnaMedida[] }[] = [
  { grupo: 'Lo que gana', columnas: [{ id: 'dias', texto: 'Días', de: deFilas('dias'), dias: true }, { id: 'devengado', texto: 'Devengado', de: deFilas('devengado') }, { id: 'otros', texto: 'Otros descuentos', de: deFilas('otros') }, { id: 'liquido', texto: 'Líquido', de: deFilas('liquido') }] },
  { grupo: 'IRPF', columnas: [{ id: 'base_irpf', texto: 'Base de IRPF', de: deBase('irpf') }, { id: 'irpf', texto: 'Retención', de: deFilas('irpf') }] },
  { grupo: 'Seguridad Social', columnas: [
    { id: 'base_comunes', texto: 'Base de comunes', de: deBase('comunes') }, { id: 'base_accidentes', texto: 'Base de accidentes', de: deBase('accidentes') },
    { id: 'ss_trabajador', texto: 'SS trabajador', de: deFilas('ss_trabajador') }, { id: 'ss_empresa', texto: 'SS empresa', de: deFilas('ss_empresa') },
    { id: 'ss_dos', texto: 'SS de los dos', de: (fs) => suma(fs.map((f) => suma([f.ss_trabajador ?? 0, f.ss_empresa ?? 0]))) },
    { id: 'delegado', texto: 'Pago delegado', de: deFilas('pago_delegado') },
  ] },
  { grupo: 'Coste', columnas: [{ id: 'coste', texto: 'Coste', de: deFilas('coste') }] },
]
export const MEDIDA_DE_ENTRADA = ['devengado', 'liquido', 'base_irpf', 'irpf', 'ss_trabajador', 'ss_empresa', 'coste']

/** Los conceptos que se han cobrado, para añadirlos como columna. */
export function columnasDeConcepto(filas: readonly DelMes[], del: ReadonlyMap<string, DelRecibo>): ColumnaMedida[] {
  const nombres = new Map<string, string>()
  for (const f of filas) for (const l of del.get(f.recibo_id!)?.lineas ?? []) if (l.clase !== 'deduccion') nombres.set(l.codigo, l.nombre)
  return [...nombres].sort((a, b) => a[1].localeCompare(b[1], 'es')).map(([codigo, texto]) => ({
    id: `c:${codigo}`, texto,
    de: (fs, d) => suma(fs.flatMap((f) => (d.get(f.recibo_id!)?.lineas ?? []).filter((l) => l.codigo === codigo && l.clase !== 'deduccion').map((l) => l.importe))),
  }))
}
