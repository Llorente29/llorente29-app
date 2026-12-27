// NOM1c · Lo que le toca a una persona por la tabla de su convenio un día concreto. Puro: las tablas llegan de _lab_convenio_tablas (20261227T2200), ya con la que
// rige cada día y solo con lo que se cobra todos los meses. Una tabla en borrador no llega nunca aquí.
//
// Lo de la tabla es de jornada completa. Quien lo usa (bruto.ts) lo lleva a la jornada de la persona, a sus días y a sus pagas.

import { DatoMalo, Fraccion } from './formulas.ts'

/** mes: por cada mensualidad. dia: por cada día natural. anio: el año entero, con sus pagas dentro. hora, y paga (lo que vale cada paga extra, no el mes): aún no se calculan. */
export type UnidadConvenio = 'mes' | 'dia' | 'hora' | 'anio' | 'paga'
export interface ImporteConvenio { concepto: string; nombre: string | null
  /** Nulo: la tabla nombra el concepto y no dice cuánto. */
  importe: number | string | null; unidad: UnidadConvenio
  /** Cuántos meses al año se cobra: el plus de hostelería de Madrid, once. */
  meses: number }
export interface PagaConvenio { nombre: string
  /** Los conceptos que la forman. Nulo: los que dicen que entran en las pagas. */
  conceptos: string[] | null
  dias: number
  /** Si el convenio las reparte en cada mes. Nulo: no lo dice. */
  prorratea: boolean | null }
export interface AntiguedadConvenio {
  /** no: el convenio la quitó. veces: el importe de la tabla, tantas veces. porcentaje: del sueldo base. */
  tipo: 'no' | 'veces' | 'porcentaje'
  /** De menos a más años. El último cumplido es el que vale; no se suman. */
  tramos: { anios: number; valor: number }[]
  /** Desde cuándo se cobra al cumplirlos. Nulo: no se sabe; cuenta desde ese día y se avisa. */
  cuenta: 'dia' | 'mes' | 'mes_siguiente' | null
}
export interface TablaConvenio {
  codigo: string
  /** Nula: la persona no tiene categoría. */
  categoria: string | null
  desde: string
  hasta: string | null
  grupo: number | null
  /** Vacío: esa categoría no está en la tabla. */
  importes: ImporteConvenio[]
  pagas: PagaConvenio[]
  antiguedad: AntiguedadConvenio | null
  /** cegid: la trajo el volcado y nadie la ha contrastado. */
  origen?: 'cegid' | 'boletin' | 'mano'
  /** Cegid no decía desde cuándo vale: la fecha es supuesta y con ella no se paga a nadie. */
  desde_supuesto?: boolean
}
/** Lo que sale de la tabla, con la forma de lo que se guarda en la persona. */
export interface FilaDeTabla { concepto_codigo: string; importe: string; periodicidad: 'mes'; origen: 'convenio'; vigente_desde: string; vigente_hasta: null; lote_id: null
  tabla: TablaConvenio; unidad: UnidadConvenio; meses: number }

const enEspanol = (f: string): string => f.split('-').reverse().join('/')
/** Con cuatro decimales, que las tablas no pasan de ahí, para volver a leerlo. */
const texto = (f: Fraccion): string => { const x = f.por(Fraccion.de(10000n)).sinDecimales().n; return `${x / 10000n}.${String(x % 10000n).padStart(4, '0')}` }

/** La tabla de ese convenio y esa categoría que rige ese día, o por qué no hay. */
export function tablaDelDia(tablas: readonly TablaConvenio[], codigo: string | null, categoria: string | null, dia: string): { tabla: TablaConvenio } | { falta: string } {
  if (!codigo) return { falta: 'Tampoco se sabe su convenio.' }
  const suyas = tablas.filter((t) => t.codigo === codigo)
  if (!suyas.length) return { falta: `Su convenio (${codigo}) no tiene ninguna tabla en vigor.` }
  const delDia = suyas.filter((t) => t.desde <= dia && (t.hasta === null || t.hasta >= dia))
  if (!delDia.length) return { falta: `Su convenio (${codigo}) no tiene tabla en vigor el ${enEspanol(dia)}.` }
  if (!categoria) return { falta: 'Falta su categoría: sin ella no se sabe qué le toca por convenio.' }
  const tabla = delDia.find((t) => t.categoria === categoria)
  if (tabla?.desde_supuesto) return { falta: `La tabla de su convenio (${codigo}) vino de Cegid y no dice desde cuándo vale: hay que ponerle fecha.` }
  if (!tabla?.importes.length) return { falta: `Su categoría (${categoria}) no está en la tabla de su convenio.` }
  return { tabla }
}

