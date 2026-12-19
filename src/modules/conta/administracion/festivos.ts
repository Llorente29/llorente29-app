// src/modules/conta/administracion/festivos.ts
//
// T2 · J4 (Julio, 19/12): la comunidad autónoma del despacho, para los días hábiles de las plantillas del CRM (festivos
// nacionales y de esa comunidad, más sábados y domingos). Lee y guarda con conta_despacho_comunidad y
// conta_despacho_comunidad_poner (supabase/migrations/20261219T0015_crmt2_comunidad_despacho.sql). Sin elegir, ES-MD.
import { rpc } from '@/modules/conta/services/bd'

export interface OpcionComunidad { codigo: string; nombre: string; cargados: number[] }
export interface ComunidadDespacho { comunidad: string; nombre: string; elegida: boolean; opciones: OpcionComunidad[] }

/** Pura: lo que dice cada opción del selector (sin festivos cargados, se ve antes de elegirla). */
export const etiquetaComunidad = (o: OpcionComunidad): string =>
  o.cargados.length ? `${o.nombre} · festivos ${o.cargados.join(' y ')}` : `${o.nombre} · sin festivos cargados`

const sinPrefijo = (nombre: string, e: unknown): Error => new Error(String((e as Error)?.message ?? e).replace(`${nombre}: `, ''))

export async function leerComunidad(cuenta: string): Promise<ComunidadDespacho> {
  try { return await rpc<ComunidadDespacho>('conta_despacho_comunidad', { p_account: cuenta }) }
  catch (e) { throw sinPrefijo('conta_despacho_comunidad', e) }
}

/** Regla 8: devuelve la frase de la base («Festivos de Comunidad de Madrid. Cargados: 2026, 2027.»). */
export async function guardarComunidad(cuenta: string, comunidad: string): Promise<string> {
  try { return (await rpc<{ texto: string }>('conta_despacho_comunidad_poner', { p_account: cuenta, p_comunidad: comunidad })).texto }
  catch (e) { throw sinPrefijo('conta_despacho_comunidad_poner', e) }
}
