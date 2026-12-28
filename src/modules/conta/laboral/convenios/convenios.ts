// src/modules/conta/laboral/convenios/convenios.ts
//
// ASP7 · Lo puro de Laboral › «Convenios»: qué es cada versión, cómo se agrupan sus importes por categoría y qué impide activar.
// Un convenio es un código; cada versión dice lo que se paga desde un día. Sin cuenta, la biblioteca leída del boletín.

import { eurosExactos, fechaLarga } from '@/modules/conta/lib/formato'

export interface Version {
  id: string
  account_id: string | null
  convenio_codigo: string
  codigo_oficial: string | null
  nombre: string
  desde: string
  desde_supuesto: boolean
  hasta: string | null
  estado: 'borrador' | 'vigente' | 'sustituida'
  origen: 'cegid' | 'boletin' | 'mano'
  boletin: string | null
  enlace: string | null
  nota: string | null
  categorias: number
}

export interface Importe {
  version_id: string
  categoria: string
  categoria_nombre: string | null
  grupo_profesional: string | null
  grupo_cotizacion: number | null
  concepto_codigo: string
  concepto_nombre: string | null
  importe: number | null
  unidad: 'mes' | 'dia' | 'hora' | 'anio' | 'paga' | 'unidad'
  cada_mes: boolean
  meses: number
  modo_pago: string | null
  pagina: string | null
  duda: string | null
}

export interface Paga { orden: number; nombre: string; devengo_desde: string | null; devengo_hasta: string | null; dia_pago: string | null; dias: number; pagina: string | null; duda: string | null }
export interface Regla { clave: string; valor: Record<string, unknown>; articulo: string | null; pagina: string | null; texto: string | null; duda: string | null }

export type Clase = 'vigor' | 'borrador' | 'biblioteca' | 'antes'

type DeTabla = Pick<Version, 'id' | 'account_id' | 'estado' | 'convenio_codigo' | 'desde' | 'hasta'>
/** Una tabla activada no siempre rige: rige la que empezó la última, si no ha acabado (como _lab_convenio_version_en). */
export type Rige = 'hoy' | 'futura' | 'acabada' | 'superada'
export function rige(v: DeTabla, todas: readonly DeTabla[], hoy: string): Rige {
  if (todas.some((x) => x.id !== v.id && x.estado === 'vigente' && x.account_id === v.account_id && x.convenio_codigo === v.convenio_codigo && x.desde > v.desde && x.desde <= hoy)) return 'superada'
  if (v.hasta !== null && v.hasta < hoy) return 'acabada'
  return v.desde > hoy ? 'futura' : 'hoy'
}

export function claseDe(v: DeTabla, todas: readonly DeTabla[], hoy: string): Clase {
  if (v.account_id === null) return 'biblioteca'
  if (v.estado === 'borrador') return 'borrador'
  if (v.estado !== 'vigente') return 'antes'
  const r = rige(v, todas, hoy)
  return r === 'hoy' || r === 'futura' ? 'vigor' : 'antes'
}

/** La tabla activada del mismo convenio que empieza después: seguirá mandando sobre este borrador desde su día. */
export const posterior = (v: DeTabla, todas: readonly DeTabla[]): DeTabla | null =>
  todas.filter((x) => x.id !== v.id && x.estado === 'vigente' && x.account_id === v.account_id && x.convenio_codigo === v.convenio_codigo && x.desde > v.desde)
    .sort((a, b) => a.desde.localeCompare(b.desde))[0] ?? null

/** Si se quita, ¿queda otra que vuelva a valer? La sustituida de ese mismo día, o una activada anterior. */
export const quedaOtra = (v: DeTabla, todas: readonly DeTabla[]): boolean =>
  todas.some((x) => x.id !== v.id && x.account_id === v.account_id && x.convenio_codigo === v.convenio_codigo && (x.estado === 'vigente' ? x.desde <= v.desde : x.estado === 'sustituida' && x.desde === v.desde))

export const NOMBRE_CLASE: Record<Clase, string> = { vigor: 'Activadas', borrador: 'Borradores', biblioteca: 'Biblioteca', antes: 'Ya no rigen' }

export const ORIGEN: Record<Version['origen'], string> = { cegid: 'De Cegid, sin comprobar', boletin: 'Leído del boletín', mano: 'Puesto a mano' }

export function estadoDe(v: Version, todas: readonly DeTabla[], hoy: string): { texto: string; tono: 'seguro' | 'duda' | 'neutro' } {
  if (v.account_id === null) return { texto: 'Sin copiar', tono: 'neutro' }
  if (v.estado === 'borrador') return { texto: 'Borrador', tono: 'duda' }
  if (v.estado !== 'vigente') return { texto: 'Sustituida', tono: 'neutro' }
  const r = rige(v, todas, hoy)
  if (r === 'superada') return { texto: 'Anterior', tono: 'neutro' }
  if (r === 'acabada') return { texto: 'Acabada', tono: 'duda' }
  if (r === 'futura') return { texto: 'Aún no empieza', tono: 'neutro' }
  return v.origen === 'cegid' ? { texto: 'En vigor, sin comprobar', tono: 'duda' } : { texto: 'En vigor', tono: 'seguro' }
}

