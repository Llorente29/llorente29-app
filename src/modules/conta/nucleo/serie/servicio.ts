// src/modules/conta/nucleo/serie/servicio.ts
//
// E2 · Lo que la serie, «Localización de registros» y «Borrado» leen y hacen en la base (migración 20261210T0400):
// conta_serie_documentos, conta_asiento_por_que_no_borrar, conta_asiento_borrar, conta_documento_borrado_deshacer y la
// tabla conta_documento_borrado. Cada lectura filtra por la empresa (regla 9).

import { rpc, tabla, mensaje } from '@/modules/conta/services/bd'
import { documentosDe, type DocumentoSerie } from './serie'

/** Sin la migración 20261210T0400 en la base (antes de aplicar su tanda): dicho en palabras, como la prorrata de la K13r. */
export const SIN_TANDA_E2 = 'La serie y el Borrado llegan con la tanda de la E2.'
const sinTanda = (e: unknown) => e instanceof Error && /could not find the function|does not exist|schema cache|relation .* does not exist/i.test(e.message)

/** Los documentos de una serie de un ejercicio, por número (con el de ERP10 si salieron). */
export async function documentosDeLaSerie(companyId: string, serie: number, anio: number,
  f: { desde?: string | null; hasta?: string | null; docDesde?: number | null; docHasta?: number | null } = {}): Promise<DocumentoSerie[]> {
  try {
    const r = await rpc<unknown>('conta_serie_documentos', {
      p_company: companyId, p_serie: serie, p_anio: anio,
      p_desde: f.desde ?? null, p_hasta: f.hasta ?? null, p_doc_desde: f.docDesde ?? null, p_doc_hasta: f.docHasta ?? null,
    })
    return documentosDe(r)
  } catch (e) {
    if (sinTanda(e)) throw new Error(SIN_TANDA_E2, { cause: e })
    throw e
  }
}

/** Por qué no se puede borrar un asiento; null si se puede. */
export async function porQueNoBorrar(entryId: string): Promise<string | null> {
  try {
    const r = await rpc<unknown>('conta_asiento_por_que_no_borrar', { p_entry: entryId })
    return typeof r === 'string' && r ? r : null
  } catch (e) {
    if (sinTanda(e)) return SIN_TANDA_E2
    throw e
  }
}

/** Borra (descarta o anula con su contraasiento). Devuelve la frase de la base. */
export async function borrarAsiento(entryId: string, motivo: string, palabra: string, quien: string | null): Promise<string> {
  const r = await rpc<{ texto?: string }>('conta_asiento_borrar', { p_entry: entryId, p_motivo: motivo, p_confirmo: palabra, p_quien_nombre: quien })
  return r?.texto ?? 'Borrado.'
}

/** Deshace un borrado. Devuelve la frase de la base. */
export async function deshacerBorrado(borradoId: string, quien: string | null): Promise<string> {
  const r = await rpc<{ texto?: string }>('conta_documento_borrado_deshacer', { p_borrado: borradoId, p_quien_nombre: quien })
  return r?.texto ?? 'Deshecho.'
}

/** Un borrado, para la lista de «Borrado». */
export interface Borrado { id: string; serie: number; numero: number | null; fecha: string; que: 'descartado' | 'anulado'; motivo: string; cuando: string; quien: string | null; deshecho: string | null }

/** Lo borrado de la empresa, lo último primero. */
export async function leerBorrados(accountId: string, companyId: string): Promise<Borrado[]> {
  const { data, error } = await tabla('conta_documento_borrado')
    .select('id, serie, numero, fecha, que, motivo, borrado_en, borrado_por_nombre, deshecho_en')
    .eq('account_id', accountId).eq('company_id', companyId).order('borrado_en', { ascending: false }).limit(50)
  if (error) {
    if (sinTanda(new Error(error.message))) return []
    throw new Error(mensaje('No se ha podido leer lo borrado', error))
  }
  return ((data ?? []) as Record<string, unknown>[]).map((b) => ({
    id: String(b.id), serie: Number(b.serie), numero: b.numero === null ? null : Number(b.numero), fecha: String(b.fecha ?? ''),
    que: b.que === 'anulado' ? 'anulado' : 'descartado', motivo: String(b.motivo ?? ''), cuando: String(b.borrado_en ?? ''),
    quien: b.borrado_por_nombre ? String(b.borrado_por_nombre) : null, deshecho: b.deshecho_en ? String(b.deshecho_en) : null,
  }))
}
