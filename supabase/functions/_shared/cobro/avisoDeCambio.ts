// supabase/functions/_shared/cobro/avisoDeCambio.ts
//
// C4 (16/12/2026) · EL AVISO DEL CAMBIO, antes de pausar las suscripciones de GoCardless. Julio (16/12, tarjeta «¿Avisamos
// a los clientes de Anny antes de pausar…?»: «Avisar antes y pausar el 22/12»): al pausar, GoCardless manda a cada cliente
// «Tu suscripción … se ha pausado»; sin explicarlo, una semana de dudas. Este correo sale antes, desde el Gmail de la
// empresa: desde enero el cargo lo hace la empresa, mismo banco y mismo día, y no tiene que hacer nada.
// Puro: lo usa conta-cobro-aviso y lo prueba tests/unit/modules/conta/c4/avisoDeCambio.test.ts.

import { AVISO_LEGAL } from './avisoDeCargo.ts'

export interface DatosCambio {
  empresa: string
  firma: string
  actividad: string | null
  telefonos: string | null
  correoContacto: string | null
  direccion: string | null
  color: string
  /** «cid:…» del logo, o null. */
  logo: string | null
  trato: 'tu' | 'vosotros'
  /** El día del mes en que se le carga (conta_cobro_dia_cargo), o null si no se sabe. */
  dia: number | null
  /** AAAA-MM del primer mes que carga la empresa. */
  desde: string
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const mesDe = (m: string) => MESES[Number(m.slice(5, 7)) - 1] ?? m

export function asuntoCambio(d: DatosCambio): string {
  return `${d.empresa}: desde ${mesDe(d.desde)}, el cargo de ${d.trato === 'tu' ? 'tu' : 'vuestra'} cuota lo hacemos nosotros`
}

/** Los párrafos, iguales en el texto y en el HTML. */
export function parrafosCambio(d: DatosCambio): { entrada: string; puntos: string[]; pausa: string; duda: string } {
  const tu = d.trato === 'tu'
  const contacto = [d.correoContacto, d.telefonos].filter(Boolean).join(' o al ')
  return {
    entrada: `A partir de ${mesDe(d.desde)}, el cargo de ${tu ? 'tu' : 'vuestra'} cuota lo hacemos directamente desde ${d.empresa}, en lugar de la suscripción automática de GoCardless. ${tu ? 'No tienes' : 'No tenéis'} que hacer nada:`,
    puntos: [
      `Se carga en la misma cuenta bancaria y con la misma domiciliación de siempre.`,
      d.dia ? `El día de cargo es el de siempre: el ${d.dia} de cada mes (o el siguiente día hábil).` : `El día de cargo es el de siempre.`,
      `Unos días antes de cada cargo ${tu ? 'te llegará' : 'os llegará'} por correo un aviso con el detalle y su número de nota.`,
    ],
    pausa: `En los próximos días GoCardless ${tu ? 'te mandará' : 'os mandará'} un correo diciendo que ${tu ? 'tu' : 'vuestra'} suscripción se ha pausado: es por este cambio. La domiciliación sigue activa y no se ha cancelado nada.`,
    duda: contacto ? `Si ${tu ? 'tienes' : 'tenéis'} cualquier duda, ${tu ? 'escríbenos' : 'escribidnos'} a ${contacto}.` : `Si ${tu ? 'tienes' : 'tenéis'} cualquier duda, ${tu ? 'contesta' : 'contestad'} a este correo.`,
  }
}

export function textoCambio(d: DatosCambio): string {
  const p = parrafosCambio(d)
  return ['Hola:', '', p.entrada, ...p.puntos.map((x) => `· ${x}`), '', p.pausa, '', p.duda, '', 'Un saludo,', d.firma,
    ...[d.actividad, [d.telefonos, d.correoContacto].filter(Boolean).join(' · ') || null, d.direccion].filter(Boolean) as string[],
    '', AVISO_LEGAL].join('\n')
}

export function htmlCambio(d: DatosCambio): string {
  const c = /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#17324A'
  const p = parrafosCambio(d)
  const logo = d.logo ? `<img src="${esc(d.logo)}" alt="${esc(d.empresa)}" height="72" style="height:72px;width:auto;border:0;display:block">` : `<strong style="font-size:18px;color:${c}">${esc(d.empresa)}</strong>`
  const contacto = [d.actividad, [d.telefonos, d.correoContacto].filter(Boolean).join(' · ') || null, d.direccion].filter(Boolean).map((x) => esc(String(x))).join('<br>')
  return `<div style="font-family:Lato,Carlito,Arial,sans-serif;font-size:13.5px;line-height:1.5;color:#1C2B38;max-width:640px">`
    + `<div style="margin:0 0 16px">${logo}</div>`
    + `<p style="margin:0 0 10px">Hola:</p><p style="margin:0 0 8px">${esc(p.entrada)}</p>`
    + `<ul style="margin:0 0 12px;padding-left:20px">${p.puntos.map((x) => `<li style="margin:0 0 4px">${esc(x)}</li>`).join('')}</ul>`
    + `<p style="margin:0 0 10px;background:#EEF6F7;border-radius:4px;padding:8px 10px">${esc(p.pausa)}</p>`
    + `<p style="margin:0 0 12px">${esc(p.duda)}</p><p style="margin:0 0 6px">Un saludo,</p>`
    + `<div style="font-size:12px;color:#4E5E6B;line-height:1.5"><div style="font-weight:700;font-size:13.5px;color:${c}">${esc(d.firma)}</div>${contacto}</div>`
    + `<div style="font-size:10px;font-style:italic;color:#7A8790;margin-top:14px">${AVISO_LEGAL}</div></div>`
}

export function componerAvisoDeCambio(d: DatosCambio): { asunto: string; texto: string; html: string } {
  return { asunto: asuntoCambio(d), texto: textoCambio(d), html: htmlCambio(d) }
}
