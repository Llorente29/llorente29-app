// src/modules/conta/erp10/cuadreVista.ts
//
// CN4 · Lo puro de la pantalla del cuadre con ERP10: cómo se dicen en palabras el estado, el libro, el campo y los valores,
// y cómo se ordena y se agrupa lo que devuelve conta_erp10_cuadre_ver. Regla 7: aquí nada se oculta, solo se ordena.

import { fraseDelCuadre } from '../../../../supabase/functions/_shared/erp10CuadreAsientos'

export type EstadoCuadre = 'cuadra' | 'no_cuadra' | 'no_se_pudo'

export interface PasadaCuadre {
  id: string
  noche: string
  origen: 'noche' | 'ahora'
  ejercicios: number[]
  estado: EstadoCuadre
  motivo: string | null
  recuentos: Record<string, number>
  diferencias: number
  empezado_en: string
  terminado_en: string | null
}

export interface DiferenciaVista {
  clave: string
  nivel: 1 | 2 | 3
  libro: string
  ejercicio: number
  trimestre: number | null
  actividad: number | null
  numero: number | null
  campo: string
  valor_sumied: string | null
  valor_erp10: string | null
  diferencia: number | null
  origen: 'sumied' | 'erp10' | null
  doc_id: string | null
  presentado: boolean
  gravedad: 1 | 2 | 3
  vista_desde: string
  vista_ultima: string
  resuelta_en: string | null
  /** CN5a · En una sociedad, el n.º de la factura (una fila por factura). */
  factura?: string | null
  /** CN5b · De un cobro o de un asiento de una sociedad, su concepto (o por qué falta). */
  detalle?: string | null
}

/** CN5b · De la última pasada de una sociedad: un saldo que no es igual, o algo que espera a pasar a ERP10. Importes en céntimos. */
export interface FilaDetalleSociedad {
  tipo: 'saldo' | 'espera'
  ejercicio: number
  orden: number
  cuenta: string | null
  fecha: string | null
  /** El nombre de la cuenta, o qué es lo que espera. */
  que: string | null
  sumied: number | null
  erp10: number | null
  /** De un saldo, los asientos de los que viene; de lo que espera, por qué. */
  motivo: string | null
}

export interface CuadreEmpresa {
  ultima: PasadaCuadre | null
  abiertas: DiferenciaVista[]
  resueltas: DiferenciaVista[]
}

export const TEXTO_ESTADO: Record<EstadoCuadre, string> = { cuadra: 'Cuadra', no_cuadra: 'No cuadra', no_se_pudo: 'No se pudo cuadrar' }

/** Cuadra (verde), no cuadra (ámbar/rojo) o no se pudo (gris): sin pasada, nada que decir todavía. */
export function tonoDelEstado(e: EstadoCuadre | null): 'ok' | 'mal' | 'aviso' | 'nada' {
  if (e === 'cuadra') return 'ok'
  if (e === 'no_cuadra') return 'mal'
  if (e === 'no_se_pudo') return 'aviso'
  return 'nada'
}

const LIBROS: Record<string, string> = {
  emitida: 'Emitidas', recibida: 'Recibidas', otro_ingreso: 'Otros ingresos', otro_gasto: 'Otros gastos', modelo303: 'Modelo 303', modelo130: 'Modelo 130',
  cobro: 'Cobros y pagos', asiento: 'Otros asientos',
}
export const nombreDeLibro = (l: string): string => LIBROS[l] ?? l

export const GRAVEDAD: Record<number, { titulo: string; apoyo: string }> = {
  1: { titulo: 'Trimestre ya presentado', apoyo: 'Lo más grave: lo presentado no coincide con ERP10.' },
  2: { titulo: 'Casillas de un modelo', apoyo: 'La cifra que saldría en el modelo no es la misma.' },
  3: { titulo: 'Documentos', apoyo: 'Facturas, gastos, cobros o asientos que no son iguales a uno y otro lado.' },
}

