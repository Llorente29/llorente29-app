// src/modules/conta/services/hoyEmpresasService.ts
//
// Sumied (26/12) · Lo que espera y lo hecho, de MUCHAS empresas a la vez: conta_hoy_empresas (20261226T1200), con la vara de
// conta_pendientes y de hechoDesdeAyer. Lo usan «Hoy» del despacho, «Revisar» (para saber a qué empresas preguntar) y el
// número del menú. Antes se leía empresa a empresa: con más de doscientas, más de mil lecturas.
//
// Mientras la función no esté en esa base (PGRST202 / 42883), null: quien llama sigue como antes, empresa a empresa.

import { supabase } from '@/lib/supabase'
import type { ErrorDeBase } from '@/modules/conta/lib/errorBase'
import type { Mirar } from '@/modules/conta/lib/compras'
import type { Pendientes } from '@/modules/conta/lib/cifrasLibro'
import { esFirmaAutomatica } from '@/modules/conta/lib/autor'
import { hayBase, mensaje } from '@/modules/conta/services/bd'
import { dePendientes } from '@/modules/conta/services/cifrasService'
import { cargarMirar } from '@/modules/conta/services/comprasService'
import type { HechoDesdeAyer } from '@/modules/conta/services/inicioService'
import { faltaLaFuncion } from '@/modules/conta/services/parametrosEfectivosService'

const FUNCION = 'conta_hoy_empresas'
/** Empresas por llamada y llamadas a la vez. 26/12: con 50 por llamada y la base con trabajo, 156 llamadas pasaron de los 8 s (cada empresa cuesta unos 75 ms, medido): con 20 son unos 1,5 s. */
const POR_LLAMADA = 20
const A_LA_VEZ = 3

export interface LoDeUnaEmpresa { pendientes: Pendientes; hecho: HechoDesdeAyer | null }

interface FilaHoy {
  pendientes: Record<string, unknown>
  hecho: { firmas: Record<string, number>; propuestos: number; datos: number; solas: number | null } | null
}

/** Lo que devuelve la base de una empresa, en limpio. `compras`: lo de la cuenta entera, igual en todas (null: no se sabe). */
export function deFilaHoy(f: FilaHoy, compras: Mirar | null): LoDeUnaEmpresa {
  const h = f.hecho
  return {
    pendientes: dePendientes({ ...f.pendientes, compras_filas: compras }),
    hecho: h && {
      asientosSolos: Object.entries(h.firmas ?? {}).reduce((s, [firma, n]) => s + (esFirmaAutomatica(firma || null) ? Number(n) : 0), 0),
      asientosParaRevisar: Number(h.propuestos), datosDeLaEmpresa: Number(h.datos), pasadasSolas: h.solas === null ? null : Number(h.solas),
    },
  }
}

/** Lo de cada empresa, por su id. Falta la de un grupo que no se ha podido leer. null: la función aún no está en esta base. */
export async function leerHoyEmpresas(cuenta: string, ids: readonly string[], desde: string, conCompras = true, alAvanzar?: (leidas: number) => void): Promise<Map<string, LoDeUnaEmpresa> | null> {
  hayBase()
  const cliente = supabase as unknown as { rpc: (n: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: ErrorDeBase | null }> }
  const compras = conCompras ? cargarMirar(cuenta).catch((e: unknown) => { console.error('[hoy] no se ha podido leer lo de Compras', e); return null }) : Promise.resolve(null)
  const grupos = Array.from({ length: Math.ceil(ids.length / POR_LLAMADA) }, (_, i) => ids.slice(i * POR_LLAMADA, (i + 1) * POR_LLAMADA))
  const filas: Record<string, FilaHoy> = {}
  let falta = false
  let siguiente = 0
  let leidas = 0
  const obrero = async () => {
    while (siguiente < grupos.length && !falta) {
      const grupo = grupos[siguiente++]
      const { data, error } = await cliente.rpc(FUNCION, { p_account: cuenta, p_empresas: grupo, p_desde: desde })
      if (faltaLaFuncion(error)) { falta = true; return }
      if (error) console.error(`[hoy] ${mensaje('no se ha podido leer un grupo de empresas', error)}`)
      else Object.assign(filas, data as Record<string, FilaHoy> | null)
      leidas += grupo.length
      alAvanzar?.(leidas)   // solo cuenta lo intentado: el que no se pudo leer sale luego como «sin contar», nunca como cero
    }
  }
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, grupos.length) }, obrero))
  if (falta) return null
  const mirar = await compras
  return new Map(Object.entries(filas).map(([id, f]) => [id, deFilaHoy(f, mirar)]))
}
