// supabase/functions/_shared/cobros/recobroCorreo.ts
//
// R24 · paso 3 · El correo del aviso de recobro, puro: lo usan la vista previa de la pantalla («Así le llega») y la función
// del servidor que lo manda (conta-recobro-avisar), para que lo que se ve sea lo que sale.
//
// El texto es un BORRADOR sencillo y respetuoso, editable en Ajustes › Cobros: lo aprueban Julio y QBO antes de encender.
// Marcas que se rellenan: {cliente}, {mes}, {importe} (lo devuelto), {recargo} (2,00 €), {total} (lo que paga con el
// enlace), {enlace}, {empresa} y {aviso} («Es el aviso 2 de 3.» / «Es el último aviso.»; vacío en el primero).

import { RECARGO_DEVUELTO } from './recobro.ts'

export const ASUNTO_DE_SERIE = 'Recibo de {mes} devuelto · {empresa}'
export const CUERPO_DE_SERIE = [
  'Buenos días, {cliente}:',
  '',
  'El recibo de {mes} ({importe}) nos ha llegado devuelto por el banco.',
  '',
  'Puede pagarlo con tarjeta, en un minuto, desde este enlace:',
  '{enlace}',
  '',
  'El total es {total}: incluye {recargo} de gastos de devolución. {aviso}',
  '',
  'Si ya lo ha pagado o tiene cualquier duda, responda a este correo y lo miramos.',
  '',
  'Un saludo,',
  '{empresa}',
].join('\n')

export const MARCAS_RECOBRO = ['cliente', 'mes', 'importe', 'recargo', 'total', 'enlace', 'empresa', 'aviso'] as const

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** «2026-11» → «noviembre de 2026». */
export function mesEnPalabras(mes: string): string {
  const m = MESES[Number(mes.slice(5, 7)) - 1]
  return m ? `${m} de ${mes.slice(0, 4)}` : mes
}

/** 4840 → «48,40 €». */
export function eurosCent(cent: number): string {
  const [e, c] = (Math.abs(cent) / 100).toFixed(2).split('.')
  return `${cent < 0 ? '-' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${c} €`
}

/** Qué aviso es, en una frase: nada en el primero; «Es el aviso 2 de 3.»; «Es el último aviso.». */
export function fraseDelAviso(n: number, de: number): string {
  if (n <= 1) return de === 1 ? 'Es el único aviso.' : ''
  return n >= de ? 'Es el último aviso.' : `Es el aviso ${n} de ${de}.`
}

/** La primera marca que no se puede rellenar (null: todas valen). */
export function marcaMala(texto: string | null | undefined): string | null {
  for (const m of String(texto ?? '').matchAll(/\{([^}]*)\}/g)) if (!(MARCAS_RECOBRO as readonly string[]).includes(m[1])) return m[1]
  return null
}

/** Por qué no se puede guardar un texto (null: se puede). La misma regla que la base. */
export function textoNoVale(asunto: string, cuerpo: string): string | null {
  const mala = marcaMala(asunto) ?? marcaMala(cuerpo)
  if (mala !== null) return `El texto lleva «{${mala}}», que no se puede rellenar: usa ${MARCAS_RECOBRO.map((m) => `{${m}}`).join(', ')}.`
  if (cuerpo.trim() && !cuerpo.includes('{enlace}')) return 'El texto tiene que llevar {enlace}: es por donde paga el cliente.'
  if (asunto.length > 200) return 'El asunto es demasiado largo (200 letras como mucho).'
  if (cuerpo.length > 4000) return 'El texto es demasiado largo (4.000 letras como mucho).'
  return null
}

export interface DatosAviso {
  cliente: string
  /** AAAA-MM */
  mes: string
  devueltoCent: number
  recargoCent?: number
  empresa: string
  /** La dirección del enlace de pago; en la vista previa, «[enlace de pago]». */
  enlace: string
  n: number
  de: number
}

const html = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** El correo, con las marcas rellenas: asunto, texto y HTML (el enlace, como botón). */
export function correoRecobro(t: { asunto?: string | null; cuerpo?: string | null }, d: DatosAviso): { asunto: string; texto: string; html: string } {
  const recargo = d.recargoCent ?? RECARGO_DEVUELTO.totalCent
  const valores: Record<string, string> = {
    cliente: d.cliente.trim() || 'cliente', mes: mesEnPalabras(d.mes), importe: eurosCent(d.devueltoCent), recargo: eurosCent(recargo),
    total: eurosCent(d.devueltoCent + recargo), enlace: d.enlace, empresa: d.empresa, aviso: fraseDelAviso(d.n, d.de),
  }
  const rellenar = (x: string) => x.replace(/\{([a-z]+)\}/g, (todo, k: string) => (k in valores ? valores[k] : todo))
  const asunto = rellenar((t.asunto ?? '').trim() || ASUNTO_DE_SERIE).replace(/[\r\n]+/g, ' ').trim()
  const texto = rellenar((t.cuerpo ?? '').trim() || CUERPO_DE_SERIE).replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()
  const parrafos = texto.split(/\n{2,}/).map((p) => {
    const lineas = p.split('\n').map((l) => (l.trim() === d.enlace && /^https:\/\//.test(d.enlace)
      ? `<a href="${html(d.enlace)}" style="display:inline-block;padding:12px 20px;background:#1E63C9;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">Pagar ${html(valores.total)}</a>`
      : html(l)))
    return `<p style="margin:0 0 14px">${lineas.join('<br>')}</p>`
  })
  return { asunto, texto, html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#14232B">${parrafos.join('')}</div>` }
}