export const vigencia = (v: Pick<Version, 'desde' | 'hasta'>) => `Desde el ${fechaLarga(v.desde)}${v.hasta ? ` hasta el ${fechaLarga(v.hasta)}` : ''}`

const cuantos = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

/** La cuenta de la lista: el total y sus partes, que suman a la vista. */
export function frase(vs: readonly Version[], hoy: string): string {
  if (vs.length === 0) return 'Ningún convenio todavía.'
  const n = (c: Clase) => vs.filter((v) => claseDe(v, vs, hoy) === c).length
  const partes = [
    n('vigor') && cuantos(n('vigor'), 'activada', 'activadas'),
    n('borrador') && cuantos(n('borrador'), 'borrador', 'borradores'),
    n('biblioteca') && `${n('biblioteca')} en la biblioteca, sin copiar`,
    n('antes') && cuantos(n('antes'), 'que ya no rige', 'que ya no rigen'),
  ].filter(Boolean)
  return `${cuantos(vs.length, 'tabla de convenio', 'tablas de convenio')}: ${partes.join(', ')}. Vale para todo el despacho, no solo para la empresa abierta.`
}

export interface Categoria {
  categoria: string
  nombre: string
  grupo: string | null
  cotizacion: number | null
  base: Importe | null
  /** Lo demás que se cobra cada mes, incluido lo que vale para todas. */
  fijo: Importe[]
  /** Lo que solo se paga si pasa (hora extra, dietas). */
  siPasa: Importe[]
}

/** «salario_base» en lo leído del boletín y lo propio; «1» en lo que trae Cegid. */
const esBase = (i: Importe) => i.concepto_codigo === 'salario_base' || /^salario base$/i.test((i.concepto_nombre ?? '').trim())

const porTexto = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true })

/** Los importes por categoría. Lo de «*» vale para todas, salvo que la categoría diga otra cosa (igual que _lab_convenio_filas). */
export function porCategoria(importes: readonly Importe[]): { categorias: Categoria[]; comunes: Importe[] } {
  const comunes = importes.filter((i) => i.categoria === '*')
  const de = new Map<string, Importe[]>()
  for (const i of importes) if (i.categoria !== '*') de.set(i.categoria, [...(de.get(i.categoria) ?? []), i])
  const categorias = [...de.entries()].map(([categoria, suyos]): Categoria => {
    const todas = [...suyos, ...comunes.filter((c) => !suyos.some((s) => s.concepto_codigo === c.concepto_codigo))]
    const base = todas.find(esBase) ?? null
    return {
      categoria,
      nombre: suyos.find((s) => s.categoria_nombre)?.categoria_nombre ?? categoria,
      grupo: suyos.find((s) => s.grupo_profesional)?.grupo_profesional ?? null,
      cotizacion: suyos.find((s) => s.grupo_cotizacion !== null)?.grupo_cotizacion ?? null,
      base,
      fijo: todas.filter((i) => i.cada_mes && i !== base).sort((a, b) => porTexto(a.concepto_codigo, b.concepto_codigo)),
      siPasa: todas.filter((i) => !i.cada_mes).sort((a, b) => porTexto(a.concepto_codigo, b.concepto_codigo)),
    }
  }).sort((a, b) => porTexto(a.categoria, b.categoria))
  return { categorias, comunes: [...comunes].sort((a, b) => porTexto(a.concepto_codigo, b.concepto_codigo)) }
}

const POR: Record<Importe['unidad'], string> = { mes: 'al mes', dia: 'al día', hora: 'la hora', anio: 'al año', paga: 'por paga', unidad: 'cada vez' }

export function textoImporte(i: Importe | null): string {
  if (!i || i.importe === null) return 'sin importe'
  return `${eurosExactos(i.importe)} ${POR[i.unidad]}${i.cada_mes && i.meses !== 12 ? `, ${i.meses} meses` : ''}`
}

export const nombreConcepto = (i: Importe) => {
  const n = i.concepto_nombre?.trim() || i.concepto_codigo
  return n === n.toUpperCase() ? n.charAt(0) + n.slice(1).toLowerCase() : n
}

export function buscarCategorias(cs: readonly Categoria[], q: string): Categoria[] {
  const limpio = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const t = limpio(q.trim())
  return t ? cs.filter((c) => limpio(`${c.categoria} ${c.nombre} ${c.grupo ?? ''}`).includes(t)) : [...cs]
}

/** «06-20» → «20 de junio». */
export function mesDia(t: string | null): string {
  if (!t) return 'No lo dice'
  const [m, d] = t.split('-').map(Number)
  const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  return `${d} de ${meses[m - 1]}`
}

