// supabase/functions/_shared/facturaQboEnviar.ts
//
// R23i · Mandar UNA factura emitida a su cliente, con el PDF guardado al emitir (nunca otro). Sin Deno ni red propia: lo
// que toca fuera llega en `Piezas`, para que las unitarias lo prueben con un proveedor simulado
// (tests/unit/modules/conta/r23i/enviar.test.ts). Lo usa conta-factura-enviar.
//
// En orden, y si algo falla no se sigue (regla 8: siempre devuelve qué ha pasado, en palabras):
//   1. LA PUERTA DE LA BASE (conta_envio_factura_empezar, con la sesión de quien pulsa): el interruptor de la empresa, el
//      permiso, el PDF guardado, el correo de la ficha y que no esté ya enviada (salvo «Reenviar»). Si dice que no, no se
//      apunta nada y no se toca el proveedor.
//   2. La puerta de las demos: una cuenta de demostración solo manda al buzón de pruebas fijo.
//   3. El freno de siempre de las facturas de venta («factura_venta» en CORREO_MARCA_ABIERTOS, cerrado hasta que Julio lo
//      abra), y por dónde sale: R23s · el Gmail de la empresa (desde la dirección comprobada; las respuestas, a la misma
//      salvo que Ajustes diga otra) o, la otra opción, el servicio de correo de Sumied (el remitente de Sumied o uno de un
//      dominio verificado).
//   4. El PDF guardado (pdf_path de la factura, el mismo que dejó la emisión) y el correo, con sus mismos bytes.
//   5. El resultado, en el registro del envío (conta_envio_factura_resultado, con la clave de servicio). Si Gmail pone un
//      límite, se dice y quien llama para (se sigue después); si Google ya no acepta el permiso, «volver a conectar».

import { CID_LOGO_FIRMA, correoFacturaQbo, type DatosTexto, dominiosVerificados, nombreAdjunto, remitenteEnvio, type FirmaCorreo } from './facturaQboCorreo.ts'
import { correoValido } from './facturaVentaCorreo.ts'
import { nombreVisible, type TipoFallo } from './gmail/gmail.ts'

export interface Empezado {
  envio: string; para: string; pdf_path: string; numero: string; fecha: string; total: number | string; cliente: string; mes: string
  empresa: string; empresa_correo: string | null; asunto: string | null; cuerpo: string | null; remitente: string | null; responder_a: string | null
  account_id: string; company_id: string
  /** R23s · Por dónde sale (lo dice la base) y, por Gmail, desde qué dirección comprobada. */
  via?: 'gmail' | 'resend'; gmail_desde?: string | null
  /** A16 · El nombre que ve el cliente en «De» (Ajustes › Ejercicio). Null o vacío: el de la empresa. Solo el nombre visible:
   *  el texto del correo y la factura siguen con el de la empresa (el emisor legal). */
  gmail_nombre?: string | null
}

/** R23s · El correo para el Gmail de la empresa: lo mismo, con el PDF en bytes (los mismos que se guardaron al emitir). */
export interface CorreoPorGmail {
  desde: string; desdeNombre: string; para: string; responderA: string; asunto: string; texto: string; html: string
  adjunto: { nombre: string; bytes: Uint8Array }
  /** El logo de la firma, incrustado en el HTML («cid:firma-logo»). */
  imagenes?: { cid: string; tipo: string; bytes: Uint8Array }[]
}

export interface CorreoAlProveedor {
  from: string; to: string[]; subject: string; html: string; text: string; reply_to?: string
  attachments: { filename: string; content: string }[]
}

