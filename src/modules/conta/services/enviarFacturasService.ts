// src/modules/conta/services/enviarFacturasService.ts
//
// R23i · «Enviar las facturas»: la lista del mes (conta_envio_facturas_del_mes), el envío de una factura (la función del
// servidor conta-factura-enviar, que pasa por la puerta de la base), el interruptor y el texto del correo (Ajustes).
// R23s · Y por dónde sale: el Gmail de la empresa (conectar, la dirección con su correo de prueba, desconectar: la función
// conta-envio-gmail) o el servicio de correo de Sumied.

import { supabase } from '@/lib/supabase'
import { rpc } from '@/modules/conta/services/bd'

type Fila = Record<string, unknown>

export type EstadoEnvio = 'enviando' | 'enviada' | 'fallo' | 'entregada' | 'rebotada' | 'queja' | 'retrasada'

export type EstadoGmail = 'sin_conectar' | 'conectada' | 'reconectar'

/** R23s · El Gmail de la empresa, lo público (el permiso de Google nunca sale de la base). */
export interface GmailEmpresa {
  estado: EstadoGmail
  desde: string | null
  pruebaPara: string | null
  pruebaAt: string | null
  comprobadoAt: string | null
  comprobadoPor: string | null
  motivo: string | null
  conectadoAt: string | null
  conectadoPor: string | null
  /** A16 · El nombre que ve el cliente en «De». Null: el de la empresa. Con su traza: cuándo y quién. */
  nombreRemitente: string | null
  nombreRemitenteAt: string | null
  nombreRemitentePor: string | null
}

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
  /** R23s · Por dónde sale: el Gmail de la empresa o el servicio de correo de Sumied. */
  via: 'gmail' | 'resend'
  gmail: GmailEmpresa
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

function deGmail(g: Fila): GmailEmpresa {
  const e = String(g.estado ?? '')
  return {
    estado: e === 'conectada' || e === 'reconectar' ? e : 'sin_conectar', desde: s(g.desde), pruebaPara: s(g.prueba_para), pruebaAt: s(g.prueba_at),
    comprobadoAt: s(g.comprobado_at), comprobadoPor: s(g.comprobado_por), motivo: s(g.motivo), conectadoAt: s(g.conectado_at), conectadoPor: s(g.conectado_por),
    nombreRemitente: s(g.nombre_remitente), nombreRemitenteAt: s(g.nombre_remitente_at), nombreRemitentePor: s(g.nombre_remitente_por),
  }
}

