// src/modules/conta/laboral/equipo/datosEmpresaService.ts
//
// Lee y guarda los datos laborales de la empresa (lab_empresa_ver y sus «guardar»). Nadie escribe directo en las tablas.

import { supabase } from '@/lib/supabase'
import { motivoLogoNoValido } from '@/modules/conta/services/esqueletoService'
import type { DatosDeEmpresa, Fila } from './datosEmpresa'

// Las funciones aún no están en database.ts. Se llaman como método de supabase (con su «this»).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (nombre: string, args: object) => (supabase!.rpc as any)(nombre, args) as Promise<{ data: unknown; error: { message?: string; code?: string } | null }>

/** null: esta persona no tiene estos datos (o la base aún no los tiene). */
export async function leerDatosEmpresa(companyId: string): Promise<DatosDeEmpresa | null> {
  if (!supabase) throw new Error('Sin conexión con la base.')
  const { data, error } = await rpc('lab_empresa_ver', { p_company: companyId })
  if (error) {
    if (error.code === '42501' || error.code === 'PGRST202') return null
    throw new Error(`No se han podido leer los datos de la empresa: ${error.message}`)
  }
  return data as DatosDeEmpresa
}

/** Lo que falla al guardar, dicho para la persona; null si fue bien. */
async function guardar(nombre: string, args: object): Promise<string | null> {
  if (!supabase) return 'Sin conexión con la base.'
  const { data, error } = await rpc(nombre, args)
  if (error) return error.code === '42501' || error.message?.includes('NO_AUTORIZADO') ? 'No tienes permiso para cambiarlo.' : `No se ha podido guardar: ${error.message}`
  const r = data as { ok: boolean; faltan?: { mensaje: string }[] }
  return r.ok ? null : (r.faltan ?? []).map((f) => f.mensaje).join(' ') || 'No se ha guardado.'
}

export const guardarEmpresa = (companyId: string, datos: Fila) => guardar('lab_empresa_guardar', { p_company: companyId, p_datos: datos })
export const guardarCentro = (locationId: string, datos: Fila) => guardar('lab_centro_guardar', { p_location: locationId, p_datos: datos })
export const guardarCuenta = (companyId: string, cuenta: string, extra: { p_nota?: string; p_principal?: boolean; p_quitar?: boolean } = {}) =>
  guardar('lab_empresa_cuenta_guardar', { p_company: companyId, p_cuenta: cuenta, ...extra })
/** La actividad con la que cotiza una cuenta (NOM2c): la clasificación de 2025. */
export const guardarActividad = (companyId: string, cuenta: string, codigo: string, desde?: string) =>
  guardar('lab_actividad_guardar', { p_company: companyId, p_cuenta: cuenta, p_version: '2025', p_codigo: codigo, ...(desde ? { p_desde: desde } : {}) })

const SELLOS = 'lab-sellos'

/** El sello del recibo, en su sitio privado: solo de quien lleva la empresa. El de antes se borra. */
export async function subirSello(accountId: string, companyId: string, fichero: File, anterior: string | null): Promise<string | null> {
  const motivo = motivoLogoNoValido(fichero)
  if (motivo) return motivo.replace(/logo/g, 'sello')
  if (!supabase) return 'Sin conexión con la base.'
  const ext = fichero.type === 'image/png' ? 'png' : fichero.type === 'image/webp' ? 'webp' : 'jpg'
  const ruta = `${accountId}/${companyId}/sello-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from(SELLOS).upload(ruta, fichero, { contentType: fichero.type })
  if (error) return `No se ha podido subir el sello: ${error.message}`
  const porque = await guardarEmpresa(companyId, { sello_path: ruta })
  if (porque === null && anterior) await supabase.storage.from(SELLOS).remove([anterior])
  return porque
}

export async function quitarSello(companyId: string, anterior: string): Promise<string | null> {
  const porque = await guardarEmpresa(companyId, { sello_path: '' })
  if (porque === null) await supabase!.storage.from(SELLOS).remove([anterior])
  return porque
}