const CAMPOS: Record<string, string> = {
  solo_sumied: 'Está en Sumied y no en ERP10', solo_erp10: 'Está en ERP10 y no en Sumied', sin_numero: 'Sin número de ERP10',
  sin_clave_erp10: 'Sin clave de ERP10', base_total: 'Base total', cuota_total: 'Cuota total', tipo_factura: 'Tipo de factura', clave340: 'Clave 340',
  recargo_eq: 'Marca de recargo de equivalencia', prorrata: 'Marca de prorrata del I.V.A.', criterio_caja: 'Marca de criterio de caja', gasto: 'Lo que va al gasto', iva_gasto: 'I.V.A. que va al gasto', iva_ingreso: 'I.V.A. que cuenta como ingreso',
  fecha: 'Fecha', nif: 'NIF', factura: 'N.º de factura', grupo: 'Grupo', grupos: 'Grupos', suplido: 'Suplido', importe_grupos: 'Importe de los grupos',
  sin_asiento: 'Emitida sin su asiento validado en el libro', distinta: 'No coincide', sin_libro: 'Su asiento está en Sumied, pero no está en el libro de emitidas', sin_saber: 'En ERP10, sin saber si es emitida o recibida',
  solo_cegid: 'Está en la facturación de Cegid, y ni en ERP10 ni en Sumied', salto: 'Falta ese número: no está ni en Sumied ni en ERP10',
  'retencion.base': 'Retención: base', 'retencion.cuota': 'Retención: cuota', 'retencion.pct': 'Retención: %',
}
export function nombreDeCampo(c: string, libro?: string): string {
  if (c === 'sin_libro' && libro === 'recibida') return 'Su asiento está en Sumied, pero no está en el libro de recibidas'
  if (c === 'sin_asiento' && libro === 'cobro') return 'El cobro está en Sumied y no tiene su asiento'
  if (CAMPOS[c]) return CAMPOS[c]
  const t = /^tramo\.(.+)\.(base|cuota|recargo|pct)$/.exec(c)
  if (t) return `Tramo ${t[1]}: ${t[2] === 'pct' ? '%' : t[2]}`
  if (c.startsWith('clave_repetida_')) return `Clave repetida en ${c.endsWith('sumied') ? 'Sumied' : 'ERP10'}`
  return c
}

/** ¿El campo es un importe guardado en céntimos? (los % y los textos no.) */
export function esImporte(campo: string, nivel: number): boolean {
  if (/(^|\.)pct$/.test(campo)) return false
  if (nivel === 2) return true
  // En lo que está a un solo lado, el valor es el total del documento.
  if (['solo_sumied', 'solo_erp10', 'sin_numero', 'sin_asiento', 'sin_libro', 'sin_saber'].includes(campo)) return true
  return /(^|\.)(base|cuota|recargo|total|importe|suplido|importe_grupos|gasto|iva_gasto|iva_ingreso)$|_total$/.test(campo) || campo === 'total'
}

const EUROS = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })
export function euros(centimos: number): string { return EUROS.format(centimos / 100) }

/** El valor tal como se enseña: importes en euros (venían en céntimos), lo demás tal cual; sin dato, «—». */
export function valorEnPalabras(v: string | null, campo: string, nivel: number): string {
  if (v === null || v === '') return '—'
  if (esImporte(campo, nivel) && /^-?\d+$/.test(v)) return euros(Number(v))
  return v
}

export const periodoEnPalabras = (d: Pick<DiferenciaVista, 'ejercicio' | 'trimestre'>): string => (d.trimestre ? `${d.trimestre}T ${d.ejercicio}` : String(d.ejercicio))

/** Ordena por gravedad (la 1 primero), luego ejercicio, libro, trimestre y número. No quita ninguna. */
export function ordenarDiferencias(xs: readonly DiferenciaVista[]): DiferenciaVista[] {
  return [...xs].sort((a, b) => a.gravedad - b.gravedad || a.ejercicio - b.ejercicio || a.nivel - b.nivel || a.libro.localeCompare(b.libro)
    || (a.trimestre ?? 9) - (b.trimestre ?? 9) || (a.numero ?? 0) - (b.numero ?? 0) || a.campo.localeCompare(b.campo))
}

export function agruparPorGravedad(xs: readonly DiferenciaVista[]): { gravedad: 1 | 2 | 3; filas: DiferenciaVista[] }[] {
  const o = ordenarDiferencias(xs)
  return ([1, 2, 3] as const).map((g) => ({ gravedad: g, filas: o.filter((x) => x.gravedad === g) })).filter((g) => g.filas.length > 0)
}

/** Cuántos documentos mira cada lado: suma de los recuentos «<libro>.sumied» / «.erp10» de los cuatro libros. */
export function documentosMirados(r: Record<string, number>): { sumied: number; erp10: number } {
  const lado = (l: 'sumied' | 'erp10') => ['emitida', 'recibida', 'otro_ingreso', 'otro_gasto'].reduce((n, x) => n + (r[`${x}.${l}`] ?? 0), 0)
  return { sumied: lado('sumied'), erp10: lado('erp10') }
}

/** CN5a · ¿Es la pasada de una sociedad? Su cuadre cuenta facturas (iguales, distintas y a un solo lado), no campos. */
export const esDeSociedad = (p: Pick<PasadaCuadre, 'recuentos'> | null): boolean => p?.recuentos?.['emitida.iguales'] !== undefined