/** Lo que le toca de esa tabla ese día. `anios` dice los cumplidos en una fecha; `raiz`, el concepto de base del que nace uno. */
export function filasDeTabla(tabla: TablaConvenio, dia: string, anios: (fecha: string) => number, raiz: (codigo: string) => string | null): FilaDeTabla[] {
  const filas: FilaDeTabla[] = []
  const fila = (i: ImporteConvenio, importe: string): FilaDeTabla => ({
    concepto_codigo: i.concepto, importe, periodicidad: 'mes', origen: 'convenio', vigente_desde: tabla.desde, vigente_hasta: null, lote_id: null, tabla, unidad: i.unidad, meses: i.meses,
  })
  const regla = tabla.antiguedad, base = tabla.importes.find((i) => raiz(i.concepto) === 'salario_base')
  const primero = `${dia.slice(0, 8)}01`, siguiente = new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)), 0)).toISOString().slice(0, 10)
  const cuando = regla?.cuenta === 'mes_siguiente' ? primero : regla?.cuenta === 'mes' ? siguiente : dia
  const tramo = regla && regla.tipo !== 'no' ? [...regla.tramos].sort((a, b) => a.anios - b.anios).filter((t) => t.anios <= anios(cuando)).at(-1) : undefined
  if (regla?.tipo === 'veces' && !tabla.importes.some((i) => raiz(i.concepto) === 'antiguedad')) throw new DatoMalo('Su convenio paga antigüedad y en la tabla falta cuánto es para su categoría.')
  for (const i of tabla.importes) {
    if (i.importe === null) throw new DatoMalo(`En la tabla de su convenio falta el importe de «${i.nombre ?? i.concepto}».`)
    if (i.unidad === 'hora') throw new DatoMalo('Su convenio paga por horas: aún no se busca solo en la tabla.')
    if (i.unidad === 'paga') throw new DatoMalo(`La tabla de su convenio dice lo que vale cada paga («${i.nombre ?? i.concepto}»): aún no se busca solo en ella.`)
    if (raiz(i.concepto) !== 'antiguedad') { filas.push(fila(i, String(i.importe))); continue }
    if (!regla) throw new DatoMalo('La tabla de su convenio lleva antigüedad y no dice cada cuántos años.')
    if (tramo && regla.tipo === 'veces') filas.push(fila(i, texto(Fraccion.leer(i.importe).por(Fraccion.leer(tramo.valor)))))
  }
  if (tramo && base && base.importe !== null && regla?.tipo === 'porcentaje') {
    filas.push(fila({ ...base, concepto: 'antiguedad', nombre: null }, texto(Fraccion.centimos(Fraccion.leer(base.importe).por(Fraccion.leer(tramo.valor)).entre(Fraccion.de(100n)).aCentimos()))))
  }
  return filas
}

/** Cuántas mensualidades hay en el año, contando las pagas que llevan el concepto. */
const mensualidades = (f: FilaDeTabla, entra: (paga: PagaConvenio) => boolean): Fraccion => Fraccion.de(BigInt(360 + f.tabla.pagas.filter(entra).reduce((s, p) => s + p.dias, 0))).entre(Fraccion.de(30n))

/** Lo que vale en un mes entero de tantos días, a jornada completa. */
export function alMes(f: FilaDeTabla, diasMes: number, entra: (paga: PagaConvenio) => boolean): Fraccion {
  const importe = Fraccion.leer(f.importe)
  if (f.unidad === 'dia') return importe.por(Fraccion.de(BigInt(diasMes)))
  if (f.unidad === 'anio') return importe.entre(mensualidades(f, entra))
  return importe
}
/** Lo que pone en una paga, a jornada completa. Una mensualidad son 30 días. */
export function enLaPaga(f: FilaDeTabla, paga: PagaConvenio, entra: (paga: PagaConvenio) => boolean): Fraccion {
  const dias = Fraccion.de(BigInt(paga.dias))
  return f.unidad === 'dia' ? Fraccion.leer(f.importe).por(dias) : alMes(f, 30, entra).por(dias).entre(Fraccion.de(30n))
}
