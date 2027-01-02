// src/modules/conta/services/recorridoService.ts
//
// REC1 · Qué falta por llegar: los documentos que se han quedado a mitad de camino (conta_recorrido_*). Solo lee.
import { rpc } from '@/modules/conta/services/bd'

export type Paso = 1 | 2 | 3
/** falta: se ha quedado parado · curso: se está haciendo · guardado: en la carpeta de quien no lleva la contabilidad aquí · aparte: se apartó a propósito. */
export type GrupoDoc = 'falta' | 'curso' | 'guardado' | 'aparte'
export type Falta = 'empresa' | 'carpeta' | 'cegid'
export interface ClienteRecorrido {
  /** La empresa, la ficha o «sin» (no se sabe de quién es). */
  clave: string; nombre: string; nif: string | null; company_id: string | null; party_id: string | null
  /** aqui: lleva su contabilidad en esta cuenta · otra_cuenta · ninguna · nadie (sin cliente conocido). */
  contabilidad: 'aqui' | 'otra_cuenta' | 'ninguna' | 'nadie'
  docs: [paso: Paso, fuente: string, grupo: GrupoDoc, n: number][]
  /** REC2 · Solo en los clientes activos (cuota viva o pago cada mes): lo que les falta. Vacío, la cumplen. Nulo: no está activo, es del resto. */
  falta: Falta[] | null
  /** REC2 · Del resto, quién lo ha filtrado. */
  filtrado: { por: string | null; en: string } | null
  /** Lo que no se comprueba, por paso, con su porqué. */
  sin: Partial<Record<'1' | '2' | '3', string>>
}
export interface Recorrido { leido_at: string; fuentes: Record<string, string>; clientes: ClienteRecorrido[]; sueltos: number }
export interface DocRecorrido {
  paso: Paso; fuente: string; grupo: GrupoDoc; tipo: string; ref: string | null; nombre: string; detalle: string | null; momento: string | null
  importe: number | null; motivo: string | null; n: number; enlace: string | null
  /** Cuántos hay de su paso y su grupo: la lista puede venir cortada. */
  total: number
}

export const leerRecorrido = (cuenta: string) => rpc<Recorrido>('conta_recorrido_leer', { p_cuenta: cuenta })
export const filtrarRecorrido = (cuenta: string, clave: string, fuera: boolean, quien: string | null) =>
  rpc<void>('conta_recorrido_filtrar', { p_cuenta: cuenta, p_clave: clave, p_fuera: fuera, p_quien: quien })
export const leerRecorridoDe = (cuenta: string, clave: string) => rpc<{ docs: DocRecorrido[] }>('conta_recorrido_cliente', { p_cuenta: cuenta, p_clave: clave })
