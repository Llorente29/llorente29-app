// supabase/functions/_shared/facturaQboCorreo.ts
//
// R23i · EL CORREO CON EL QUE SALE CADA FACTURA EMITIDA A SU CLIENTE («Enviar las facturas»). Puro, sin Deno: lo usan la
// pantalla (vista previa), Ajustes (el texto) y la función del servidor (conta-factura-enviar), y lo prueban las unitarias
// (tests/unit/modules/conta/r23i/correo.test.ts).
//
//   · El texto: asunto y cuerpo con {cliente}, {numero}, {mes} y {empresa}, y (CB4) {emisor} (quién factura, con su NIF),
//     {marca} (el nombre con que lo conoce el cliente: el del remitente), {servicios} y {cobro} (cómo se le cobró). Si falta
//     el dato de una marca opcional, su párrafo se quita entero (nunca queda «Cobro: »). Sin texto propio, el BORRADOR de abajo (lo
//     aprueban Julio y QBO; se cambia en Ajustes › Ejercicio › «Envío de facturas a clientes»).
//   · El remitente: si la empresa no pone uno, «<empresa> vía Sumied <facturas@sumied.com>» (sumied.com, verificado en
//     Resend). Si pone uno propio (p. ej. de su dominio), solo sale si su dominio está en la lista de dominios verificados
//     (CORREO_DOMINIOS_VERIFICADOS): si no, NO se manda y se dice por qué. Nunca se manda desde otra dirección.

import { cuotaPorServicios } from './cobro/periodoServicios.ts'
import { BUZON_FACTURAS, correoValido, remitenteFactura } from './facturaVentaCorreo.ts'

/** El mes anterior de «AAAA-MM». */
function mesAnteriorDe(m: string): string { const a = Number(m.slice(0, 4)), n = Number(m.slice(5, 7)); return n === 1 ? `${a - 1}-12` : `${a}-${String(n - 1).padStart(2, '0')}` }

export const MARCAS_TEXTO = ['cliente', 'numero', 'mes', 'empresa', 'emisor', 'marca', 'servicios', 'cobro'] as const

export const ASUNTO_BORRADOR = 'Factura {numero} · {mes}'
export const CUERPO_BORRADOR = [
  'Buenos días, {cliente}:',
  '',
  'Le enviamos adjunta la factura {numero} que {emisor} emite a su nombre, por los servicios de {mes}: {servicios}.',
  '',
  '{cobro}',
  '',
  'Si tiene cualquier duda sobre ella, puede responder a este mismo correo.',
  '',
  'Un saludo,',
  '{marca}',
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

export interface DatosTexto {
  cliente: string; numero: string; mes: string; empresa: string
  /** CB4 · Quién factura (nombre legal y NIF). Sin él, el nombre de la empresa. */
  emisor?: string | null
  /** CB4 · El nombre con que el cliente conoce a quien le cobra (el del remitente). Sin él, el de la empresa. */
  marca?: string | null
  /** CB4 · Los conceptos de la factura. Sin ellos, el párrafo que los lleva se quita. */
  servicios?: string | null
  /** CB4 · Cómo se le cobró («Cargo del 3 de diciembre de 2026 por domiciliación: 59,00 €»). Sin él, el párrafo se quita. */
  cobro?: string | null
  /**
   * Julio, 22/12 · El mes del CARGO de la cuota mensual («AAAA-MM»; un atrasado facturado después conserva el suyo).
   * Null: no es una cuota (suelto, extra, anual) o no se sabe: no se habla de «servicios de tal mes». Sin decir (vista previa): el de la factura.
   */
  mesDeCuota?: string | null
  /** Julio, 31/12 · «AAAA-MM» del cobro (recibo) de enero 2027 en adelante: el {mes} del asunto es el de los servicios (el anterior), con o sin extra. */
  mesDelCobro?: string | null
  /** Julio, 22/12 · A un autónomo o una persona, de tú; a una sociedad, de vosotros (como el aviso de cargo). Sin decir, de tú. */
  trato?: 'tu' | 'vosotros' | null
}

/** A una sociedad, las frases de tú del texto pasan a vosotros. Un texto de usted (el de serie) no se toca. */
function conTrato(plantilla: string, d: DatosTexto): string {
  if (d.trato !== 'vosotros') return plantilla
  return plantilla.replace(/\bTe enviamos\b/g, 'Os enviamos').replace(/\bSi tienes\b/g, 'Si tenéis').replace(/\bpuedes responder\b/g, 'podéis responder')
}

/**
 * «los servicios de {mes}» en el texto de la empresa o el de serie: en una cuota son los del mes ANTERIOR al de la factura; en lo
 * que no es cuota, la frase se quita. Se mira antes de rellenar las marcas, así vale con los textos ya guardados.
 */
function conServicios(plantilla: string, d: DatosTexto): string {
  const mes = d.mesDeCuota === undefined ? d.mes : d.mesDeCuota
  if (mes !== null) {
    const de = /\bTe enviamos\b/.test(plantilla) ? 'tu' : /\bOs enviamos\b/.test(plantilla) ? 'vuestra' : 'su'
    return /^\d{4}-\d{2}/.test(mes) ? plantilla.replace(/los servicios de \{mes\}/g, cuotaPorServicios(mes.slice(0, 7), de)) : plantilla
  }
  return plantilla
    .replace(/(,?) por los servicios de \{mes\}: \{servicios\}/g, d.servicios?.trim() ? '$1 por estos conceptos: {servicios}' : '')
    .replace(/,? (?:de|por) los servicios de \{mes\}/g, '')
    .replace(/ +\./g, '.')
}

const OPCIONALES = ['servicios', 'cobro'] as const

/** Rellena las marcas. Si una marca opcional (servicios, cobro) no tiene dato, se quita su párrafo (o su frase, si va dentro de una). */
export function rellenar(plantilla: string, d: DatosTexto): string {
  const v: Record<string, string> = {
    cliente: d.cliente, numero: d.numero, mes: mesEnPalabras(d.mesDelCobro && /^\d{4}-\d{2}/.test(d.mesDelCobro) && d.mesDelCobro.slice(0, 7) >= '2027-01' ? mesAnteriorDe(d.mesDelCobro.slice(0, 7)) : d.mes), empresa: d.empresa,
    emisor: d.emisor?.trim() || d.empresa, marca: d.marca?.trim() || d.empresa,
    servicios: d.servicios?.trim() ?? '', cobro: d.cobro?.trim() ?? '',
  }
  let t = conServicios(conTrato(plantilla, d), d)
  for (const k of OPCIONALES) {
    if (v[k]) continue
    // Un párrafo que solo es la marca desaparece; si va dentro de una frase, se quita «: {marca}» o la marca sola.
    t = t.replace(new RegExp(`(^|\\n)[ \\t]*\\{${k}\\}[ \\t]*(?=\\n|$)(\\n[ \\t]*)?`, 'g'), '$1')
    t = t.replace(new RegExp(`[:,]?[ \\t]*\\{${k}\\}`, 'g'), '')
  }
  t = t.replace(/\n{3,}/g, '\n\n')
  return t.replace(/\{(cliente|numero|mes|empresa|emisor|marca|servicios|cobro)\}/g, (_, k: string) => v[k] ?? '')
}

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const enCabecera = (x: string) => x.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)

