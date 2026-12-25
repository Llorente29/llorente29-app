// src/modules/conta/renta/recordatorios/api.ts
//
// REN17 · Los recordatorios de Renta (20261225T1810_c47bxi_ren17_recordatorios.sql). Apagados hasta que un administrador del CRM los enciende.
import { rpc } from '@/modules/conta/services/bd'
import type { Ajuste, Recordatorios } from './modelo'

export const leer = (cuenta: string) => rpc<Recordatorios>('conta_renta_recordatorios', { p_cuenta: cuenta })
export const cuantos = (cuenta: string, a: Ajuste) => rpc<number>('conta_renta_recordatorios_cuantos', { p_cuenta: cuenta, p_a_los: a.a_los_dias, p_cada: a.cada_dias, p_veces: a.veces })
/** «cuantos»: a cuántos les tocaría ya, según lo que se ve. Si ha cambiado, la base dice que no. */
export const poner = (cuenta: string, encendido: boolean, a: Ajuste, cuantos: number | null) =>
  rpc<void>('conta_renta_recordatorios_poner', { p_cuenta: cuenta, p_encendido: encendido, p_a_los: a.a_los_dias, p_cada: a.cada_dias, p_veces: a.veces, p_base: window.location.origin, p_cuantos: cuantos })
export const recordar = (declaracion: string, si: boolean) => rpc<void>('conta_renta_recordar_poner', { p_declaracion: declaracion, p_si: si })
