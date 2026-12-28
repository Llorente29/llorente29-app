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

export const claseDe = (v: Pick<Version, 'account_id' | 'estado'>): Clase =>
  v.account_id === null ? 'biblioteca' : v.estado === 'vigente' ? 'vigor' : v.estado === 'borrador' ? 'borrador' : 'antes'

export const NOMBRE_CLASE: Record<Clase, string> = { vigor: 'En vigor', borrador: 'Borradores', biblioteca: 'Biblioteca', antes: 'Sustituidas' }

export const ORIGEN: Record<Version['origen'], string> = { cegid: 'De Cegid, sin comprobar', boletin: 'Leído del boletín', mano: 'Puesto a mano' }

export const estadoDe = (v: Version): { texto: string; tono: 'seguro' | 'duda' | 'neutro' } => {
  const c = claseDe(v)
  if (c === 'biblioteca') return { texto: 'Sin copiar', tono: 'neutro' }
  if (c === 'borrador') return { texto: 'Borrador', tono: 'duda' }
  if (c === 'antes') return { texto: 'Sustituida', tono: 'neutro' }
  return v.origen === 'cegid' ? { texto: 'En vigor, sin comprobar', tono: 'duda' } : { texto: 'En vigor', tono: 'seguro' }
}

export const vigencia = (v: Pick<Version, 'desde' | 'hasta'>) => `Desde el ${fechaLarga(v.desde)}${v.hasta ? ` hasta el ${fechaLarga(v.hasta)}` : ''}`

const cuantos = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`

/** La cuenta de la lista: el total y sus partes, que suman a la vista. */
export function frase(vs: readonly Version[]): string {
  if (vs.length === 0) return 'Ningún convenio todavía.'
  const n = (c: Clase) => vs.filter((v) => claseDe(v) === c).length
  const partes = [
    n('vigor') && cuantos(n('vigor'), 'en vigor', 'en vigor'),
    n('borrador') && cuantos(n('borrador'), 'borrador', 'borradores'),
    n('biblioteca') && `${n('biblioteca')} en la biblioteca, sin copiar`,
    n('antes') && cuantos(n('antes'), 'sustituida', 'sustituidas'),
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
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) ? n : null
}

export interface FilaComparada {
  employee_id: string; nombre: string; categoria: string | null; categoria_nombre: string | null; jornada: number | null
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

/** Quien hoy tiene sueldo de tabla y con la nueva se quedaría sin él: con uno solo, no se activa. */
export const sinSitio = (c: Comparacion): FilaComparada[] => c.filas.filter((f) => f.falta === 'categoria_desconocida' && f.antes !== null)

export function fraseComparacion(c: Comparacion): string {
  if (c.personas === 0) return 'Nadie tiene puesto este convenio: activarlo no cambia ninguna nómina.'
  const partes = [c.suben && `${c.suben} suben`, c.bajan && `${c.bajan} bajan`, c.igual && `${c.igual} se quedan igual`, c.por_mirar && `${c.por_mirar} por mirar`].filter(Boolean)
  return `${cuantos(c.personas, 'persona', 'personas')} con este convenio: ${partes.join(', ')}. Suben ${eurosExactos(c.sube_al_anio)} al año entre todas.`
}
