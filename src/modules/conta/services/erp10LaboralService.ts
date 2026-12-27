// src/modules/conta/services/erp10LaboralService.ts
//
// LCN1 · La conexión «ERP10 del despacho · laboral» (API DiezNOM, conector «erp10_laboral»): una por despacho, con sus
// cuatro claves en el Vault (se guardan como las de la lista: erp10ListaService.guardarClavesLista). «Probar» lo hace el
// servidor (conta-erp10-laboral). Solo lee de Cegid.

import { supabase } from '@/lib/supabase'
import { leerConexionLista, type ClaveLista, type ConexionLista } from '@/modules/conta/services/erp10ListaService'

export const CONECTOR_LABORAL = 'erp10_laboral'

export const CLAVES_LABORAL: readonly (readonly [ClaveLista, string, string])[] = [
  ['client_id', 'Identificador de cliente (laboral)', 'Del correo de Cegid «Acceso a APIs Cegid» de laboral.'],
  ['client_secret', 'Clave de cliente (laboral)', 'Del mismo correo.'],
  ['username', 'Usuario de ERP10 (laboral)', 'El usuario del despacho con acceso al laboral.'],
  ['password', 'Contraseña de ese usuario (laboral)', 'Se guarda cifrada y no se vuelve a enseñar.'],
]

export const leerConexionLaboral = (despacho: string): Promise<ConexionLista> => leerConexionLista(despacho, CONECTOR_LABORAL)

/** «Probar» con la empresa elegida (su fila en la lista del despacho): la frase. */
export async function probarLaboral(despacho: string, empresa: string): Promise<string> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-erp10-laboral', { body: { despacho, empresa, accion: 'probar' } })
  if (!error) return String((data as { frase?: unknown } | null)?.frase ?? 'Conectada con el laboral de Cegid.')
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as { error?: unknown } | null : null
  if (typeof cuerpo?.error === 'string' && cuerpo.error) throw new Error(cuerpo.error)
  throw new Error(ctx?.status === 404 ? 'La conexión con el laboral aún no está publicada en este entorno.' : `No se ha podido hablar con Cegid: ${error.message}`)
}