export interface Piezas {
  /** conta_envio_factura_empezar con la sesión de quien pulsa: o lo empezado, o el porqué (de la base, en palabras). */
  empezar: (factura: string, reenvio: boolean, quien: string | null) => Promise<{ ok: true; e: Empezado } | { ok: false; porque: string }>
  /** conta_envio_factura_resultado con la clave de servicio. */
  apuntar: (envio: string, ok: boolean, proveedorId: string | null, motivo: string | null, remitente: string | null, asunto: string | null, proveedor: 'gmail' | 'resend') => Promise<void>
  /** ¿La cuenta es de verdad? (false: demostración). */
  esDeVerdad: (accountId: string) => Promise<boolean>
  /** NOE1 · ¿Se le puede escribir a este correo desde esta cuenta? (false: ha pedido no recibir nada). Sin él, sí. */
  puedeEscribir?: (accountId: string, para: string) => Promise<boolean>
  /** ¿Está abierto el freno de «factura_venta» para este destino? */
  frenoAbierto: (para: string) => boolean
  /** El PDF guardado, en bytes; null si no se puede leer. */
  bajarPdf: (ruta: string) => Promise<Uint8Array | null>
  /** El proveedor: o el id del correo, o el porqué. */
  mandar: (c: CorreoAlProveedor, envio: string) => Promise<{ ok: true; id: string } | { ok: false; porque: string; empresa?: boolean }>
  /** R23s · El Gmail de la empresa: o el id del mensaje, o qué ha pasado (permiso, límite u otro). `pasajero`: Gmail no lo ha cogido ahora;
   *  `empresa`: no es cosa de este correo (el permiso no se puede renovar, falta el alta en Google); `dudoso`: no se sabe si ha salido. */
  gmail: (empresa: string, c: CorreoPorGmail, envio: string) => Promise<{ ok: true; id: string } | { ok: false; tipo: TipoFallo; porque: string; pasajero?: boolean; empresa?: boolean; dudoso?: boolean }>
  /** La firma de la empresa (con los bytes de su logo); null: sin firma. Opcional: sin ella, el correo sale como siempre. */
  firma?: (companyId: string) => Promise<{ firma: FirmaCorreo; logo: { tipo: string; bytes: Uint8Array } | null } | null>
  /** CB4 · Lo que el correo cuenta de la factura: quién factura, los servicios y cómo se cobró. Opcional y tolerante: si falla o
   *  no hay dato, el correo sale igual y sin esos párrafos (nunca frena un envío). */
  detalle?: (envio: string, companyId: string) => Promise<{ emisor?: string | null; servicios?: string | null; cobro?: string | null; mesDeCuota?: string | null; mesDelCobro?: string | null; trato?: 'tu' | 'vosotros' | null } | null>
  buzonDePruebas: string | null
  dominiosVerificados: string | null
}

export interface Resultado {
  enviado: boolean; texto: string; para?: string; envio?: string; demo?: boolean
  /** R23s · Gmail ha puesto un límite: quien llama para y se sigue después. */
  limite?: boolean
  /** R23s · Google ya no acepta el permiso: hay que volver a conectar (Ajustes). */
  reconectar?: boolean
  /** No es cosa de esta factura: ahora no saldría ninguna de la empresa. Quien envía varias, para. */
  parar?: boolean
  /** Se arregla solo y no es de la empresa (Gmail no lo ha cogido ahora): quien envía varias sigue con la siguiente y, a la tercera seguida, para. */
  pasajero?: boolean
  /** Otra pasada la está enviando o ya la ha enviado: no es un fallo. */
  yaEsta?: boolean
}

/** Lo que llevan escrito, al final, los fallos que no son de la factura: se arreglan solos o en Ajustes. */
const LUEGO = 'Las que faltan, se envían más tarde.'
/**
 * Los fallos con esa frase no cuentan como un intento para quien envía solo, que vuelve a probar en la pasada siguiente. La base los cuenta
 * igual (_conta_envio_solo_pendientes, con este mismo texto).
 */
export const FALLO_PASAJERO = /Las que faltan, se envían más tarde/
/** Lo que dice la base (conta_envio_factura_empezar y las de las notas) cuando lo que falta es de la empresa, no de la factura. */
const ES_DE_LA_EMPRESA = /está apagado en esta empresa|está desconectado en esta empresa|Gmail de la empresa no está conectado|Google ya no deja a Sumied enviar|Falta comprobar desde qué dirección/
/** Lo que dice la base cuando otra pasada la está mandando o ya la ha mandado. */
const YA_ESTA = /ya se está enviando|ya se envió/

export function base64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export async function enviarFacturaQbo(p: Piezas, factura: string, reenvio: boolean, quien: string | null): Promise<Resultado> {
  // 1 · La puerta de la base.
  const ini = await p.empezar(factura, reenvio, quien)
  if (!ini.ok) {
    return { enviado: false, texto: ini.porque, ...(ES_DE_LA_EMPRESA.test(ini.porque) ? { parar: true } : {}), ...(YA_ESTA.test(ini.porque) ? { yaEsta: true } : {}) }
  }
  const e = ini.e
  try {
    return await seguir(p, e)
  } catch (x) {
    // Lo que no se espera (la red, el almacén): el envío no se queda «enviando», queda en fallo y se dice.
    // R23s · Por Gmail, un corte de la red a mitad no dice si salió (Gmail no tiene clave de idempotencia que mirar sin
    // leer el correo, y Sumied no lo lee): se dice dónde mirarlo antes de reenviar.
    const porque = x instanceof Error ? x.message : String(x)
    const texto = e.via === 'gmail'
      ? `No se sabe si ha salido la ${e.numero}: ${porque}. Mira en «Enviados» del Gmail de la empresa antes de reenviarla.`
      : `No se ha enviado la ${e.numero}: ${porque}.`
    await p.apuntar(e.envio, false, null, texto, null, null, e.via === 'gmail' ? 'gmail' : 'resend').catch(() => undefined)
    return { enviado: false, texto, para: e.para, envio: e.envio }
  }
}