export const NOMBRE_REGLA: Record<string, string> = {
  jornada: 'Jornada', antiguedad: 'Antigüedad', complemento_it: 'Complemento en las bajas', vacaciones: 'Vacaciones', prueba: 'Periodo de prueba',
  preaviso: 'Preaviso', hora_extra: 'Horas extra', nocturnidad: 'Nocturnidad', festivo: 'Festivos', actualizacion: 'Subida de cada año', absorcion: 'Compensación y absorción',
}

/** Lo que dice una regla: su texto y, si no lo tiene, las cifras guardadas. */
export function textoRegla(r: Regla): string {
  if (r.texto) return r.texto
  const v = r.valor as Record<string, number | undefined>
  const trozos = [
    v.horas_anio && `${v.horas_anio.toLocaleString('es-ES')} horas al año`,
    v.horas_semana && `${v.horas_semana} a la semana`,
    v.horas_dia && `${v.horas_dia.toLocaleString('es-ES')} al día`,
    v.dias && `${v.dias} días`,
    v.recargo_pct !== undefined && `recargo del ${v.recargo_pct} %`,
    v.pct !== undefined && `${v.pct.toLocaleString('es-ES')} %`,
  ].filter(Boolean)
  return trozos.join(', ') || 'Guardada sin texto.'
}

/** «3,5» → 3.5; vacío → 0; lo que no es un número, null. */
export function numeroDe(t: string): number | null {
  const s = t.replace(/[%€\s]/g, '')
  if (!s) return 0
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s)
  return Number.isFinite(n) ? n : null
}

export interface FilaComparada {
  employee_id: string; nombre: string; categoria: string | null; categoria_nombre: string | null; categoria_nueva?: string | null; jornada: number | null
  antes: number | null; luego: number | null; cobra: number | null; sube: number | null; absorbe: number | null; falta: string | null
}
export interface Comparacion {
  personas: number; suben: number; bajan: number; igual: number; por_mirar: number; sube_al_anio: number
  atrasos_desde: string | null; antes: string | null; dudas: string[]; filas: FilaComparada[]
}

export const FALTA: Record<string, string> = {
  sin_categoria: 'No tiene categoría puesta',
  categoria_desconocida: 'Su categoría no está en esta tabla',
  sin_jornada: 'Falta su jornada',
  no_se_calcula: 'Esta categoría no se sabe calcular al año',
  sueldo_sin_confirmar: 'Su sueldo está sin confirmar',
  sin_tabla_antes: 'No había tabla con la que comparar',
}

/** Quien cobra por la tabla y con la nueva se quedaría sin sueldo (su categoría no está, o no se sabe calcular): con uno solo, no se activa. */
export const sinSitio = (c: Comparacion): FilaComparada[] =>
  c.filas.filter((f) => f.antes !== null && f.cobra === null && (f.falta === 'categoria_desconocida' || f.falta === 'no_se_calcula'))

/** Con sueldo pactado por debajo de la tabla: activarla no les sube nada, hay que subírselo en su ficha. */
export const pactadoCorto = (f: FilaComparada): boolean => f.cobra !== null && f.sube !== null && f.sube > 0

export function fraseComparacion(c: Comparacion): string {
  if (c.personas === 0) return 'Nadie tiene puesto este convenio: activarlo no cambia ninguna nómina.'
  const cortos = c.filas.filter(pactadoCorto)
  const falta = cortos.reduce((t, f) => t + (f.sube ?? 0), 0)
  const suben = c.suben - cortos.length
  const partes = [suben && `${suben} suben`, cortos.length && `${cortos.length} con sueldo pactado por debajo`, c.bajan && `${c.bajan} bajan`, c.igual && `${c.igual} se quedan igual`, c.por_mirar && `${c.por_mirar} por mirar`].filter(Boolean)
  return `${cuantos(c.personas, 'persona', 'personas')} con este convenio: ${partes.join(', ')}.`
    + (suben ? ` Suben ${eurosExactos(c.sube_al_anio - falta)} al año.` : '')
    + (cortos.length ? ` A los de sueldo pactado les faltan ${eurosExactos(falta)} al año para llegar a la tabla: hay que subírselo en su ficha, la nómina no lo hace sola.` : '')
}

/** Lo que se manda a lab_convenio_guardar, con los nombres que lee _lab_convenio_poner. */
export const paraGuardar = (importes: readonly Importe[]) => importes.map((i) => ({
  categoria: i.categoria, nombre: i.categoria_nombre, grupo_profesional: i.grupo_profesional, grupo_cotizacion: i.grupo_cotizacion, concepto: i.concepto_codigo,
  concepto_nombre: i.concepto_nombre, importe: i.importe, unidad: i.unidad, cada_mes: i.cada_mes, meses: i.meses, pagina: i.pagina, duda: i.duda,
}))
