// src/modules/conta/services/driveControlService.ts
//
// CTL1 · El control de los documentos del correo: lo que no ha llegado a su carpeta de Drive y por qué (conta_drive_control_*).
// WAF1 · Y los que llegan por WhatsApp (conta_drive_whatsapp_*): la misma lista, con `buzon` nulo y su referencia en `gmail_id`.
import { rpc } from '@/modules/conta/services/bd'

export type ApunteAdjunto = { n: string; e: 'abierto' | 'copiado' | 'repetido' | 'logo' | 'otro' | 'falta' | 'a_mano'; m?: string }
export type CorreoControl = {
  buzon: string | null; gmail_id: string; momento_at: string | null; de: string | null; asunto: string | null; en: string | null
  estado: 'falta' | 'otros' | 'reintentar' | 'mirando'; motivo: string | null; adjuntos: ApunteAdjunto[]
  party_id: string | null; cliente: string | null; candidatos: { id: string; nombre: string }[] | null
  /** Las carpetas de Drive que se le parecen, cuando no está claro si ya tiene una. */
  carpetas?: { id: string; nombre: string }[] | null
}
export type ControlCorreo = {
  hay: boolean; activa?: boolean; desde?: string | null; mirado_at?: string | null; al_dia?: boolean
  /** Cuántos hay de cada estado; los que faltan, por motivo: «falta:sin_cliente». */
  cuentas?: Record<string, number>; lista?: CorreoControl[]
}
export type AccionControl = 'reintentar' | 'cliente' | 'carpeta' | 'cerrar' | 'ignorar'

export async function leerControl(cuenta: string): Promise<ControlCorreo> {
  const [correo, whatsapp] = await Promise.all([
    rpc<ControlCorreo>('conta_drive_control_leer', { p_cuenta: cuenta }), rpc<Pick<ControlCorreo, 'cuentas' | 'lista'>>('conta_drive_whatsapp_leer', { p_cuenta: cuenta }),
  ])
  return correo.hay ? juntar(correo, whatsapp) : correo
}
/** Las dos listas en una, de lo más nuevo a lo más viejo, con las cuentas sumadas. */
export function juntar(correo: ControlCorreo, whatsapp: Pick<ControlCorreo, 'cuentas' | 'lista'>): ControlCorreo {
  const cuentas = { ...correo.cuentas }
  for (const [k, n] of Object.entries(whatsapp.cuentas ?? {})) cuentas[k] = (cuentas[k] ?? 0) + n
  const lista = [...(correo.lista ?? []), ...(whatsapp.lista ?? [])].sort((a, b) => Date.parse(b.momento_at ?? '') - Date.parse(a.momento_at ?? '') || 0)
  return { ...correo, cuentas, lista }
}
export const buscarClientes = (cuenta: string, texto: string) => rpc<{ id: string; nombre: string; nif: string | null }[]>('conta_drive_control_clientes', { p_cuenta: cuenta, p_texto: texto })
export const decidirCorreo = (cuenta: string, c: CorreoControl, accion: AccionControl, quien: string | null, cliente?: string, siempre = false, carpeta: string | null = null) =>
  rpc<{ ok: boolean; correos: number }>(c.buzon ? 'conta_drive_control_decidir' : 'conta_drive_whatsapp_decidir', {
    p_cuenta: cuenta, ...(c.buzon ? { p_buzon: c.buzon, p_gmail: c.gmail_id } : { p_ref: c.gmail_id }),
    p_accion: accion, p_party: cliente ?? null, p_siempre: siempre, p_quien: quien, p_carpeta: carpeta,
  })
export const controlarDesde = (cuenta: string, desde: string) => rpc<{ ok: boolean; cambia: boolean }>('conta_drive_control_desde', { p_cuenta: cuenta, p_desde: desde })