export function deLaBase(r: Fila): EnvioDelMes {
  const a = (r.ajuste ?? {}) as Fila
  return {
    ajuste: {
      encendido: a.encendido === true, asunto: s(a.asunto), cuerpo: s(a.cuerpo), remitente: s(a.remitente), responderA: s(a.responder_a),
      encendidoAt: s(a.encendido_at), encendidoPor: s(a.encendido_por), empresaCorreo: s(a.empresa_correo),
      via: a.via === 'resend' ? 'resend' : 'gmail',
      gmail: deGmail((a.gmail ?? {}) as Fila),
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

export interface ResultadoEnvio {
  enviado: boolean; texto: string
  /** R23s · Gmail ha puesto un límite: la pantalla para y se sigue después. */
  limite?: boolean
  /** R23s · Google ya no acepta el permiso: la pantalla para y pide volver a conectar. */
  reconectar?: boolean
}

/** Enviar UNA factura (o reenviarla). Nunca lanza: dice qué ha pasado, en palabras. */
export async function enviarFactura(invoiceId: string, reenvio: boolean, quien: string | null): Promise<ResultadoEnvio> {
  if (!supabase) return { enviado: false, texto: 'No se ha enviado: no hay conexión con la base de datos.' }
  const { data, error } = await supabase.functions.invoke('conta-factura-enviar', { body: { factura: invoiceId, reenvio, quien } })
  if (!error && data && typeof data === 'object' && 'texto' in data) return data as ResultadoEnvio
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

// ── 25/12 · El envío automático (las facturas que Sumied emite sola) ─────────

export interface EnvioAutomatico {
  conectado: boolean
  at: string | null
  por: string | null
  /** Quien mira puede cambiarlo (administrador de la plataforma). */
  puede: boolean
  /** Ya emitidas solas y sin enviar ni intentar. */
  pendientes: number
  /** Días hábiles completos que se espera después del cargo; null: sin espera propia. */
  esperaDias: number | null
  /** La empresa emite sola su mes y esa emisión está apagada. */
  emisionApagada: boolean
}

export async function leerEnvioAutomatico(companyId: string): Promise<EnvioAutomatico> {
  const r = await rpc<Fila>('conta_envio_solo_ver', { p_company: companyId })
  return {
    conectado: r.conectado === true, at: s(r.at), por: s(r.por), puede: r.puede === true, pendientes: Number(r.pendientes ?? 0),
    esperaDias: r.espera_dias == null ? null : Number(r.espera_dias), emisionApagada: r.emision_apagada === true,
  }
}

export const ponerEnvioAutomatico = (companyId: string, conectar: boolean) =>
  rpc<{ conectado: boolean; frase: string }>('conta_envio_solo_poner', { p_company: companyId, p_conectar: conectar })

// ── R23s · El Gmail de la empresa ──────────────────────────────────────────────

export type AccionGmail = 'estado' | 'conectar' | 'vuelta' | 'desde' | 'desconectar'
export interface RespuestaGmail { ok: boolean; texto: string; url?: string; alta?: boolean; reconectar?: boolean }

/** La función conta-envio-gmail. Nunca lanza: dice qué ha pasado, en palabras. */
export async function gmail(accion: AccionGmail, cuerpo: Record<string, unknown>): Promise<RespuestaGmail> {
  if (!supabase) return { ok: false, texto: 'No hay conexión con la base de datos.' }
  const { data, error } = await supabase.functions.invoke('conta-envio-gmail', { body: { accion, ...cuerpo } })
  if (!error && data && typeof data === 'object' && 'texto' in data) return data as RespuestaGmail
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    if (ctx.status === 404) return { ok: false, texto: 'La conexión con Google aún no está publicada en este entorno.' }
    const b = await ctx.clone().json().catch(() => null) as Fila | null
    if (b?.texto) return { ok: false, texto: String(b.texto) }
  }
  return { ok: false, texto: error?.message ?? 'Google no ha contestado.' }
}

/** «Ha llegado bien» o «ha llegado desde otra dirección», después del correo de prueba. */
export const comprobarDesdeGmail = (companyId: string, bien: boolean, quien: string | null) =>
  rpc<{ bien: boolean; frase: string }>('conta_envio_gmail_comprobar', { p_company: companyId, p_bien: bien, p_quien_nombre: quien })

/** A16 · El nombre que ve el cliente en «De» (vacío: el de la empresa). Lo guarda un administrador o un encargado. */
export const guardarNombreRemitente = (companyId: string, nombre: string, quien: string | null) =>
  rpc<{ nombre: string | null; frase: string }>('conta_envio_gmail_nombre', { p_company: companyId, p_nombre: nombre, p_quien_nombre: quien })

/** Por dónde sale: el Gmail de la empresa o el servicio de correo de Sumied (solo un administrador). */
export const cambiarViaEnvio = (companyId: string, via: 'gmail' | 'resend', quien: string | null) =>
  rpc<{ via: string; frase: string }>('conta_envio_facturas_via', { p_company: companyId, p_via: via, p_quien_nombre: quien })

/** Dónde guarda la página de vuelta de Google a qué página volver (solo el camino, en este navegador). */
export const CLAVE_VUELTA_GOOGLE = 'sumied.google.vuelta'
export const PARAM_GOOGLE_CODIGO = 'google_code'
export const PARAM_GOOGLE_ESTADO = 'google_state'
export const PARAM_GOOGLE_ERROR = 'google_error'

/** F3b-2 · Cómo acabó una tanda de envíos: cuántas salieron, cuáles no (con su porqué) y si se paró antes de acabar. */
export interface TandaEnviada { bien: number; de: number; mal: string[]; parada: string | null }

/**
 * F3b-2 · Enviar varias facturas, una detrás de otra, con una pausa entre cada una (el proveedor admite pocos envíos por segundo).
 * Si Gmail pone un límite o Google retira el permiso, se para: lo que queda se envía después. La usan «Enviar las facturas» y el
 * paso 3 «Revisar y emitir»: una sola manera de enviar. Nunca lanza.
 */
export async function enviarTanda(lista: readonly { invoiceId: string; numero: string; cliente: string }[], reenvio: boolean, quien: string | null,
  alAvanzar: (texto: string) => void, pausaMs = 600): Promise<TandaEnviada> {
  const mal: string[] = []
  let bien = 0
  let parada: string | null = null
  for (let i = 0; i < lista.length; i++) {
    const f = lista[i]
    alAvanzar(lista.length === 1 ? `Enviando la ${f.numero}…` : `Enviando ${i + 1} de ${lista.length}…`)
    const r = await enviarFactura(f.invoiceId, reenvio, quien)
    if (r.enviado) bien++; else mal.push(`${f.numero} (${f.cliente}): ${r.texto}`)
    if (r.limite || r.reconectar) {
      const quedan = lista.length - i - 1
      parada = r.limite
        ? `Gmail ha puesto un límite de envíos por ahora: se ha parado${quedan ? ` y quedan ${quedan} por enviar` : ''}. Vuelve a pulsar «Enviar» dentro de un rato; las ya enviadas no se repiten.`
        : `Google ya no deja a Sumied enviar desde el Gmail de la empresa: se ha parado${quedan ? ` y quedan ${quedan} por enviar` : ''}. Vuelve a conectar en Ajustes › Ejercicio.`
      break
    }
    if (i < lista.length - 1) await new Promise((x) => setTimeout(x, pausaMs))
  }
  return { bien, de: lista.length, mal, parada }
}

// ── Firma con logo del correo ───────────────────────────────────────────────────

export interface FirmaEmpresa {
  activa: boolean; nombre: string; empresa: string; lema: string; direccion: string; telefonos: string; correo: string; aviso: string
  logoTipo: string | null; logoB64: string | null; cambiadoAt: string | null; cambiadoPor: string | null
}

export async function leerFirma(companyId: string): Promise<FirmaEmpresa> {
  const r = await rpc<Fila>('conta_envio_firma_leer', { p_company: companyId })
  const t = (x: unknown) => (x === null || x === undefined ? '' : String(x))
  return {
    activa: r.activa === true, nombre: t(r.nombre), empresa: t(r.empresa), lema: t(r.lema), direccion: t(r.direccion), telefonos: t(r.telefonos),
    correo: t(r.correo), aviso: t(r.aviso), logoTipo: s(r.logo_tipo), logoB64: s(r.logo_b64), cambiadoAt: s(r.cambiado_at), cambiadoPor: s(r.cambiado_por),
  }
}

/** `logo`: undefined no lo toca; null lo quita; con datos, lo cambia. */
export const guardarFirma = (companyId: string, f: Omit<FirmaEmpresa, 'logoTipo' | 'logoB64' | 'cambiadoAt' | 'cambiadoPor'>,
  logo: { tipo: string; b64: string } | null | undefined, quien: string | null) =>
  rpc<{ frase: string }>('conta_envio_firma_guardar', {
    p_company: companyId, p_quien_nombre: quien,
    p_datos: { ...f, ...(logo === null ? { quitar_logo: true } : logo ? { logo_tipo: logo.tipo, logo_b64: logo.b64 } : {}) },
  })
