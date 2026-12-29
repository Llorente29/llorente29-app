// supabase/functions/conta-crm-correo-gmail/borrador.ts
//
// BOR1 · Dejar un correo como BORRADOR en un buzón compartido del despacho (p. ej. contacto@), para que una persona lo
// revise y lo mande ella. Sin Deno (tests/unit/modules/conta/crm/borrador.test.ts).
//
//   · Solo borradores: aquí no hay más llamada a Google que users.drafts.create. Google no tiene un permiso «solo
//     borradores» (gmail.compose también deja enviar), así que el candado es este fichero y su prueba.
//   · El permiso (PERMISO_REDACTAR) es aparte y opcional: se pide solo al pulsar «Permitir borradores» en un buzón
//     compartido. Sin él, el buzón sigue leyendo y enviando como antes.

import { base64url, correoEntero, nombreVisible } from '../_shared/gmail/gmail.ts'
import { GMAIL, listaDirecciones } from './correo.ts'

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export const SIN_PERMISO_BORRADOR =
  'Este buzón todavía no deja crear borradores: en el CRM, en el buzón compartido, pulsa «Permitir borradores» y acepta en Google.'

export interface PeticionBorrador {
  para: string; cc: string; asunto: string; texto: string; html: string
  /** La empresa cuyo logo va en «cid:logo», o null. */
  empresa: string | null
  /** El html lo ha mandado quien pide (no es el de htmlDeTexto). */
  htmlPropio: boolean
}

const lista = (x: unknown): string[] => (Array.isArray(x) ? x : typeof x === 'string' ? x.split(/[,;]/) : []).map(String)
const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** El texto con la letra y el logo de los avisos de cobro. */
export function htmlDeTexto(texto: string, conLogo: boolean): string {
  const logo = conLogo ? '<img src="cid:logo" alt="" style="display:block;max-height:80px;margin:0 0 12px">' : ''
  const parrafos = texto.split(/\n{2,}/).map((p) => `<p style="margin:0 0 10px">${escapar(p).replace(/\n/g, '<br>')}</p>`).join('')
  return `<div style="font-family:Lato,Carlito,Arial,sans-serif;font-size:13.5px;line-height:1.45;color:#1C2B38;max-width:700px">${logo}${parrafos}</div>`
}

/** Lo que llega, comprobado: o la petición limpia, o la frase de lo que falta. Una dirección mal escrita no se calla. */
export function leerPeticion(b: Record<string, unknown>): PeticionBorrador | string {
  for (const campo of ['para', 'cc'] as const) {
    const mala = lista(b[campo]).map((x) => x.trim()).find((x) => x && !listaDirecciones([x]))
    if (mala) return `Esta dirección no está bien escrita: ${mala.slice(0, 80)}`
  }
  const para = listaDirecciones(lista(b.para))
  if (!para) return 'Falta a quién va el borrador.'
  const asunto = String(b.asunto ?? '').trim()
  const texto = String(b.texto ?? '').trim()
  if (!asunto) return 'Falta el asunto.'
  if (!texto) return 'Falta el texto.'
  const empresa = typeof b.empresa === 'string' && b.empresa ? b.empresa : null
  const propio = String(b.html ?? '').trim()
  return { para, cc: listaDirecciones(lista(b.cc)), asunto, texto, html: propio || htmlDeTexto(texto, !!empresa), empresa, htmlPropio: !!propio }
}

export function correoDelBorrador(
  p: PeticionBorrador, desde: string, nombre: string | null,
  logo: { tipo: string; bytes: Uint8Array } | null, clave: string,
): string {
  const usaLogo = logo && p.html.includes('cid:logo')
  const raw = correoEntero({
    desde, desdeNombre: nombreVisible(nombre), para: p.para, responderA: null, asunto: p.asunto, texto: p.texto, html: p.html,
    adjunto: null, clave, imagenes: usaLogo ? [{ cid: 'logo', tipo: logo.tipo, bytes: logo.bytes }] : undefined,
  })
  // La copia, detrás del «To» (el correo de facturas, del que se reutiliza el formato, no lleva Cc).
  return p.cc ? raw.replace(/^To: .*$/m, (to) => `${to}\r\nCc: ${p.cc}`) : raw
}

export type Creado = { ok: true; id: string } | { ok: false; porque: string }

export async function crearBorrador(f: Fetch, acceso: string, raw: string): Promise<Creado> {
  const res = await f(`${GMAIL}/drafts`, {
    method: 'POST', headers: { Authorization: `Bearer ${acceso}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { raw: base64url(raw) } }),
  })
  const cuerpo = (await res.json().catch(() => null)) as { id?: string; error?: { message?: string } } | null
  if (res.ok && cuerpo?.id) return { ok: true, id: cuerpo.id }
  const porque = res.status === 403 && /scope|permission/i.test(cuerpo?.error?.message ?? '')
    ? SIN_PERMISO_BORRADOR
    : `Gmail no ha creado el borrador: ${cuerpo?.error?.message ?? `HTTP ${res.status}`}`
  return { ok: false, porque }
}