/** Dónde se arregla una diferencia. En una sociedad depende de qué le pasa a la factura; en estimación, de dónde nació. */
export function dondeSeCorrige(d: Pick<DiferenciaVista, 'campo' | 'origen' | 'factura'> & { libro?: string }): string {
  if (d.factura && d.origen === 'erp10') {
    // Lo que se trajo de ERP10 es de ERP10: manda él.
    if (d.campo === 'solo_sumied') return 'En Sumied: se trajo de ERP10 y allí ya no está'
    if (d.campo === 'distinta') return 'En Sumied: dejarlo como está en ERP10'
  }
  if (d.campo === 'solo_sumied' && d.factura) return 'En «Salida a ERP10»: mandarla, o meterla a mano en ERP10'
  if (d.campo === 'solo_erp10' && d.factura) return 'En «Traer lo nuevo de ERP10»'
  if (d.campo === 'sin_libro') return `En Sumied: ponerla en el libro de ${d.libro === 'recibida' ? 'recibidas' : 'emitidas'}`
  if (d.campo === 'solo_cegid') return 'En ERP10: pasarla de la facturación a la contabilidad'
  if (d.campo === 'salto') return 'Buscar qué pasó con ese número'
  if (d.campo === 'sin_asiento') return d.libro === 'cobro' ? 'En Sumied: hacer su asiento' : 'En Sumied: validar su asiento'
  return d.origen === 'erp10' ? 'En ERP10' : d.origen === 'sumied' ? 'En Sumied' : 'según el caso'
}

/** CN5b · Lo que espera a pasar a ERP10, junto por su porqué: cuántos y cuánto suman. Los más, primero. */
export function agruparEsperas(xs: readonly FilaDetalleSociedad[]): { motivo: string; total: number; filas: FilaDetalleSociedad[] }[] {
  const m = new Map<string, FilaDetalleSociedad[]>()
  for (const x of xs) { if (x.tipo === 'espera') m.set(x.motivo ?? '', [...(m.get(x.motivo ?? '') ?? []), x]) }
  return [...m].map(([motivo, filas]) => ({ motivo, filas, total: filas.reduce((a, f) => a + (f.sumied ?? 0), 0) })).sort((a, b) => b.filas.length - a.filas.length || a.motivo.localeCompare(b.motivo))
}

/** Las abiertas de años que la última pasada no miró («Cuadrar ahora» en una sociedad mira solo el año en curso). */
export const deOtrosAnios = (c: Pick<CuadreEmpresa, 'ultima' | 'abiertas'>): DiferenciaVista[] =>
  c.ultima && c.ultima.estado !== 'no_se_pudo' ? c.abiertas.filter((d) => !c.ultima!.ejercicios.includes(d.ejercicio)) : []

/** El estado de la empresa: el de la última pasada, salvo que quede algo abierto de un año que esa pasada no miró. */
export function estadoDelCuadre(c: CuadreEmpresa | null | undefined): EstadoCuadre | null {
  if (!c?.ultima) return null
  return c.ultima.estado === 'cuadra' && deOtrosAnios(c).length > 0 ? 'no_cuadra' : c.ultima.estado
}

/** La frase de una empresa: la de su última pasada, y lo que sigue abierto de los años que no miró. */
export function fraseDeLaEmpresa(c: CuadreEmpresa): string {
  const xs = deOtrosAnios(c)
  if (!xs.length) return fraseDeLaPasada(c.ultima)
  const anios = [...new Set(xs.map((d) => d.ejercicio))].sort((a, b) => a - b).join(' y ')
  return `${fraseDeLaPasada(c.ultima)} De ${anios}, que esta pasada no ha mirado, ${xs.length === 1 ? 'sigue 1 abierta' : `siguen ${xs.length} abiertas`}.`
}

/** La frase de una fila de la vista del despacho. */
export function fraseDeLaPasada(p: PasadaCuadre | null): string {
  if (!p) return 'Todavía no se ha cuadrado: se cuadra por la noche, por turno.'
  if (p.estado === 'no_se_pudo') return `No se pudo cuadrar: ${p.motivo ?? 'sin motivo'}`
  if (esDeSociedad(p)) return fraseDelCuadre(p.recuentos, p.ejercicios)
  const d = documentosMirados(p.recuentos)
  if (p.estado === 'cuadra') return `0 diferencias en ${d.sumied} documentos de Sumied y ${d.erp10} de ERP10.`
  return `${p.diferencias} ${p.diferencias === 1 ? 'diferencia' : 'diferencias'} (${d.sumied} documentos de Sumied frente a ${d.erp10} de ERP10).`
}
