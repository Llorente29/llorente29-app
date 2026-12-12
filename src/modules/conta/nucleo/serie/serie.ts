// src/modules/conta/nucleo/serie/serie.ts
//
// E2 · La serie y el documento, como ERP10 (maqueta 18e2, aprobada por Julio el 05/12 a las 19:46). Sin pantalla ni base:
// lo que se ve en «Documento», a qué documento llevan ← y →, y el filtro de «Localización de registros».
//   · Con salida a ERP10, el número que se ve es el de ERP10 (decisión de Julio, 05/12 19:28); sin ella, el de la serie
//     de Sumied. Antes de tener asiento, vacío.
//   · ← y → recorren los documentos de la serie por su número; desde uno sin número, ← lleva al último.

/** Un documento de una serie (conta_serie_documentos). */
export interface DocumentoSerie {
  id: string
  numero: number
  fecha: string
  concepto: string
  estado: string
  origen: string
  origenId: string | null
  documento: string | null
  total: number | null
  erp10Serie: string | null
  erp10Documento: number | null
}

const n = (x: unknown): number | null => (x === null || x === undefined || x === '' || Number.isNaN(Number(x)) ? null : Number(x))
const s = (x: unknown): string | null => (x === null || x === undefined || x === '' ? null : String(x))

/** Lo que devuelve la base, a la forma de la pantalla. */
export function documentosDe(filas: unknown): DocumentoSerie[] {
  if (!Array.isArray(filas)) return []
  return (filas as Record<string, unknown>[]).map((f) => ({
    id: String(f.id), numero: Number(f.numero), fecha: String(f.fecha ?? ''), concepto: String(f.concepto ?? ''), estado: String(f.estado ?? ''),
    origen: String(f.origen ?? ''), origenId: s(f.origen_id), documento: s(f.documento), total: n(f.total),
    erp10Serie: s(f.erp10_serie), erp10Documento: n(f.erp10_documento),
  })).filter((d) => Number.isFinite(d.numero)).sort((a, b) => a.numero - b.numero)
}

/** El número que se ve en «Documento»: el de ERP10 si salió, si no el de la serie; vacío sin asiento. */
export function numeroQueSeVe(o: { numero: number | null | undefined; erp10Documento?: number | null }): string {
  if (o.erp10Documento) return String(o.erp10Documento)
  return o.numero ? String(o.numero) : ''
}

/** El texto de ayuda de «Documento». */
export function ayudaDelDocumento(o: { serie: number; numero: number | null | undefined; erp10Serie?: string | null; erp10Documento?: number | null }): string {
  if (o.erp10Documento) return `En ERP10, ${o.erp10Serie ?? o.serie}/${o.erp10Documento}${o.numero ? ` (en Sumied, ${o.serie}/${o.numero})` : ''}`
  if (o.numero) return `Serie ${o.serie} · documento ${o.numero}`
  return 'Sin número: lo pone el programa al guardarla contabilizada'
}

/** A qué documento llevan ← (antes) y → (después) desde el número dado (o desde uno sin número). */
export function vecinos(lista: readonly DocumentoSerie[], numero: number | null | undefined): { antes: DocumentoSerie | null; despues: DocumentoSerie | null } {
  if (!lista.length) return { antes: null, despues: null }
  if (!numero) return { antes: lista[lista.length - 1], despues: null }
  let antes: DocumentoSerie | null = null
  let despues: DocumentoSerie | null = null
  for (const d of lista) {
    if (d.numero < numero) antes = d
    else if (d.numero > numero && !despues) despues = d
  }
  return { antes, despues }
}

/** El filtro de «Localización de registros»: por fechas o por documento (como ERP10). */
export interface FiltroLocalizacion { por: 'fecha' | 'documento'; desde: string; hasta: string }

/** Los argumentos para la base; y si el filtro no vale, por qué. */
export function argumentosDelFiltro(f: FiltroLocalizacion): { desde: string | null; hasta: string | null; docDesde: number | null; docHasta: number | null; porque: string | null } {
  const vacio = { desde: null, hasta: null, docDesde: null, docHasta: null }
  if (f.por === 'fecha') {
    const ok = (x: string) => !x || /^\d{4}-\d{2}-\d{2}$/.test(x)
    if (!ok(f.desde) || !ok(f.hasta)) return { ...vacio, porque: 'La fecha va como dd/mm/aaaa.' }
    if (f.desde && f.hasta && f.desde > f.hasta) return { ...vacio, porque: 'La fecha «desde» es posterior a «hasta».' }
    return { ...vacio, desde: f.desde || null, hasta: f.hasta || null, porque: null }
  }
  const a = f.desde.trim() ? Number(f.desde) : null
  const b = f.hasta.trim() ? Number(f.hasta) : null
  if ((a !== null && !(Number.isInteger(a) && a > 0)) || (b !== null && !(Number.isInteger(b) && b > 0))) return { ...vacio, porque: 'El documento es un número entero.' }
  if (a !== null && b !== null && a > b) return { ...vacio, porque: 'El documento «desde» es mayor que «hasta».' }
  return { ...vacio, docDesde: a, docHasta: b, porque: null }
}

/** «Borrado»: lo que dice la pantalla antes de borrar, según el estado del asiento. */
export function queHaceElBorrado(estado: string): string {
  if (estado === 'propuesto' || estado === 'borrador') return 'Es una propuesta: se borra y no deja rastro en el diario. Queda en «Borrado» para deshacerlo.'
  return 'Está contabilizado: queda anulado con su contraasiento (el diario no pierde nada). Queda en «Borrado» para deshacerlo.'
}

/** La palabra que hay que escribir para borrar (como la base). */
export const PALABRA_BORRAR = 'borrar'

/** ¿Se puede pulsar «Borrar»? */
export const puedeBorrar = (o: { motivo: string; palabra: string; porqueNo: string | null }) =>
  !o.porqueNo && o.motivo.trim().length > 0 && o.palabra.trim().toLowerCase() === PALABRA_BORRAR

/**
 * «Localización de registros», como ERP10 (captura de Julio, 05/12): una lupa arriba y la lista. Lo escrito en la lupa
 * busca en el documento (solo cifras: el número que se ve, el de ERP10, o el de la serie), la fecha (dd/mm/aaaa) y el concepto.
 */
export function filtrarSerie(lista: readonly DocumentoSerie[], texto: string): DocumentoSerie[] {
  const t = texto.trim().toLowerCase()
  if (!t) return [...lista]
  // Solo cifras: es un número de documento (el que se ve o el de la serie), no un trozo de fecha.
  if (/^\d+$/.test(t)) return lista.filter((d) => numeroQueSeVe(d) === t || String(d.numero) === t)
  return lista.filter((d) => {
    const fecha = d.fecha ? d.fecha.slice(0, 10).split('-').reverse().join('/') : ''
    return numeroQueSeVe(d) === t || String(d.numero) === t || fecha.includes(t) || d.concepto.toLowerCase().includes(t)
  })
}
