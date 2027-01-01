// src/modules/conta/services/driveService.ts
//
// DRV1 · La carpeta de Drive de cada empresa: lo que la Puerta pide a la base (conta_drive_carpetas,
// conta_drive_carpeta_guardar) y a la función conta-drive-gastos (el correo del lector, comprobar y pasar ahora).
import { supabase } from '@/lib/supabase'
import { rpc } from '@/modules/conta/services/bd'

export type CarpetaDrive = {
  id: string; folder_id: string; nombre: string | null; desde: string; activa: boolean
  ultima_pasada_at: string | null; ultimo_texto: string | null; ultimo_fallo: string | null; facturas: number; vistos: number
}
type Respuesta = { ok?: boolean; texto?: string; correo?: string; folder_id?: string; nombre?: string }

export const leerCarpetas = (companyId: string) => rpc<CarpetaDrive[]>('conta_drive_carpetas', { p_company: companyId })

export const guardarCarpeta = (companyId: string, x: { folderId: string; nombre: string | null; desde: string; activa: boolean }, quien: string | null) =>
  rpc<{ id: string; ya_estaba: boolean; texto: string }>('conta_drive_carpeta_guardar', {
    p_company: companyId, p_folder_id: x.folderId, p_nombre: x.nombre, p_desde: x.desde, p_activa: x.activa, p_quien_nombre: quien,
  })

async function llamar(body: Record<string, unknown>): Promise<Respuesta> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-drive-gastos', { body })
  if (!error) return (data ?? {}) as Respuesta
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Respuesta | null : null
  if (cuerpo?.texto) return { ok: false, texto: cuerpo.texto }
  return { ok: false, texto: ctx?.status === 404 ? 'La lectura de Drive aún no está publicada en este entorno.' : `No se ha podido: ${error.message}` }
}

export const correoDelLector = () => llamar({ accion: 'lector' })
export const comprobarCarpeta = (companyId: string, enlace: string) => llamar({ accion: 'comprobar', company_id: companyId, enlace })
export const pasarAhora = (carpetaId: string) => llamar({ accion: 'pasar', carpeta: carpetaId })

// DSP1 · La carpeta de todos los clientes de un despacho, compartida con el lector.
export interface CarpetaPropuesta { empresa: string; nombre: string; carpeta: { id: string; nombre: string } | null; porque: string | null }
export type MiradaDespacho = { ok: true; madre: string; nombre: string; subcarpetas: number; ya: number; empresas: CarpetaPropuesta[] } | { ok: false; texto: string }

/** Qué subcarpeta es de cada empresa. No guarda nada. Sin enlace, la carpeta de la última vez. */
export async function mirarDespacho(cuenta: string, enlace: string): Promise<MiradaDespacho> {
  const r = await llamar({ accion: 'mirar_despacho', cuenta, enlace }) as Respuesta & Partial<Extract<MiradaDespacho, { ok: true }>>
  return r.ok && r.madre ? r as MiradaDespacho : { ok: false, texto: r.texto ?? 'No se ha podido mirar la carpeta.' }
}
export const ponerCarpetasDelDespacho = (cuenta: string, madre: string, carpetas: { empresa: string; carpeta: string; nombre: string }[], desde: string, quien: string | null) =>
  rpc<{ puestas: number; ya_tenian: number }>('conta_drive_carpetas_poner', { p_cuenta: cuenta, p_madre: madre, p_carpetas: carpetas, p_desde: desde, p_quien_nombre: quien })
