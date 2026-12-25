// src/modules/conta/renta/visto/api.ts
//
// REN16 · Enseñarle a un cliente el resultado y el precio (20261225T1800_c47bxi_ren16_visto_bueno.sql). No le manda nada.
import { rpc } from '@/modules/conta/services/bd'
import type { Visto } from './modelo'

export const leerVistos = (cuenta: string, ejercicio: number) => rpc<Visto[] | null>('conta_renta_vistos', { p_cuenta: cuenta, p_ejercicio: ejercicio }).then((x) => x ?? [])
/** «precio»: el que tiene delante quien la enseña. Si ha cambiado entre tanto, la base dice que no. */
export const ensenar = (declaracion: string, resultado: number, precio: number, nota: string) =>
  rpc<string>('conta_renta_visto_poner', { p_declaracion: declaracion, p_resultado_cents: resultado, p_precio_cents: precio, p_nota: nota.trim() || null })
export const retirar = (declaracion: string) => rpc<number>('conta_renta_visto_retirar', { p_declaracion: declaracion })