/** CB4 · Los datos del texto del correo: los de siempre y, si la pieza los da, emisor, marca, servicios y cobro. */
async function datosDelTexto(p: Piezas, e: Empezado): Promise<DatosTexto> {
  const base: DatosTexto = { cliente: e.cliente || 'cliente', numero: e.numero, mes: e.mes, empresa: e.empresa, marca: nombreVisible(e.gmail_nombre) ?? e.empresa }
  // Si el detalle no se puede leer, no se sabe si es una cuota: no se le dice ningún mes de servicios.
  if (p.detalle) { base.mesDeCuota = null; base.mesDelCobro = null }
  try {
    const d = p.detalle ? await p.detalle(e.envio, e.company_id) : null
    return d ? { ...base, emisor: d.emisor ?? null, servicios: d.servicios ?? null, cobro: d.cobro ?? null, mesDeCuota: d.mesDeCuota ?? null, mesDelCobro: d.mesDelCobro ?? null, trato: d.trato ?? null } : base
  } catch { return base }
}

async function seguir(p: Piezas, e: Empezado): Promise<Resultado> {
  const via = e.via === 'gmail' ? 'gmail' : 'resend'
  const fallo = async (dicho: string, rem: string | null = null, asunto: string | null = null, extra: Partial<Resultado> = {}): Promise<Resultado> => {
    const texto = extra.parar || extra.pasajero ? `${dicho} ${LUEGO}` : dicho
    await p.apuntar(e.envio, false, null, texto, rem, asunto, via)
    return { enviado: false, texto, para: e.para, envio: e.envio, ...extra }
  }

  // 1b · NOE1: quien ha pedido no recibir nada de Sumied, no recibe ni una factura.
  if (p.puedeEscribir && !(await p.puedeEscribir(e.account_id, e.para))) return fallo(`No se ha enviado la ${e.numero}: ${e.para} ha pedido no recibir nada de Sumied.`)

  // 2 · La puerta de las demos.
  let para = e.para
  let demo = false
  if (!(await p.esDeVerdad(e.account_id))) {
    const b = (p.buzonDePruebas ?? '').trim()
    if (!b) return fallo(`No se ha enviado la ${e.numero}: en la demo el correo solo va al buzón de pruebas, y no hay ninguno puesto.`)
    para = b
    demo = true
  }

  // 3 · El freno y el remitente.
  if (!demo && !p.frenoAbierto(para)) return fallo(`No se ha enviado la ${e.numero} a ${para}: los correos de facturas aún están cerrados (los abre Julio).`, null, null, { pasajero: true })
  if (via === 'gmail') return porGmail(p, e, para, demo, fallo)
  const rem = remitenteEnvio(e.empresa, e.remitente, e.responder_a || e.empresa_correo, dominiosVerificados(p.dominiosVerificados))
  if (!rem.ok) return fallo(rem.porque, null, null, { parar: true })
  const fi = p.firma ? await p.firma(e.company_id) : null
  const c = correoFacturaQbo({ asunto: e.asunto, cuerpo: e.cuerpo }, await datosDelTexto(p, e), fi?.firma ?? null, null)

  // 4 · El PDF guardado al emitir, tal cual, y el proveedor.
  const pdf = await p.bajarPdf(e.pdf_path)
  if (!pdf || pdf.length === 0) return fallo(`No se ha enviado la ${e.numero}: no se ha podido leer su PDF guardado.`, rem.from, c.asunto)
  const r = await p.mandar({
    from: rem.from, to: [para], subject: c.asunto, html: c.html, text: c.texto, ...(rem.replyTo ? { reply_to: rem.replyTo } : {}),
    attachments: [{ filename: nombreAdjunto(e.numero), content: base64(pdf) }],
  }, e.envio)
  if (!r.ok) return fallo(`No se ha enviado la ${e.numero} a ${para}: el servicio de correo lo ha rechazado (${r.porque}).`, rem.from, c.asunto, r.empresa ? { parar: true } : {})

  // 5 · El resultado.
  await p.apuntar(e.envio, true, r.id, null, rem.from, c.asunto, 'resend')
  return {
    enviado: true, para, envio: e.envio, ...(demo ? { demo: true } : {}),
    texto: demo ? `Enviada la ${e.numero} al buzón de pruebas (${para}): en la demo no se manda a ${e.para}.` : `Enviada la ${e.numero} a ${para}.`,
  }
}

