// src/modules/conta/services/enviarFacturasService.ts
//
// R23i · «Enviar las facturas»: la lista del mes (conta_envio_facturas_del_mes), el envío de una factura (la función del
// servidor conta-factura-enviar, que pasa por la puerta de la base), el interruptor y el texto del correo (Ajustes).

import { supabase } from '@/lib/supabase'
import { rpc } from '@/modules/conta/services/bd'

type Fila = Record<string, unknown>

export type EstadoEnvio = 'enviando' | 'enviada' | 'fallo' | 'entregada' | 'rebotada' | 'queja' | 'retrasada'

export interface AjusteEnvio {
  encendido: boolean
  asunto: string | null
  cuerpo: string | null
  remitente: string | null
  responderA: string | null
  encendidoAt: string | null
  encendidoPor: string | null
  /** El correo de la empresa: a él van las respuestas si no se pone otro. */
  empresaCorreo: string | null
}

export interface FacturaParaEnviar {
  invoiceId: string
  serie: string
  clienteCodigo: number
  prueba: boolean
  numero: string
  fecha: string
  totalCent: number
  partyId: string | null
  cliente: string
  correo: string | null
  correoVale: boolean
  pdfPath: string | null
  conPdf: boolean
  envios: number
  yaEnviada: boolean
  ultimo: { estado: EstadoEnvio; para: string; at: string; enviadaAt: string | null; motivo: string | null; quien: string | null } | null
}

export interface EnvioDelMes { ajuste: AjusteEnvio; facturas: FacturaParaEnviar[] }

const s = (x: unknown) => (x === null || x === undefined ? null : String(x))

export function deLaBase(r: Fila): EnvioDelMes {
  const a = (r.ajuste ?? {}) as Fila
  return {
    ajuste: {
      encendido: a.encendido === true, asunto: s(a.asunto), cuerpo: s(a.cuerpo), remitente: s(a.remitente), responderA: s(a.responder_a),
      encendidoAt: s(a.encendido_at), encendidoPor: s(a.encendido_por), empresaCorreo: s(a.empresa_correo),
    },
    facturas: ((r.facturas ?? []) as Fila[]).map((f) => {
      const u = f.ultimo as Fila | null
      return {
        invoiceId: String(f.invoice_id), serie: String(f.serie), clienteCodigo: Number(f.cliente_codigo), prueba: f.prueba === true,
        numero: String(f.numero ?? ''), fecha: String(f.fecha ?? ''), totalCent: Math.round(Number(f.total ?? 0) * 100),
        partyId: s(f.party_id), cliente: String(f.cliente ?? ''), correo: s(f.correo), correoVale: f.correo_vale === true,
        pdfPath: s(f.pdf_path), conPdf: f.con_pdf === true, envios: Number(f.envios ?? 0), yaEnviada: f.ya_enviada === true,
        ultimo: u ? { estado: String(u.estado) as EstadoEnvio, para: String(u.para ?? ''), at: String(u.at ?? ''), enviadaAt: s(u.enviada_at), motivo: s(u.motivo), quien: s(u.quien) } : null,
      }
    }),
  }
}

export async function leerEnvioDelMes(companyId: string, mes: string): Promise<EnvioDelMes> {
  return deLaBase(await rpc<Fila>('conta_envio_facturas_del_mes', { p_company: companyId, p_mes: mes }))
}

/** Enviar UNA factura (o reenviarla). Nunca lanza: dice qué ha pasado, en palabras. */
export async function enviarFactura(invoiceId: string, reenvio: boolean, quien: string | null): Promise<{ enviado: boolean; texto: string }> {
  if (!supabase) return { enviado: false, texto: 'No se ha enviado: no hay conexión con la base de datos.' }
  const { data, error } = await supabase.functions.invoke('conta-factura-enviar', { body: { factura: invoiceId, reenvio, quien } })
  if (!error && data && typeof data === 'object' && 'texto' in data) return data as { enviado: boolean; texto: string }
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const b = await ctx.clone().json().catch(() => null) as Fila | null
    if (b?.texto) return { enviado: false, texto: String(b.texto) }
    if (b?.error) return { enviado: false, texto: `No se ha enviado: ${String(b.error)}` }
    if (ctx.status === 404) return { enviado: false, texto: 'No se ha enviado: el envío de facturas aún no está publicado en este entorno.' }
  }
  return { enviado: false, texto: `No se ha enviado: ${error?.message ?? 'el envío no ha contestado'}.` }
}

/** Una URL firmada (una hora) para ver el PDF guardado al emitir. */
export async function urlPdfGuardado(ruta: string): Promise<string | null> {
  if (!supabase) return null
  const { data, error } = await supabase.storage.from('conta-documentos').createSignedUrl(ruta, 3600)
  return error ? null : data?.signedUrl ?? null
}

export const encenderEnvio = (companyId: string, encendido: boolean, quien: string | null) =>
  rpc<{ encendido: boolean; frase: string }>('conta_envio_facturas_encender', { p_company: companyId, p_encendido: encendido, p_quien_nombre: quien })

export const guardarTextoEnvio = (companyId: string, t: { asunto: string; cuerpo: string; remitente: string; responderA: string }, quien: string | null) =>
  rpc<{ frase: string }>('conta_envio_facturas_texto_guardar', {
    p_company: companyId, p_asunto: t.asunto, p_cuerpo: t.cuerpo, p_remitente: t.remitente, p_responder_a: t.responderA, p_quien_nombre: quien,
  })

/** El ajuste solo (Ajustes no necesita la lista): el mes da igual. */
export async function leerAjusteEnvio(companyId: string): Promise<AjusteEnvio> {
  return (await leerEnvioDelMes(companyId, '2000-01')).ajuste
}
