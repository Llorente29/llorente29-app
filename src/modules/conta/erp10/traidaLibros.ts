// src/modules/conta/erp10/traidaLibros.ts
//
// TLA1 · Lo que se dice de «Lo que se mete en ERP10 entra solo en Sumied» en un autónomo (el de una sociedad, traidaSola.ts). Un interruptor para todos los
// autónomos del despacho, con tres posiciones: apagado, mirar (prueba qué entraría sin meter nada) y encendido. Puro.
// Lo prueba tests/conta/erp10/traidaLibrosVista.test.ts.

import { cuantos } from '../../../../supabase/functions/_shared/traer/textos'
import { aTraidaSola, cuando, type TraidaSola } from '@/modules/conta/erp10/traidaSola'

export type ModoTraida = 'apagado' | 'mirar' | 'encendido'
export interface RetenidoLibro { clave: string; fecha: string | null; numero: string; que: string; tercero: string | null; importe: number; motivo: string }
export interface TraidaLibros extends Omit<TraidaSola, 'retenidos'> {
  modo: ModoTraida
  /** ¿Es un autónomo en estimación directa? Si no, esto no va con él. */
  autonomo: boolean
  /** Los autónomos del despacho a los que alcanza el interruptor. */
  cuantos: number
  /** ¿A este se le mira? No, si ni sale a ERP10 ni está en prueba. */
  seMira: boolean
  /** Documentos que ERP10 tiene y no se pueden leer (sin número, sin fecha o sin precio). */
  sinLeer: number
  retenidos: RetenidoLibro[]
}

const QUE: Record<string, string> = { emitida: 'Emitida', recibida: 'Recibida', otro_ingreso: 'Otro ingreso', otro_gasto: 'Otro gasto', bien: 'Bien de inversión' }
const MODOS: readonly string[] = ['apagado', 'mirar', 'encendido']

export function aTraidaLibros(r: Record<string, unknown>): TraidaLibros {
  const base = aTraidaSola(r), filas = Array.isArray(r.retenidos) ? r.retenidos as Record<string, unknown>[] : []
  return {
    ...base, modo: MODOS.includes(String(r.modo)) ? r.modo as ModoTraida : 'apagado', autonomo: r.autonomo === true, cuantos: Number(r.cuantos ?? 0), seMira: r.se_mira === true, sinLeer: Number(r.sin_leer ?? 0),
    retenidos: base.retenidos.map((d, i) => ({
      clave: d.clave, fecha: typeof filas[i].fecha === 'string' ? d.fecha : null, numero: d.numero, tercero: d.tercero, importe: d.importe, motivo: d.motivo,
      que: [QUE[String(filas[i].que)] ?? 'Documento', d.factura].filter(Boolean).join(' '),
    })),
  }
}

/** Cómo va este autónomo: una frase, o nada si está apagado. */
export function comoVaLibros(t: TraidaLibros, ahora: Date = new Date()): string {
  if (t.modo === 'apagado') return ''
  if (!t.seMira) return 'A este no se le mira: ni sale a ERP10 ni está en prueba, o su alta está a medias.'
  const prueba = t.modo === 'mirar' ? 'De momento solo mira y prueba qué entraría, sin meter nada. ' : ''
  if (!t.ultimaEn) return `${prueba}Todavía no ha mirado los libros de este.`
  if (t.error) return `${prueba}La última vez, ${cuando(t.ultimaEn, ahora)}, no se ha podido: ${t.error.replace(/\.$/, '')}. Lo vuelve a intentar solo.${t.ultimaBienEn ? ` La última vez que pudo fue ${cuando(t.ultimaBienEn, ahora)}.` : ''}`
  const espera = !t.esperan ? '' : t.modo === 'mirar' ? ` ${cuantos(t.esperan, 'documento entraría', 'documentos entrarían')} al encenderlo.` : ` ${cuantos(t.esperan, 'documento nuevo entra', 'documentos nuevos entran')} en la próxima vuelta.`
  return `${prueba}Sumied ha mirado sus libros de ERP10 ${cuando(t.ultimaEn, ahora)}.${espera}${t.sinLeer ? ` Además, ${cuantos(t.sinLeer, 'documento de ERP10 no se puede', 'documentos de ERP10 no se pueden')} leer (sin número, sin fecha o sin precio).` : ''}`
}

/** El sentido ERP10 → Sumied, en «Sincronización con ERP10». */
export function fraseDeEntrada(t: Pick<TraidaLibros, 'modo' | 'seMira'>): string {
  return t.modo === 'encendido' && t.seMira ? 'lo que se mete allí entra solo.' : 'se trae a mano con «Traer de ERP10».'
}
