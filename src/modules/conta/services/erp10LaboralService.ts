// src/modules/conta/services/erp10LaboralService.ts
//
// LCN1 · La conexión «ERP10 del despacho · laboral» (API DiezNOM, conector «erp10_laboral»): una por despacho, con sus
// cuatro claves en el Vault (se guardan como las de la lista: erp10ListaService.guardarClavesLista). «Probar» lo hace el
// servidor (conta-erp10-laboral). Solo lee de Cegid. LAB3f: los trabajadores de una empresa, para «Traer de Cegid».

import { supabase } from '@/lib/supabase'
import { leerConexionLista, type ClaveLista, type ConexionLista } from '@/modules/conta/services/erp10ListaService'

/** Lo que devuelve la acción «traer»: total = deAlta + deBaja; filas, una por persona. */
export interface LecturaCegid {
  empresa: { codigo: number; nombre: string | null; nif: string | null }
  /** false: Cegid no ha dado la ficha de la empresa (va sin su NIF ni su cuenta de cotización). */
  empresaLeida: boolean
  total: number; deAlta: number; deBaja: number; pedidos: number
  columnas: [columna: string, dato: string][]
  columnasContratos: [columna: string, dato: string][]
  /** contratos: el que está en vigor (o el último) y los que ya acabaron, del más nuevo al más antiguo. */
  filas: { codigo: number; datos: Record<string, string>; contratos: Record<string, string>[]; vacio: string[]; avisos: string[]; aparta: string | null }[]
  avisos: string[]
}

export const CONECTOR_LABORAL = 'erp10_laboral'

export const CLAVES_LABORAL: readonly (readonly [ClaveLista, string, string])[] = [
  ['client_id', 'Identificador de cliente (laboral)', 'Del correo de Cegid «Acceso a APIs Cegid» de laboral.'],
  ['client_secret', 'Clave de cliente (laboral)', 'Del mismo correo.'],
  ['username', 'Usuario de ERP10 (laboral)', 'El usuario del despacho con acceso al laboral.'],
  ['password', 'Contraseña de ese usuario (laboral)', 'Se guarda cifrada y no se vuelve a enseñar.'],
]

export const leerConexionLaboral = (despacho: string): Promise<ConexionLista> => leerConexionLista(despacho, CONECTOR_LABORAL)

/** Llama a conta-erp10-laboral; si no va bien, el motivo en palabras (el que da la función o, si no lo hay, el de aquí). */
async function llamar(body: Record<string, unknown>): Promise<unknown> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-erp10-laboral', { body })
  if (!error) return data
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as { error?: unknown } | null : null
  if (typeof cuerpo?.error === 'string' && cuerpo.error) throw new Error(cuerpo.error)
  throw new Error(ctx?.status === 404 ? 'La conexión con el laboral aún no está publicada en este entorno.' : `No se ha podido hablar con Cegid: ${error.message}`)
}

/** «Probar» con la empresa elegida (su fila en la lista del despacho): la frase. */
export async function probarLaboral(despacho: string, empresa: string): Promise<string> {
  const data = await llamar({ despacho, empresa, accion: 'probar' })
  return String((data as { frase?: unknown } | null)?.frase ?? 'Conectada con el laboral de Cegid.')
}

/** LAB3f · Los trabajadores de una empresa, tanda a tanda hasta el último. Solo lee de Cegid y no guarda nada. */
export async function leerTrabajadoresCegid(
  despacho: string, empresa: string, conBajas: boolean, alAvanzar?: (leidos: number, total: number) => void,
): Promise<LecturaCegid> {
  let todo: LecturaCegid | null = null as LecturaCegid | null
  let desde = 0
  for (;;) {
    const t = await llamar({ despacho, empresa, accion: 'traer', bajas: conBajas, desde }) as (LecturaCegid & { ok?: boolean; sigue: number | null }) | null
    if (!t?.ok || !Array.isArray(t.filas)) throw new Error('Cegid no ha dado los trabajadores de esa empresa.')
    if (todo && t.pedidos !== todo.pedidos) throw new Error('La lista de trabajadores ha cambiado en Cegid mientras se leía. Vuelve a leerla.')
    todo = { ...t, empresaLeida: t.empresaLeida && (todo?.empresaLeida ?? true), filas: todo ? [...todo.filas, ...t.filas] : t.filas, avisos: [...new Set([...(todo?.avisos ?? []), ...t.avisos])] }
    alAvanzar?.(todo.filas.length, todo.pedidos)
    if (t.sigue === null || t.sigue === undefined) break
    if (t.sigue <= desde) throw new Error('Cegid no avanza en la lista de trabajadores. Vuelve a leerla.')
    desde = t.sigue
  }
  if (todo.filas.length !== todo.pedidos) throw new Error(`Cegid tiene ${todo.pedidos} trabajadores y han llegado ${todo.filas.length}. Vuelve a leerlos.`)
  return todo
}
