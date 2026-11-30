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
//      abra), y el remitente (el de Sumied o uno de un dominio verificado).
//   4. El PDF guardado (pdf_path de la factura, el mismo que dejó la emisión) y el correo al proveedor.
//   5. El resultado, en el registro del envío (conta_envio_factura_resultado, con la clave de servicio).

import { correoFacturaQbo, dominiosVerificados, nombreAdjunto, remitenteEnvio } from './facturaQboCorreo.ts'

export interface Empezado {
  envio: string; para: string; pdf_path: string; numero: string; fecha: string; total: number | string; cliente: string; mes: string
  empresa: string; empresa_correo: string | null; asunto: string | null; cuerpo: string | null; remitente: string | null; responder_a: string | null
  account_id: string; company_id: string
}

export interface CorreoAlProveedor {
  from: string; to: string[]; subject: string; html: string; text: string; reply_to?: string
  attachments: { filename: string; content: string }[]
}

export interface Piezas {
  /** conta_envio_factura_empezar con la sesión de quien pulsa: o lo empezado, o el porqué (de la base, en palabras). */
  empezar: (factura: string, reenvio: boolean, quien: string | null) => Promise<{ ok: true; e: Empezado } | { ok: false; porque: string }>
  /** conta_envio_factura_resultado con la clave de servicio. */
  apuntar: (envio: string, ok: boolean, proveedorId: string | null, motivo: string | null, remitente: string | null, asunto: string | null) => Promise<void>
  /** ¿La cuenta es de verdad? (false: demostración). */
  esDeVerdad: (accountId: string) => Promise<boolean>
  /** ¿Está abierto el freno de «factura_venta» para este destino? */
  frenoAbierto: (para: string) => boolean
  /** El PDF guardado, en bytes; null si no se puede leer. */
  bajarPdf: (ruta: string) => Promise<Uint8Array | null>
  /** El proveedor: o el id del correo, o el porqué. */
  mandar: (c: CorreoAlProveedor, envio: string) => Promise<{ ok: true; id: string } | { ok: false; porque: string }>
  buzonDePruebas: string | null
  dominiosVerificados: string | null
}

export interface Resultado { enviado: boolean; texto: string; para?: string; envio?: string; demo?: boolean }

export function base64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export async function enviarFacturaQbo(p: Piezas, factura: string, reenvio: boolean, quien: string | null): Promise<Resultado> {
  // 1 · La puerta de la base.
  const ini = await p.empezar(factura, reenvio, quien)
  if (!ini.ok) return { enviado: false, texto: ini.porque }
  const e = ini.e
  try {
    return await seguir(p, e)
  } catch (x) {
    // Lo que no se espera (la red, el almacén): el envío no se queda «enviando», queda en fallo y se dice.
    const texto = `No se ha enviado la ${e.numero}: ${x instanceof Error ? x.message : String(x)}.`
    await p.apuntar(e.envio, false, null, texto, null, null).catch(() => undefined)
    return { enviado: false, texto, para: e.para, envio: e.envio }
  }
}

async function seguir(p: Piezas, e: Empezado): Promise<Resultado> {
  const fallo = async (texto: string, rem: string | null = null, asunto: string | null = null): Promise<Resultado> => {
    await p.apuntar(e.envio, false, null, texto, rem, asunto)
    return { enviado: false, texto, para: e.para, envio: e.envio }
  }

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
  if (!demo && !p.frenoAbierto(para)) return fallo(`No se ha enviado la ${e.numero} a ${para}: los correos de facturas aún están cerrados (los abre Julio).`)
  const rem = remitenteEnvio(e.empresa, e.remitente, e.responder_a || e.empresa_correo, dominiosVerificados(p.dominiosVerificados))
  if (!rem.ok) return fallo(rem.porque)
  const c = correoFacturaQbo({ asunto: e.asunto, cuerpo: e.cuerpo }, { cliente: e.cliente || 'cliente', numero: e.numero, mes: e.mes, empresa: e.empresa })

  // 4 · El PDF guardado al emitir, tal cual, y el proveedor.
  const pdf = await p.bajarPdf(e.pdf_path)
  if (!pdf || pdf.length === 0) return fallo(`No se ha enviado la ${e.numero}: no se ha podido leer su PDF guardado.`, rem.from, c.asunto)
  const r = await p.mandar({
    from: rem.from, to: [para], subject: c.asunto, html: c.html, text: c.texto, ...(rem.replyTo ? { reply_to: rem.replyTo } : {}),
    attachments: [{ filename: nombreAdjunto(e.numero), content: base64(pdf) }],
  }, e.envio)
  if (!r.ok) return fallo(`No se ha enviado la ${e.numero} a ${para}: el servicio de correo lo ha rechazado (${r.porque}).`, rem.from, c.asunto)

  // 5 · El resultado.
  await p.apuntar(e.envio, true, r.id, null, rem.from, c.asunto)
  return {
    enviado: true, para, envio: e.envio, ...(demo ? { demo: true } : {}),
    texto: demo ? `Enviada la ${e.numero} al buzón de pruebas (${para}): en la demo no se manda a ${e.para}.` : `Enviada la ${e.numero} a ${para}.`,
  }
}

/** Lo que contesta Resend, en palabras. 429: se reintenta una vez quien llama. */
export function porqueDelProveedor(estado: number, cuerpo: { message?: string; name?: string } | null): string {
  if (estado === 429) return 'demasiados envíos seguidos; inténtalo en un momento'
  return cuerpo?.message ? `${cuerpo.message}` : `HTTP ${estado}`
}
