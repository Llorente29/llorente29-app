// src/modules/conta/services/seriesAsientoService.ts
//
// E5a · Lo que Definiciones › Series lee y hace en la base (migración 20261214T0400): conta_series_asiento,
// conta_serie_asiento_guardar y conta_serie_asiento_borrar. Cada una con la empresa (regla 9).

import { rpc } from '@/modules/conta/services/bd'
import { ponerNombresDeSerie, seriesDe, type SeriesDeLaEmpresa } from '@/modules/conta/lib/seriesAsiento'

/** Sin la migración 20261214T0400 en la base (antes de aplicar su tanda): dicho en palabras. */
export const SIN_TANDA_E5A = 'Las series de cada empresa llegan con la tanda de la E5a. Mientras, Sumied usa los nombres de siempre.'
const sinTanda = (e: unknown) => e instanceof Error && /could not find the function|does not exist|schema cache/i.test(e.message)
const enPalabras = (e: unknown) => (e instanceof Error ? e.message.replace(/^[a-z_]+: /, '') : String(e))

/** Las series de la empresa con sus asientos en el ejercicio (sin él, el de hoy). También pone sus nombres en NOMBRE_SERIE. */
export async function leerSeriesAsiento(companyId: string, ejercicio: string | null): Promise<SeriesDeLaEmpresa> {
  try {
    const r = seriesDe(await rpc<unknown>('conta_series_asiento', { p_company: companyId, p_ejercicio: ejercicio }))
    ponerNombresDeSerie(r.series)
    return r
  } catch (e) {
    if (sinTanda(e)) throw new Error(SIN_TANDA_E5A, { cause: e })
    throw new Error(enPalabras(e), { cause: e })
  }
}

/** Los nombres de las series de la empresa, a NOMBRE_SERIE. Si no se pueden leer, los de siempre: no para nada. */
export async function cargarNombresDeSerie(companyId: string): Promise<void> {
  try {
    const r = seriesDe(await rpc<unknown>('conta_series_asiento', { p_company: companyId, p_ejercicio: null }))
    ponerNombresDeSerie(r.series)
  } catch {
    ponerNombresDeSerie(null)
  }
}

/** Cambia el nombre de una serie. Devuelve la frase de la base («Guardado: la serie 2 se llama …»). */
export async function guardarSerieAsiento(companyId: string, codigo: number, descripcion: string): Promise<string> {
  try {
    const r = await rpc<{ texto?: string }>('conta_serie_asiento_guardar', { p_company: companyId, p_codigo: codigo, p_descripcion: descripcion })
    return String(r?.texto ?? 'Guardado.')
  } catch (e) {
    if (sinTanda(e)) throw new Error(SIN_TANDA_E5A, { cause: e })
    throw new Error(enPalabras(e), { cause: e })
  }
}

/** Borra una serie (solo sin asientos y que no sea de las cinco: lo decide la base). */
export async function borrarSerieAsiento(companyId: string, codigo: number): Promise<string> {
  try {
    const r = await rpc<{ texto?: string }>('conta_serie_asiento_borrar', { p_company: companyId, p_codigo: codigo })
    return String(r?.texto ?? 'Borrada.')
  } catch (e) {
    if (sinTanda(e)) throw new Error(SIN_TANDA_E5A, { cause: e })
    throw new Error(enPalabras(e), { cause: e })
  }
}
