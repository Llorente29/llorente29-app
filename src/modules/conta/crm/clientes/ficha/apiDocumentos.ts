// src/modules/conta/crm/clientes/ficha/apiDocumentos.ts
//
// FD14 · Documentos de la ficha. Funciones y bucket comprobados contra supabase/migrations/20261217T2113_fd14_documentos.sql
// (regla 40): conta_crm_documentos_cliente, conta_crm_documento_guardar, conta_crm_documento_archivar,
// conta_crm_documentos_pedir, conta_crm_documentos_de_mensaje, conta_crm_documentos_de_serie,
// conta_crm_documento_requerido_guardar; bucket privado «conta-crm» (CRM05). Todo con la cuenta (regla 9).
import { supabase } from '@/lib/supabase'
import { hayBase, rpc } from '@/modules/conta/services/bd'
import { BUCKET } from '@/modules/conta/crm/tareas/api'
import { rutaArchivo } from '@/modules/conta/crm/tareas/modelo'
import type { DocumentosCliente, EstadoDocumento } from '@/modules/conta/crm/clientes/ficha/modeloDocumentos'

export const leerDocumentos = (cuenta: string, party: string) =>
  rpc<DocumentosCliente>('conta_crm_documentos_cliente', { p_cuenta: cuenta, p_party: party })

export interface Guardado { id: string; texto: string; sustituye: string | null; caduca_el: string | null; peticiones_cerradas: number }

/** Sube el archivo al bucket (carpeta del cliente) y lo apunta como documento. Contesta con el texto de la base. */
export async function subirDocumento(cuenta: string, party: string, archivo: Blob & { name?: string }, nombre: string,
  opciones: { requerido?: string | null; caducaEl?: string | null; mensaje?: string | null } = {}): Promise<Guardado> {
  hayBase()
  const ruta = rutaArchivo(cuenta, 'cliente', party, nombre, crypto.randomUUID())
  const { error: e1 } = await supabase!.storage.from(BUCKET).upload(ruta, archivo, { contentType: archivo.type || undefined })
  if (e1) throw new Error(`No se pudo subir «${nombre}»: ${e1.message}`)
  return await rpc<Guardado>('conta_crm_documento_guardar', {
    p_cuenta: cuenta, p_party: party, p_ruta: ruta, p_nombre: nombre, p_tipo_mime: archivo.type || null, p_bytes: archivo.size,
    p_requerido: opciones.requerido ?? null, p_caduca_el: opciones.caducaEl ?? null,
    p_origen: opciones.mensaje ? 'correo' : 'subido', p_mensaje: opciones.mensaje ?? null,
  })
}

export const archivarDocumento = (id: string, archivar = true) =>
  rpc<string>('conta_crm_documento_archivar', { p_archivo: id, p_archivar: archivar })

export const pedirDocumentos = (cuenta: string, party: string, requeridos: string[], asunto: string, texto: string, recordar: string) =>
  rpc<{ id: string; texto: string; para: string; pedidos: number }>('conta_crm_documentos_pedir', {
    p_cuenta: cuenta, p_party: party, p_requeridos: requeridos, p_asunto: asunto, p_texto: texto, p_recordar: recordar,
  })

export interface DestinoMensaje { party_id: string | null; nombre?: string; requeridos?: { id: string; nombre: string; estado: EstadoDocumento }[] }
export const destinoDeMensaje = (cuenta: string, mensaje: string) =>
  rpc<DestinoMensaje>('conta_crm_documentos_de_mensaje', { p_cuenta: cuenta, p_mensaje: mensaje })

export const ponerDeSerie = (cuenta: string) => rpc<string>('conta_crm_documentos_de_serie', { p_cuenta: cuenta })

export const guardarRequerido = (cuenta: string, r: { id: string | null; tipo: string | null; nombre: string; caducaMeses: number | null; activo: boolean }) =>
  rpc<string>('conta_crm_documento_requerido_guardar', {
    p_cuenta: cuenta, p_id: r.id, p_tipo_cliente: r.tipo, p_nombre: r.nombre, p_caduca_meses: r.caducaMeses, p_activo: r.activo,
  })

/** Enlace firmado de 10 minutos para abrir o bajar un documento. */
export async function enlaceDocumento(ruta: string, nombre?: string): Promise<string> {
  hayBase()
  const { data, error } = await supabase!.storage.from(BUCKET).createSignedUrl(ruta, 600, nombre ? { download: nombre } : undefined)
  if (error || !data) throw new Error(`No se pudo abrir el documento: ${error?.message ?? 'sin enlace'}`)
  return data.signedUrl
}

/** Los primeros bytes, para mirar el tipo por su contenido. */
export async function cabecera(b: Blob): Promise<Uint8Array> {
  return new Uint8Array(await b.slice(0, 512).arrayBuffer())
}
