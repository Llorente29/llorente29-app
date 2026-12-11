// src/modules/conta/certificados/api.ts
//
// CRT02 · Lo que Certificados y notificaciones pide a la base (20261211T2125_crt01_certificados, prefijo conta_cyn_).
// Las pantallas leen con las funciones conta_cyn_* (security invoker: cada despacho ve lo suyo) y escriben en sus
// tablas. De lo común (party, conta_servicio, conta_gestoria_cliente) solo se LEE. Nunca una clave ni un fichero.
import { supabase } from '@/lib/supabase'
import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import type {
  Ajuste, FichaCliente, FilaApoderamientoPendiente, FilaBandeja, FilaCaducidad,
} from '@/modules/conta/certificados/modelo'

export interface Cliente { party_id: string; nombre: string; nif: string | null }
export interface Servicio { id: string; nombre: string }

async function ok<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(mensaje(que, error as never))
  return data as T
}

export const leerBandeja = (cuenta: string) => rpc<FilaBandeja[]>('conta_cyn_bandeja', { p_cuenta: cuenta })
export const leerCaducidades = (cuenta: string, dias = 90) => rpc<FilaCaducidad[]>('conta_cyn_caducidades', { p_cuenta: cuenta, p_dias: dias })
export const leerPendientes = (cuenta: string) => rpc<FilaApoderamientoPendiente[]>('conta_cyn_apoderamientos_pendientes', { p_cuenta: cuenta })
export const leerFicha = (cuenta: string, party: string) => rpc<FichaCliente>('conta_cyn_ficha', { p_cuenta: cuenta, p_party: party })
export const plazoPropuesto = (notificacion: string) =>
  rpc<{ dias: number; habiles: boolean; hasta: string }>('conta_cyn_plazo_propuesto', { p_notificacion: notificacion })
export const abrir = (notificacion: string, hasta: string | null, origen: 'tabla' | 'persona') =>
  rpc<string>('conta_cyn_abrir', { p_notificacion: notificacion, p_plazo_hasta: hasta, p_plazo_origen: origen })
export const contestar = (notificacion: string) => rpc<string>('conta_cyn_contestar', { p_notificacion: notificacion })
export const pedirApoderamiento = (cuenta: string, party: string) =>
  rpc<string>('conta_cyn_pedir_apoderamiento', { p_cuenta: cuenta, p_party: party, p_organismo: 'aeat' })
export const altaNotificacion = (cuenta: string, datos: {
  party_id: string; organismo: string; via: string; tipo: string; asunto: string; referencia?: string; puesta_at: string
}) => rpc<string>('conta_cyn_notificacion_alta', { p_cuenta: cuenta, p_datos: { ...datos, origen: 'manual' } })

/** Los clientes del despacho (su ficha de party), por nombre. */
export async function leerClientes(cuenta: string): Promise<Cliente[]> {
  const filas = await ok<{ party_id: string; party: { name: string; tax_id: string | null } | null }[]>(
    tabla('conta_gestoria_cliente').select('party_id, party:party_id(name, tax_id)').eq('account_id', cuenta),
    'No se han podido leer los clientes')
  return filas.map((f) => ({ party_id: f.party_id, nombre: f.party?.name ?? 'Sin nombre', nif: f.party?.tax_id ?? null }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
}

export const leerServicios = (cuenta: string) =>
  ok<Servicio[]>(tabla('conta_servicio').select('id, nombre').eq('account_id', cuenta).eq('activo', true).order('nombre'),
    'No se han podido leer los servicios')

export async function leerAjuste(cuenta: string): Promise<Ajuste | null> {
  const f = await ok<Ajuste[]>(tabla('conta_cyn_ajuste').select('*').eq('account_id', cuenta), 'No se ha podido leer el ajuste')
  return f[0] ?? null
}

export async function guardarAjuste(cuenta: string, a: Partial<Omit<Ajuste, 'account_id'>>): Promise<void> {
  const uid = (await supabase?.auth.getUser())?.data.user?.id ?? null
  await ok(tabla('conta_cyn_ajuste').upsert({ account_id: cuenta, ...a, updated_at: new Date().toISOString(), updated_by: uid }), 'No se ha podido guardar')
}

export async function miUsuario(): Promise<string | null> {
  return (await supabase?.auth.getUser())?.data.user?.id ?? null
}

export async function altaCertificado(cuenta: string, c: {
  party_id: string; tipo: string; titular_nombre: string; titular_nif?: string | null; emisor: string; caduca_el: string; donde: string; donde_detalle?: string | null
}): Promise<void> {
  await ok(tabla('conta_cyn_certificado').insert({ account_id: cuenta, ...c, creado_por: await miUsuario() }), 'No se ha podido guardar el certificado')
}

export async function bajaCertificado(id: string, baja: 'renovado' | 'revocado' | 'no_se_usa'): Promise<void> {
  await ok(tabla('conta_cyn_certificado').update({ baja, baja_at: new Date().toISOString() }).eq('id', id), 'No se ha podido dar de baja')
}

export async function altaApoderamiento(cuenta: string, a: {
  party_id: string; organismo: string; para: string; codigo?: string | null; desde?: string | null; hasta?: string | null
}): Promise<void> {
  await ok(tabla('conta_cyn_apoderamiento').insert({ account_id: cuenta, ...a, estado: 'vigente', creado_por: await miUsuario() }),
    'No se ha podido guardar el apoderamiento')
}

export async function marcarApoderamiento(id: string, estado: 'vigente' | 'revocado' | 'rechazado', hasta?: string | null): Promise<void> {
  await ok(tabla('conta_cyn_apoderamiento').update({ estado, ...(hasta !== undefined ? { hasta } : {}) }).eq('id', id), 'No se ha podido cambiar')
}