/** R23s · Por el Gmail de la empresa: desde la dirección comprobada, con el PDF guardado tal cual. */
async function porGmail(p: Piezas, e: Empezado, para: string, demo: boolean,
  fallo: (texto: string, rem?: string | null, asunto?: string | null, extra?: Partial<Resultado>) => Promise<Resultado>): Promise<Resultado> {
  const desde = correoValido(e.gmail_desde)
  if (!desde) return fallo(`No se ha enviado la ${e.numero}: falta comprobar desde qué dirección del Gmail de la empresa salen las facturas (Ajustes › Ejercicio).`, null, null, { parar: true })
  const responderA = correoValido(e.responder_a) ?? desde
  // La firma de la empresa (si la tiene activa): con su logo incrustado; si el logo no se puede leer, sale sin él.
  const fi = p.firma ? await p.firma(e.company_id) : null
  const c = correoFacturaQbo({ asunto: e.asunto, cuerpo: e.cuerpo }, await datosDelTexto(p, e),
    fi?.firma ?? null, fi?.logo ? `cid:${CID_LOGO_FIRMA}` : null)
  const pdf = await p.bajarPdf(e.pdf_path)
  if (!pdf || pdf.length === 0) return fallo(`No se ha enviado la ${e.numero}: no se ha podido leer su PDF guardado.`, desde, c.asunto)
  const r = await p.gmail(e.company_id, {
    desde, desdeNombre: nombreVisible(e.gmail_nombre) ?? e.empresa, para, responderA, asunto: c.asunto, texto: c.texto, html: c.html,
    adjunto: { nombre: nombreAdjunto(e.numero), bytes: pdf },
    ...(c.logoCid && fi?.logo ? { imagenes: [{ cid: c.logoCid, tipo: fi.logo.tipo, bytes: fi.logo.bytes }] } : {}),
  }, e.envio)
  if (!r.ok) {
    if (r.tipo === 'limite') return fallo(`No se ha enviado la ${e.numero}: Gmail ha puesto un límite de envíos a esta cuenta por ahora.`, desde, c.asunto, { limite: true, parar: true })
    if (r.tipo === 'permiso') return fallo(`No se ha enviado la ${e.numero}: Google ya no deja a Sumied enviar desde el Gmail de la empresa. Vuelve a conectar en Ajustes › Ejercicio.`, desde, c.asunto, { reconectar: true, parar: true })
    if (r.empresa) return fallo(`No se ha enviado la ${e.numero}: Google no deja enviar ahora (${r.porque}).`, desde, c.asunto, { parar: true })
    if (r.pasajero) return fallo(`No se ha enviado la ${e.numero}: Gmail no contesta ahora mismo (${r.porque}).`, desde, c.asunto, { pasajero: true })
    if (r.dudoso) return fallo(`No se sabe si ha salido la ${e.numero}: Gmail ha contestado con un error suyo (${r.porque}). Mira en «Enviados» del Gmail de la empresa antes de reenviarla.`, desde, c.asunto)
    return fallo(`No se ha enviado la ${e.numero} a ${para}: Gmail lo ha rechazado (${r.porque}).`, desde, c.asunto)
  }
  await p.apuntar(e.envio, true, r.id, null, desde, c.asunto, 'gmail')
  return {
    enviado: true, para, envio: e.envio, ...(demo ? { demo: true } : {}),
    texto: demo ? `Enviada la ${e.numero} al buzón de pruebas (${para}) desde ${desde}: en la demo no se manda a ${e.para}.` : `Enviada la ${e.numero} a ${para} desde ${desde}.`,
  }
}

/** Lo que contesta Resend, en palabras. 429: se reintenta una vez quien llama. */
export function porqueDelProveedor(estado: number, cuerpo: { message?: string; name?: string } | null): string {
  if (estado === 429) return 'demasiados envíos seguidos; inténtalo en un momento'
  return cuerpo?.message ? `${cuerpo.message}` : `HTTP ${estado}`
}
