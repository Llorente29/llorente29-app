// src/modules/conta/erp10/traidaSola.ts
//
// ESP6 · Lo que se dice de «Lo que se mete en ERP10 entra solo en Sumied». Puro. Lo prueba tests/conta/erp10/traidaSolaVista.test.ts.

import { cuantos } from '../../../../supabase/functions/_shared/traer/textos'

export interface Retenido {
  clave: string; fecha: string; numero: string; que: 'emitida' | 'recibida' | 'asiento' | null; factura: string | null; tercero: string | null
  /** En euros. */
  importe: number
  motivo: string
}
export interface TraidaSola { encendida: boolean; ultimaEn: string | null; ultimaBienEn: string | null; error: string | null; entrados: number; esperan: number; retenidos: Retenido[] }

const txt = (x: unknown): string | null => (typeof x === 'string' && x ? x : null)

export function aTraidaSola(r: Record<string, unknown>): TraidaSola {
  return {
    encendida: r.encendida === true, ultimaEn: txt(r.ultima_en), ultimaBienEn: txt(r.ultima_bien_en), error: txt(r.error), entrados: Number(r.entrados ?? 0), esperan: Number(r.esperan ?? 0),
    retenidos: (Array.isArray(r.retenidos) ? r.retenidos as Record<string, unknown>[] : []).map((d) => ({
      clave: String(d.clave), fecha: String(d.fecha), numero: String(d.numero), que: (txt(d.que) as Retenido['que']), factura: txt(d.factura), tercero: txt(d.tercero),
      importe: Number(d.importe ?? 0), motivo: txt(d.motivo) ?? 'No se ha podido meter.',
    })),
  }
}

/** «hoy a las 17:40», «ayer a las 9:05» o «el 20/12 a las 9:05», en hora de Madrid. */
export function cuando(iso: string, ahora: Date = new Date()): string {
  const dia = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
  const d = new Date(iso), hora = d.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: 'numeric', minute: '2-digit' })
  if (dia(d) === dia(ahora)) return `hoy a las ${hora}`
  if (dia(d) === dia(new Date(ahora.getTime() - 24 * 3600_000))) return `ayer a las ${hora}`
  return `el ${dia(d).slice(8, 10)}/${dia(d).slice(5, 7)} a las ${hora}`
}

/** Cómo va: una frase. */
export function comoVa(t: TraidaSola, ahora: Date = new Date()): string {
  if (!t.ultimaEn) return 'Todavía no ha mirado ERP10: lo hace cada diez minutos.'
  if (t.error) return `La última vez, ${cuando(t.ultimaEn, ahora)}, no se ha podido: ${t.error.replace(/\.$/, '')}. Lo vuelve a intentar en diez minutos.${t.ultimaBienEn ? ` La última vez que pudo fue ${cuando(t.ultimaBienEn, ahora)}.` : ''}`
  return `Sumied ha mirado ERP10 ${cuando(t.ultimaEn, ahora)}.${t.esperan ? ` ${cuantos(t.esperan, 'documento nuevo entra', 'documentos nuevos entran')} en la próxima vuelta.` : ''}`
}

/** El título de lo apartado: cuántos y cuánto, que es lo que suma la lista. */
export function tituloRetenidos(rs: readonly Retenido[]): { titulo: string; total: number } {
  const total = Math.round(rs.reduce((s, r) => s + r.importe * 100, 0)) / 100
  return { titulo: rs.length === 1 ? 'Hay 1 documento de ERP10 que no ha entrado solo' : `Hay ${rs.length} documentos de ERP10 que no han entrado solos`, total }
}
