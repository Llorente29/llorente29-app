// src/modules/conta/services/eliminarEmpresaService.ts
//
// A02 · Administración › «Eliminar empresa»: lo que tiene una empresa y si se puede eliminar
// (conta_empresa_eliminar_ver) y la eliminación (conta_empresa_eliminar). Todo lo decide la base:
// solo un administrador, con el nombre escrito tal cual, y solo una empresa traída con
// «Importación empresa» que nadie ha tocado.

import { rpc, tabla } from '@/modules/conta/services/bd'

export type EmpresaDelDespacho = { id: string; nombre: string; nif: string | null; activa: boolean }

export type VistaEliminar = {
  id: string; nombre: string; nif: string | null; activa: boolean
  puede: boolean; motivos: string[]; filas: Record<string, number>; total: number
}

export type Eliminada = { id: string; nombre: string; filas: Record<string, number>; total: number; texto: string }

/** Los nombres de las tablas, en palabras (las que no están aquí salen con su nombre). */
const TABLAS: Record<string, string> = {
  company: 'La empresa',
  journal_entry: 'Asientos',
  journal_line: 'Apuntes',
  company_account: 'Subcuentas',
  fiscal_year: 'Ejercicios',
  fiscal_period_lock: 'Periodos cerrados',
  treasury_account: 'Bancos',
  conta_erp10_tercero_importado: 'Terceros traídos',
  company_tax_profile: 'Perfil fiscal',
  import_run: 'Importaciones',
  company_chart_import: 'Plan de cuentas traído',
  vat_book_entry: 'Libro de IVA',
  company_account_log: 'Historial de subcuentas',
}

export const nombreTabla = (t: string): string => TABLAS[t] ?? t

/** Las filas que tiene, con su nombre en palabras: primero las que más, y sin las vacías. */
export function filasEnPalabras(filas: Record<string, number>): { tabla: string; nombre: string; filas: number }[] {
  return Object.entries(filas)
    .filter(([, n]) => n > 0)
    .map(([t, n]) => ({ tabla: t, nombre: nombreTabla(t), filas: n }))
    .sort((a, b) => (a.tabla === 'company' ? -1 : b.tabla === 'company' ? 1 : b.filas - a.filas || a.nombre.localeCompare(b.nombre, 'es')))
}

/** El botón «Eliminar» solo se enciende si la base dice que se puede y el nombre está escrito tal cual. */
export const nombreCoincide = (escrito: string, nombre: string): boolean => escrito === nombre && nombre.length > 0
export const sePuedeEliminar = (v: VistaEliminar | null, escrito: string): boolean => !!v && v.puede && nombreCoincide(escrito, v.nombre)

export async function leerEmpresasDelDespacho(accountId: string): Promise<EmpresaDelDespacho[]> {
  const { data, error } = await tabla('company').select('id, legal_name, tax_id, is_active').eq('account_id', accountId).order('legal_name').limit(2000)
  if (error) throw new Error(`No se han podido leer las empresas: ${error.message}`)
  return ((data ?? []) as { id: string; legal_name: string; tax_id: string | null; is_active: boolean | null }[])
    .map((c) => ({ id: c.id, nombre: c.legal_name, nif: c.tax_id, activa: c.is_active ?? true }))
}

/** rpc() antepone el nombre de la función; la frase de la base va sin él. */
export const sinPrefijo = (e: unknown): Error => new Error(String(e instanceof Error ? e.message : e).replace(/^conta_empresa_eliminar(_ver)?: /, ''))

export async function verEliminarEmpresa(companyId: string): Promise<VistaEliminar> {
  try {
    const v = await rpc<VistaEliminar>('conta_empresa_eliminar_ver', { p_company: companyId })
    return { ...v, motivos: v.motivos ?? [], filas: v.filas ?? {} }
  } catch (e) { throw sinPrefijo(e) }
}

export async function eliminarEmpresa(companyId: string, nombreEscrito: string): Promise<Eliminada> {
  try { return await rpc<Eliminada>('conta_empresa_eliminar', { p_company: companyId, p_confirmacion_nombre: nombreEscrito }) } catch (e) { throw sinPrefijo(e) }
}
