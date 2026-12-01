// supabase/functions/_shared/facturaQboCorreo.ts
//
// R23i · EL CORREO CON EL QUE SALE CADA FACTURA EMITIDA A SU CLIENTE («Enviar las facturas»). Puro, sin Deno: lo usan la
// pantalla (vista previa), Ajustes (el texto) y la función del servidor (conta-factura-enviar), y lo prueban las unitarias
// (tests/unit/modules/conta/r23i/correo.test.ts).
//
//   · El texto: asunto y cuerpo con {cliente}, {numero}, {mes} y {empresa}. Sin texto propio, el BORRADOR de abajo (lo
//     aprueban Julio y QBO; se cambia en Ajustes › Ejercicio › «Envío de facturas a clientes»).
//   · El remitente: si la empresa no pone uno, «<empresa> vía Sumied <facturas@sumied.com>» (sumied.com, verificado en
//     Resend). Si pone uno propio (p. ej. de su dominio), solo sale si su dominio está en la lista de dominios verificados
//     (CORREO_DOMINIOS_VERIFICADOS): si no, NO se manda y se dice por qué. Nunca se manda desde otra dirección.

import { BUZON_FACTURAS, correoValido, remitenteFactura } from './facturaVentaCorreo.ts'

export const MARCAS_TEXTO = ['cliente', 'numero', 'mes', 'empresa'] as const

export const ASUNTO_BORRADOR = 'Factura {numero} · {mes}'
export const CUERPO_BORRADOR = [
  'Buenos días, {cliente}:',
  '',
  'Le enviamos adjunta la factura {numero}, de los servicios de {mes}.',
  '',
  'Si tiene cualquier duda sobre ella, puede responder a este mismo correo.',
  '',
  'Un saludo,',
  '{empresa}',
].join('\n')

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** «2026-11» → «noviembre de 2026». */
export function mesEnPalabras(mes: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(mes)
  if (!m) return mes
  const i = Number(m[2]) - 1
  return i >= 0 && i < 12 ? `${MESES[i]} de ${m[1]}` : mes
}

/** La primera marca del texto que no se puede rellenar (null: todas valen). */
export function marcaQueNoVale(texto: string | null | undefined): string | null {
  for (const m of String(texto ?? '').matchAll(/\{([^}]*)\}/g)) if (!(MARCAS_TEXTO as readonly string[]).includes(m[1])) return m[1]
  return null
}

export interface DatosTexto { cliente: string; numero: string; mes: string; empresa: string }

/** Rellena {cliente}, {numero}, {mes} (en palabras) y {empresa}. */
export function rellenar(plantilla: string, d: DatosTexto): string {
  const v: Record<string, string> = { cliente: d.cliente, numero: d.numero, mes: mesEnPalabras(d.mes), empresa: d.empresa }
  return plantilla.replace(/\{(cliente|numero|mes|empresa)\}/g, (_, k: string) => v[k] ?? '')
}

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const enCabecera = (x: string) => x.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)

export interface CorreoFacturaQbo { asunto: string; texto: string; html: string }

/** El correo de una factura: el texto de la empresa (o el borrador), relleno. */
export function correoFacturaQbo(texto: { asunto: string | null; cuerpo: string | null }, d: DatosTexto): CorreoFacturaQbo {
  const asunto = enCabecera(rellenar(texto.asunto?.trim() || ASUNTO_BORRADOR, d))
  const cuerpo = rellenar(texto.cuerpo?.trim() || CUERPO_BORRADOR, d).replace(/\r\n/g, '\n')
  const parrafos = cuerpo.split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px">${p.split('\n').map(esc).join('<br />')}</p>`).join('')
  return {
    asunto,
    texto: cuerpo,
    html: `<div style="font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:#0B1F3B;line-height:1.5">${parrafos}</div>`,
  }
}

export type RemitenteEnvio = { ok: true; from: string; correo: string; replyTo: string | null } | { ok: false; porque: string }

/** Los dominios verificados en el proveedor (CORREO_DOMINIOS_VERIFICADOS, separados por comas). sumied.com siempre está. */
export function dominiosVerificados(lista: string | null | undefined): string[] {
  const d = String(lista ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
  return [...new Set(['sumied.com', ...d])]
}

/**
 * Desde dónde sale. `propio`: el remitente que pone la empresa (null: el de Sumied). `responder`: a dónde van las respuestas
 * (el de Ajustes o, si no, el correo de la empresa).
 */
export function remitenteEnvio(empresa: string, propio: string | null | undefined, responder: string | null | undefined, verificados: readonly string[]): RemitenteEnvio {
  const replyTo = correoValido(responder)
  const nombre = enCabecera(empresa).replace(/["<>]/g, ' ').trim().slice(0, 70)
  if (!propio || !String(propio).trim()) return { ok: true, from: remitenteFactura(empresa), correo: BUZON_FACTURAS, replyTo }
  const c = correoValido(propio)
  if (!c) return { ok: false, porque: `El remitente de Ajustes («${String(propio).slice(0, 80)}») no es un correo que valga: no se ha enviado nada.` }
  const dominio = c.slice(c.indexOf('@') + 1)
  if (!verificados.includes(dominio)) {
    return { ok: false, porque: `El dominio ${dominio} aún no está verificado en el servicio de correo: no se envía desde ${c} ni desde otra dirección. Hasta que se verifique, quita el remitente de Ajustes y sale desde ${BUZON_FACTURAS}.` }
  }
  return { ok: true, from: nombre ? `"${nombre}" <${c}>` : c, correo: c, replyTo }
}

/** El nombre del PDF adjunto: «Factura 2026-1-2750.pdf». */
export function nombreAdjunto(numero: string): string {
  return `Factura ${numero.replace(/[\/\\]/g, '-').replace(/[^\w .-]/g, '')}.pdf`
}