/** La firma del correo, por empresa (Ajustes › Ejercicio). Todo texto libre; el logo va aparte (bytes, no aquí). */
export interface FirmaCorreo {
  activa: boolean
  nombre: string | null
  empresa: string | null
  lema: string | null
  direccion: string | null
  telefonos: string | null
  correo: string | null
  /** Null: el aviso de Sumied, con {empresa} cambiado por la línea de empresa. */
  aviso: string | null
  conLogo: boolean
}

export const CID_LOGO_FIRMA = 'firma-logo'
export const AVISO_BORRADOR = 'Este correo electrónico y, en su caso, cualquier fichero anexo al mismo, contiene información de carácter confidencial exclusivamente dirigida a su destinatario o destinatarios. Queda prohibida su divulgación, copia o distribución a terceros sin la previa autorización escrita de {empresa}, en virtud de la legislación vigente. En el caso de haber recibido este correo electrónico por error, se ruega notificar inmediatamente esta circunstancia mediante reenvío a la dirección electrónica del remitente y la destrucción del mismo.'

const lineas = (x: string | null | undefined) => String(x ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

/** El aviso legal de la firma, con el nombre de la empresa puesto. */
export function avisoDeFirma(f: Pick<FirmaCorreo, 'aviso' | 'empresa'>): string {
  const emp = (f.empresa ?? '').trim() || 'la empresa'
  return (f.aviso?.trim() || AVISO_BORRADOR).replace(/\{empresa\}/g, emp)
}

/** La firma en texto plano (para la parte text/plain). */
export function firmaTexto(f: FirmaCorreo): string {
  const aviso = avisoDeFirma(f)
  return [
    ...[f.nombre, f.empresa, f.lema].flatMap(lineas), '',
    ...lineas(f.direccion), ...(f.telefonos?.trim() ? [`Teléfono: ${f.telefonos.trim()}`] : []), ...(f.correo?.trim() ? [`e-mail: ${f.correo.trim()}`] : []),
    '', '--', 'Confidencialidad', aviso,
  ].join('\n')
}

/** La firma en HTML. `srcLogo`: la dirección del logo («cid:firma-logo» al enviar, la imagen en la vista previa); null: sin logo. */
export function firmaHtml(f: FirmaCorreo, srcLogo: string | null): string {
  const t = 'font-family:Verdana,Arial,Helvetica,sans-serif'
  const dato = (x: string) => `<div style="margin:0 0 6px">${esc(x)}</div>`
  const cabecera = [
    f.nombre?.trim() ? `<div style="${t};font-size:20px;font-weight:bold;color:#2A8CA8">${esc(f.nombre.trim())}</div>` : '',
    f.empresa?.trim() ? `<div style="${t};font-size:15px;font-style:italic;color:#111">${esc(f.empresa.trim())}</div>` : '',
    f.lema?.trim() ? `<div style="${t};font-size:13px;color:#111">${esc(f.lema.trim())}</div>` : '',
  ].join('')
  const datos = [
    ...lineas(f.direccion).map(dato),
    f.telefonos?.trim() ? dato(`Teléfono: ${f.telefonos.trim()}`) : '',
    f.correo?.trim() ? `<div style="margin:0 0 6px">e-mail: <a href="mailto:${esc(f.correo.trim())}" style="color:#1155CC">${esc(f.correo.trim())}</a></div>` : '',
  ].join('')
  const logo = srcLogo ? `<td style="vertical-align:middle;padding:0 28px 0 0"><img src="${esc(srcLogo)}" alt="${esc(f.empresa?.trim() || 'Logo')}" style="display:block;max-width:230px;height:auto;border:0" /></td>` : ''
  return `<div style="${t};color:#111;margin-top:18px">${cabecera}`
    + `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:18px 0 14px"><tr>${logo}<td style="vertical-align:middle;font-size:14px;line-height:1.6">${datos}</td></tr></table>`
    + `<hr style="border:0;border-top:1px solid #999;margin:0 0 12px" />`
    + `<div style="font-size:11px;margin:0 0 8px">Confidencialidad</div><div style="font-size:11px;line-height:1.7;color:#111">${esc(avisoDeFirma(f))}</div></div>`
}

export interface CorreoFacturaQbo { asunto: string; texto: string; html: string; /** El id con el que el HTML nombra el logo (null: el correo no lleva logo). */ logoCid: string | null }

/**
 * El correo de una factura: el texto de la empresa (o el borrador), relleno, y debajo la firma si la empresa la tiene activa.
 * `logo`: dónde está el logo en el HTML (por defecto «cid:firma-logo»: va incrustado); null: sin logo (p. ej. si sale por Resend).
 */
export function correoFacturaQbo(texto: { asunto: string | null; cuerpo: string | null }, d: DatosTexto, firma?: FirmaCorreo | null,
  logo: string | null = `cid:${CID_LOGO_FIRMA}`): CorreoFacturaQbo {
  const asunto = enCabecera(rellenar(texto.asunto?.trim() || ASUNTO_BORRADOR, d))
  const cuerpo = rellenar(texto.cuerpo?.trim() || CUERPO_BORRADOR, d).replace(/\r\n/g, '\n')
  const parrafos = cuerpo.split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px">${p.split('\n').map(esc).join('<br />')}</p>`).join('')
  const f = firma?.activa ? firma : null
  const srcLogo = f?.conLogo ? logo : null
  return {
    asunto,
    texto: f ? `${cuerpo}\n\n${firmaTexto(f)}` : cuerpo,
    html: `<div style="font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;color:#0B1F3B;line-height:1.5">${parrafos}</div>${f ? firmaHtml(f, srcLogo) : ''}`,
    logoCid: srcLogo && srcLogo.startsWith('cid:') ? srcLogo.slice(4) : null,
  }
}

/** CB4 · «El cargo de 59,00 € se hizo el 3 de diciembre de 2026 por domiciliación bancaria.» Null si la factura no viene de un cobro. */
export function textoDelCobro(r: { cargo_el?: string | null; confirmado_el?: string | null; total_cent?: number | null; cobrar_cent?: number | null
  estado?: string | null; asiento_devolucion?: string | null; gc_cobro_id?: string | null } | null | undefined): string | null {
  // Solo un cargo de GoCardless que sigue en pie: devuelto, retrocedido o pagado de otra forma, no se afirma nada.
  if (!r || r.estado !== 'facturado' || r.asiento_devolucion || !r.gc_cobro_id) return null;
  const cent = r.cobrar_cent ?? r.total_cent;
  const dia = r.confirmado_el ?? r.cargo_el;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dia ?? ""));
  if (!m || typeof cent !== "number" || cent <= 0) return null;
  const meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const importe = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(cent / 100).replace(/\u00a0/g, " ");
  return `Esta factura corresponde al cargo de ${importe} que se hizo el ${Number(m[3])} de ${meses[Number(m[2]) - 1]} de ${m[1]} por domiciliación bancaria: no tiene que pagar nada más.`;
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
