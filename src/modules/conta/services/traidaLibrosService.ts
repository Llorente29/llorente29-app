// src/modules/conta/services/traidaLibrosService.ts
//
// TLA1 · «Lo que se mete en ERP10 entra solo en Sumied» en los autónomos: lo que la pantalla pide a la base. Nombres de la base entre comillas (regla 40), de
// la migración 20261223T0010_a0ulh1_tla1_traida_libros: conta_erp10_traida_libros_ver, conta_erp10_traida_libros_poner y conta_erp10_traida_libros_descartar.

import { rpc } from '@/modules/conta/services/bd'
import { aTraidaLibros, type ModoTraida, type TraidaLibros } from '@/modules/conta/erp10/traidaLibros'

export async function leerTraidaLibros(companyId: string): Promise<TraidaLibros> {
  return aTraidaLibros(await rpc<Record<string, unknown>>('conta_erp10_traida_libros_ver', { p_company: companyId }))
}

/** Cambiarla para todos los autónomos del despacho (un administrador). Devuelve la frase de la base. */
export async function ponerTraidaLibros(companyId: string, modo: ModoTraida, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_traida_libros_poner', { p_company: companyId, p_modo: modo, p_quien_nombre: quien })
  return String(r.texto)
}

/** «No hace falta»: ese documento no entrará solo ni se vuelve a avisar (un administrador). Devuelve la frase de la base. */
export async function descartarRetenido(companyId: string, clave: string, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_traida_libros_descartar', { p_company: companyId, p_clave: clave, p_quien_nombre: quien })
  return String(r.texto)
}
