// src/modules/conta/services/marcasSubcuentasService.ts
//
// MFC · Leer y cambiar las subcuentas de ventas de cada marca (Definiciones › Analítica). Lo que se decide, sin pantalla,
// en lib/marcaDeApunte.ts.
//
// Nombres dentro de cadenas (regla 40): conta_marcas_subcuentas, conta_marca_subcuenta_poner y
// conta_marca_subcuenta_quitar son de la MFC (20261216T1130).

import { rpc } from '@/modules/conta/services/bd'
import { deLaBase, type MarcasSubcuentas } from '@/modules/conta/lib/marcaDeApunte'

/** Las marcas de la empresa con sus subcuentas. null: la base aún no tiene la MFC (el front antes que la base). */
export async function leerMarcasSubcuentas(companyId: string): Promise<MarcasSubcuentas | null> {
  try {
    return deLaBase(await rpc<unknown>('conta_marcas_subcuentas', { p_company: companyId }))
  } catch (e) {
    if (/conta_marcas_subcuentas|PGRST202|42883/.test(String((e as Error)?.message ?? e))) return null
    throw e
  }
}

/** Añadir a una marca una subcuenta con su nombre comercial. Devuelve la frase de la base (regla 8). */
export async function ponerSubcuenta(companyId: string, marcaId: string, cuentaId: string, nombreComercial: string, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_marca_subcuenta_poner', {
    p_company: companyId, p_brand: marcaId, p_cuenta: cuentaId, p_nombre_comercial: nombreComercial.trim(), p_quien_nombre: quien,
  })
  if (!r?.texto) throw new Error('La base no ha dicho qué ha pasado: vuelve a leer la lista antes de seguir.')
  return r.texto
}

/** Quitar una subcuenta de un nombre comercial (la principal no). Devuelve la frase de la base. */
export async function quitarSubcuenta(companyId: string, cuentaId: string): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_marca_subcuenta_quitar', { p_company: companyId, p_cuenta: cuentaId })
  if (!r?.texto) throw new Error('La base no ha dicho qué ha pasado: vuelve a leer la lista antes de seguir.')
  return r.texto
}
