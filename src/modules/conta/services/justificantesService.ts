// src/modules/conta/services/justificantesService.ts
//
// A22 · «Banco sin justificante»: lo que la pantalla pide a la base. Nombres de la base entre comillas (regla 40), de la
// migración 20261210T0100_a22_banco_sin_justificante: conta_banco_justificantes_datos, conta_justificante_no_lleva,
// conta_justificante_deshacer, conta_justificante_regla_poner, conta_justificante_tarea_poner y conta_justificante_correo_poner.

import { rpc } from '@/modules/conta/services/bd'
import type { DatosJustificantes } from '../../../../supabase/functions/_shared/justificantes/clasificar.ts'
import type { Pendiente } from '../../../../supabase/functions/_shared/justificantes/parte.ts'

export interface TareaBitrix {
  responsable_id: string | null
  responsable_nombre: string | null
  encendido: boolean
  encendido_por: string | null
  encendido_at: string | null
  bitrix_tarea_id: string | null
  actualizar_bitrix: boolean
  puede_encender: boolean
  correo_facturas: string | null
}

export interface ParteGuardado {
  dia: string
  hecho_at: string
  pendientes: Pendiente[]
  comentario: string
  escrito: boolean
  porque: string | null
  checklist: Record<string, string> | null
}

export type DatosPantalla = DatosJustificantes & {
  empresa: { id: string; nombre: string; inicio: string | null; correo: string | null }
  desde: string; hasta: string; hoy: string
  tarea: TareaBitrix | null
  ultimo_parte: ParteGuardado | null
}

/** Todo lo de la pantalla, de una vez (desde el día de inicio y como mucho los cuatro últimos meses; con movimientos revisados uno a uno, desde el primero). */
export const leerJustificantes = (companyId: string) =>
  rpc<DatosPantalla>('conta_banco_justificantes_datos', { p_company: companyId, p_desde: null, p_hasta: null })

const frase = (r: { frase?: unknown }) => String(r?.frase ?? '')

/** «No lleva factura», con su motivo; con `regla`, también para todo lo que diga ese texto. Devuelve la frase de la base. */
export async function apuntarNoLleva(movId: string, motivo: string, regla: string | null, quien: string | null): Promise<string> {
  return frase(await rpc<{ frase?: string }>('conta_justificante_no_lleva', { p_movement: movId, p_motivo: motivo, p_regla: regla, p_quien: quien }))
}

export async function deshacerNoLleva(movId: string): Promise<string> {
  return frase(await rpc<{ frase?: string }>('conta_justificante_deshacer', { p_movement: movId }))
}

export async function ponerRegla(companyId: string, contiene: string, motivo: string, activa: boolean, quien: string | null): Promise<string> {
  return frase(await rpc<{ frase?: string }>('conta_justificante_regla_poner', { p_company: companyId, p_contiene: contiene, p_motivo: motivo, p_activa: activa, p_quien: quien }))
}

/** El responsable (su número de Bitrix24 y su nombre) y, solo Julio, encender o apagar. `encender` null: no lo cambia. */
export async function ponerTarea(companyId: string, responsableId: string | null, responsableNombre: string | null, encender: boolean | null, quien: string | null): Promise<string> {
  return frase(await rpc<{ frase?: string }>('conta_justificante_tarea_poner', {
    p_company: companyId, p_responsable_id: responsableId, p_responsable_nombre: responsableNombre, p_encender: encender, p_quien: quien,
  }))
}

/** La dirección de facturas de la empresa (a la que el borrador pide que envíen la factura). Vacía: sin dirección. */
export async function ponerCorreoFacturas(companyId: string, correo: string | null, quien: string | null): Promise<string> {
  return frase(await rpc<{ frase?: string }>('conta_justificante_correo_poner', { p_company: companyId, p_correo: correo, p_quien: quien }))
}
