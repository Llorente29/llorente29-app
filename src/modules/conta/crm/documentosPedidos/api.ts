// src/modules/conta/crm/documentosPedidos/api.ts
//
// RECL1 · Los documentos pedidos a los clientes (20261226T2200_unymtp_recl1_papeles_que_se_reclaman.sql). Apagados hasta que un administrador los enciende.
import { rpc } from '@/modules/conta/services/bd'
import type { Ajuste } from '@/modules/conta/renta/recordatorios/modelo'
import type { ComoSeReclama, Pendientes } from './modelo'

export const clavePapeles = (cuenta: string) => ['crm', cuenta, 'documentosPedidos'] as const
export const leer = (cuenta: string) => rpc<Pendientes>('conta_crm_papeles_pendientes', { p_cuenta: cuenta })
export const leerComo = (cuenta: string) => rpc<ComoSeReclama>('conta_crm_papeles_como', { p_cuenta: cuenta })
export const cuantos = (cuenta: string, a: Ajuste) => rpc<number>('conta_crm_papeles_cuantos', { p_cuenta: cuenta, p_a_los: a.a_los_dias, p_cada: a.cada_dias, p_veces: a.veces })
/** «cuantos»: a cuántos les tocaría ya, según lo que se ve. Si ha cambiado, la base dice que no. */
export const poner = (cuenta: string, encendido: boolean, a: Ajuste, cuantos: number | null) =>
  rpc<void>('conta_crm_papeles_poner', { p_cuenta: cuenta, p_encendido: encendido, p_a_los: a.a_los_dias, p_cada: a.cada_dias, p_veces: a.veces, p_base: window.location.origin, p_cuantos: cuantos })
export const reclamar = (peticion: string, si: boolean) => rpc<void>('conta_crm_papeles_reclamar', { p_peticion: peticion, p_si: si })
/** true: con eso ya está todo y la petición se cierra. */
export const recibido = (suelto: string) => rpc<boolean>('conta_crm_papeles_recibido', { p_suelto: suelto })
export const dejar = (peticion: string) => rpc<void>('conta_crm_papeles_dejar', { p_peticion: peticion })

export interface QueSePide { requeridos: string[]; sueltos: string[]; asunto: string; /** Donde diga {enlace} va el del cliente para subirlos. */ texto: string; /** «2026-12-30»: si para entonces falta algo, una tarea. */ recordar: string; reclamar: boolean }
export const pedirPapeles = (cuenta: string, party: string, q: QueSePide) =>
  rpc<{ id: string; para: string; pedidos: number; texto: string }>('conta_crm_papeles_pedir', {
    p_cuenta: cuenta, p_party: party, p_requeridos: q.requeridos, p_sueltos: q.sueltos, p_asunto: q.asunto, p_texto: q.texto, p_recordar: q.recordar, p_reclamar: q.reclamar, p_base: window.location.origin,
  })
