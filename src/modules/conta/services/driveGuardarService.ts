// src/modules/conta/services/driveGuardarService.ts
//
// GDR1 · Guardar en Drive lo que mandan los clientes: lo que la Puerta pide a la base (conta_drive_conexion_estado) y a
// la función conta-drive-guardar (conectar, desconectar, carpeta CLIENTES, encender, pasar ahora).
import { supabase } from '@/lib/supabase'
import { rpc } from '@/modules/conta/services/bd'

export type ConexionDrive = {
  estado: 'sin_conectar' | 'conectada' | 'reconectar'; correo?: string | null; motivo?: string | null; activa: boolean
  carpeta_madre_id?: string | null; carpeta_madre_nombre?: string | null; guardar_desde?: string | null
  ultima_pasada_at?: string | null; ultimo_texto?: string | null; ultimo_fallo?: string | null
  guardados?: number; pendientes?: number; carpetas_creadas?: number
}
type Respuesta = { ok?: boolean; texto?: string; url?: string; nombre?: string }

export const leerConexion = (cuenta: string) => rpc<ConexionDrive>('conta_drive_conexion_estado', { p_cuenta: cuenta })

async function llamar(body: Record<string, unknown>): Promise<Respuesta> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await supabase.functions.invoke('conta-drive-guardar', { body })
  if (!error) return (data ?? {}) as Respuesta
  const ctx = (error as { context?: Response }).context
  const cuerpo = ctx && typeof ctx.json === 'function' ? await ctx.clone().json().catch(() => null) as Respuesta | null : null
  if (cuerpo?.texto) return { ok: false, texto: cuerpo.texto }
  return { ok: false, texto: ctx?.status === 404 ? 'Guardar en Drive aún no está publicado en este entorno.' : `No se ha podido: ${error.message}` }
}

/** Devuelve la página de Google a la que hay que ir (y vuelve a la ruta actual). */
export const conectarDrive = (cuenta: string) =>
  llamar({ accion: 'conectar', cuenta, origen: window.location.origin, ruta: window.location.pathname })
export const desconectarDrive = (cuenta: string) => llamar({ accion: 'desconectar', cuenta })
export const ponerCarpetaClientes = (cuenta: string, enlace: string, activa: boolean | null, quien: string | null) =>
  llamar({ accion: 'madre', cuenta, enlace, activa, quien })
export const pasarGuardado = (cuenta: string) => llamar({ accion: 'pasar', cuenta })
export const ajustarGuardado = (cuenta: string, activa: boolean, quien: string | null) =>
  rpc<{ ok: boolean }>('conta_drive_conexion_ajustar', { p_cuenta: cuenta, p_carpeta_madre: null, p_nombre: null, p_activa: activa, p_quien_nombre: quien })

// GDP1 · Remitentes de proveedores: sus facturas con adjunto, de contacto@, van a la carpeta de gastos de la empresa.
export type RemitenteProveedor = {
  id: string; company_id: string; empresa: string; patron: string; desde: string; activa: boolean; nota: string | null; carpeta: boolean; correos: number
}
export const leerRemitentes = (cuenta: string) => rpc<RemitenteProveedor[]>('conta_drive_remitentes', { p_cuenta: cuenta })
export const guardarRemitente = (cuenta: string, empresa: string, patron: string, desde: string | null, quien: string | null) =>
  rpc<{ ok: boolean; patron: string; carpeta: boolean; compartido: boolean }>('conta_drive_remitente_guardar',
    { p_cuenta: cuenta, p_company: empresa, p_patron: patron, p_desde: desde, p_activa: true, p_nota: null, p_quien: quien })
export const quitarRemitente = (cuenta: string, id: string) => rpc<null>('conta_drive_remitente_quitar', { p_cuenta: cuenta, p_id: id })
export type CorreoARevisar = { buzon: string; gmail_id: string; asunto: string | null; de: string | null; visto: string; candidatas: { id: string; nombre: string }[] | null }
export const leerARevisar = (cuenta: string) => rpc<CorreoARevisar[]>('conta_drive_proveedor_a_revisar', { p_cuenta: cuenta })
export const asignarCorreo = (cuenta: string, buzon: string, gmail: string, empresa: string) =>
  rpc<null>('conta_drive_proveedor_asignar', { p_cuenta: cuenta, p_buzon: buzon, p_gmail: gmail, p_company: empresa })
