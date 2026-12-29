// supabase/functions/conta-cobro-aviso/variasCuotas.ts
//
// PAU3 (29/12/2026) · Quien paga varias cuotas recibe de GoCardless un correo por cada una. Julio: «para los que tienen varios correos de
// gocardless, habría que prepararles un correo distinto, más especial o personalizado, que no les queden dudas». En su aviso del cambio, el
// párrafo corto de PAU1 se cambia por el suyo: sus cuotas, una a una y sumando el recibo, y cuántos correos le van a llegar. Con una sola
// cuota, el párrafo de siempre. Puro: lo prueba tests/unit/modules/conta/c2/variasCuotas.test.ts.

import { euros, type CorreoAviso } from '../_shared/cobro/avisoDeCargo.ts'

export interface CuotaDelRecibo { texto: string; trabajador: string | null; importeCent: number; /** Su importe lleva la retención ya descontada. */ conRetencion?: boolean }
export interface DatosVariasCuotas { trato: 'tu' | 'vosotros'; /** AAAA-MM del cobro. */ mes: string; cuotas: readonly CuotaDelRecibo[]; totalCent: number; /** Suscripciones que se pausan: un correo de GoCardless por cada una. */ pausas: number }

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** «(MARIA PRUEBA)» → «Maria Prueba»; «(2) ANA - LUIS» → «Ana - Luis»; «DEMO SL (4 EMPLEADOS)» → «4 empleados». */
export function nombreLegible(crudo: string): string {
  const s = crudo.replace(/\s+/g, ' ').trim()
  const varios = /\((\d+ (?:empleados|trabajadores))\)/i.exec(s)
  if (varios) return varios[1].toLowerCase()
  const n = s.replace(/^\(\d+\)\s*/, '').replace(/^\((.*)\)$/, '$1').trim()
  return n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s.-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()) : n
}

const nombreDe = (c: CuotaDelRecibo) => (c.trabajador ? `${c.texto.replace(/\s*·\s*\d+ trabajador(es)?$/i, '')} de ${nombreLegible(c.trabajador)}` : c.texto)

/** Las cuotas de la nota (conta_recibo.lineas), con lo que se carga por cada una. */
export function cuotasDelRecibo(lineas: readonly Record<string, unknown>[]): CuotaDelRecibo[] {
  return lineas.map((l) => {
    const t = Array.isArray(l.trabajadores) ? (l.trabajadores as { nombre?: unknown }[]) : []
    const nombre = t.length === 1 && typeof t[0]?.nombre === 'string' && t[0].nombre.trim() ? t[0].nombre : null
    return { texto: String(l.texto ?? 'Servicio'), trabajador: nombre, importeCent: Math.round(Number(l.importeCent ?? 0)),
      conRetencion: Number((l.fiscal as { retencionCent?: unknown } | null | undefined)?.retencionCent ?? 0) > 0 }
  })
}

/**
 * Los renglones de su párrafo, o null si GoCardless solo le va a mandar el correo de una suscripción (vale el párrafo de siempre).
 * Si las cuotas no son varias o no suman el recibo, sin la lista: los correos que le llegan se dicen siempre.
 */
export function renglonesDeVariasCuotas(d: DatosVariasCuotas): string[] | null {
  if (d.pausas < 2) return null
  const lista = d.cuotas.length > 1 && d.cuotas.reduce((s, c) => s + c.importeCent, 0) === d.totalCent
  const tu = d.trato === 'tu'
  return [
    `Desde ${MESES[Number(d.mes.slice(5, 7)) - 1]} juntamos todas ${tu ? 'tus' : 'vuestras'} cuotas en un solo recibo de ${euros(d.totalCent)}.${lista
      ? ` Es la suma de estas, con el IVA incluido${d.cuotas.some((c) => c.conRetencion) ? ' y la retención ya descontada' : ''}:` : ''}`,
    ...(lista ? [...d.cuotas.map((c) => `· ${nombreDe(c)}: ${euros(c.importeCent)}`), `Total: ${euros(d.totalCent)}`] : []),
    `Se cargan todas juntas ese día, también las que antes iban en otra fecha, y en la misma cuenta de siempre. No ${tu ? 'tienes' : 'tenéis'} que hacer nada.`,
    `GoCardless, la empresa que pasa los recibos al banco, ${tu ? 'te' : 'os'} va a mandar unos ${d.pausas + 1} correos automáticos: ${d.pausas} diciendo que una suscripción se ha puesto en pausa (uno por cada suscripción que ${tu ? 'tenías' : 'teníais'} allí) y otro con ${tu ? 'tu' : 'vuestro'} próximo pago. Son por este cambio: ${tu ? 'tus' : 'vuestros'} servicios siguen igual y cada cuota se cobra una sola vez, dentro de este recibo.`,
  ]
}

const PARRAFO = /Desde \p{L}+, el cargo de (?:tu|vuestra) cuota lo hacemos directamente nosotros\.[^<\n]*?la misma cuenta de siempre\./gu

/** El aviso con su párrafo en lugar del corto. Si el corto no está exactamente una vez, falla: no sale un correo a medias. */
export function conVariasCuotas(c: CorreoAviso, d: DatosVariasCuotas): CorreoAviso {
  const r = renglonesDeVariasCuotas(d)
  if (!r) return c
  for (const parte of [c.texto, c.html]) if ((parte.match(PARRAFO) ?? []).length !== 1) throw new Error('no se ha encontrado el párrafo del cambio en el aviso')
  return { asunto: c.asunto, texto: c.texto.replace(PARRAFO, () => r.join('\n')), html: c.html.replace(PARRAFO, () => r.map(esc).join('<br>')) }
}
