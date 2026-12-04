// src/modules/conta/services/loNuevoService.ts
//
// A21e · «Traer lo nuevo de ERP10»: lo que la pantalla pide a la base. Nombres de la base entre comillas (regla 40), de la
// migración 20261209T2300_a21e_traer_lo_nuevo: conta_traer_lo_nuevo_conocidos y conta_traer_lo_nuevo.

import { rpc } from '@/modules/conta/services/bd'
import { conocidosDe, type Conocidos, type TrozoLoNuevo } from '@/modules/conta/lib/traer/loNuevo'

/** Lo que Sumied ya conoce de ERP10 entre dos días (lo salido de Sumied y lo ya traído), y su día de inicio. */
export async function leerConocidos(companyId: string, desde: string, hasta: string): Promise<Conocidos> {
  return conocidosDe(await rpc<Record<string, unknown>>('conta_traer_lo_nuevo_conocidos', { p_company: companyId, p_desde: desde, p_hasta: hasta }))
}

export interface MetidoLoNuevo {
  carga: string | null; asientos: number; saltados: number; emitidas: number; recibidas: number
  cuentas: number; proveedores: number; clientes: number; mirar: string[]; texto: string
}

/** Un trozo, entero o nada: entra validado. Devuelve lo que dice la base (regla 8). */
export async function meterTrozo(companyId: string, desde: string, hasta: string, trozo: TrozoLoNuevo, quien: string | null): Promise<MetidoLoNuevo> {
  const r = await rpc<Record<string, unknown>>('conta_traer_lo_nuevo', { p_company: companyId, p_desde: desde, p_hasta: hasta, p_datos: trozo, p_quien_nombre: quien })
  const num = (x: unknown) => Number(x ?? 0) || 0
  return {
    carga: typeof r.carga === 'string' ? r.carga : null, asientos: num(r.asientos), saltados: num(r.saltados), emitidas: num(r.emitidas), recibidas: num(r.recibidas),
    cuentas: num(r.cuentas_nuevas), proveedores: num(r.proveedores_nuevos), clientes: num(r.clientes_nuevos),
    mirar: (Array.isArray(r.mirar) ? r.mirar : []).map((m) => String((m as { frase?: unknown }).frase ?? '')).filter(Boolean),
    texto: String(r.texto ?? ''),
  }
}
