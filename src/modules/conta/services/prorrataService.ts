// src/modules/conta/services/prorrataService.ts
//
// La prorrata del IVA (K13r, 05/12; E5c, 08/12: un solo dato, como ERP10):
//   · la de la empresa (E5b2: la efectiva, la suya o la del despacho, de conta_parametros_efectivos): company_tax_profile.vat_prorata («Aplicar prorrata I.V.A.») y su vat_prorata_pct; se cambia en
//     Definiciones › Parámetros › Parametrización (parametrosEmpresaService) y la leen las recibidas y el 303;
//   · la casilla «Prorrata I.V.A.» de cada recibida (supplier_invoice.vat_prorrata).

import { rpc } from '@/modules/conta/services/bd'
import { leerParametrosEfectivos } from '@/modules/conta/services/parametrosEfectivosService'

/** El % de prorrata EFECTIVO de la empresa (E5b2: el suyo o el del despacho); null sin prorrata. */
export async function leerProrrataEmpresa(_accountId: string, companyId: string): Promise<number | null> {
  try {
    return (await leerParametrosEfectivos(companyId)).prorrata
  } catch (e) {
    throw new Error(`No se ha podido leer la prorrata de la empresa: ${e instanceof Error ? e.message : String(e)}`, { cause: e })
  }
}

/** Marca o desmarca «Prorrata I.V.A.» en una recibida sin contabilizar. */
export async function guardarProrrataRecibida(invoiceId: string, si: boolean, quien: string | null): Promise<{ texto: string; asientoQuitado: boolean }> {
  const r = await rpc<Record<string, unknown>>('conta_recibida_prorrata', { p_invoice: invoiceId, p_si: si, p_quien_nombre: quien })
  return { texto: String(r.texto ?? 'Guardado.'), asientoQuitado: r.asiento_quitado === true }
}

export const textoPorcentaje = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 })

// ── PRO1 · La prorrata de cada año de un autónomo en estimación (conta_prorrata_ejercicio) ─────────────────────────────
/** G general (todas las recibidas) o E especial (solo las marcadas). */
export type TipoProrrata = 'G' | 'E'

export interface ProrrataDelAnio {
  tipo: TipoProrrata
  /** El % con el que se deduce durante el año, y de dónde sale («la de Parámetros», «la definitiva de 2025»…). */
  provisional: number | null
  de: string
  /** El % definitivo del año (entero); null si nadie lo ha puesto. */
  definitiva: number | null
  /** Las ventas del año con derecho a deducir y sin él; `alCero`, las de `sinDerecho` que van al 0 % sin decir por qué. */
  conDerecho: number
  sinDerecho: number
  alCero: number
  /** El % que sale de esas ventas, redondeado por exceso; null sin ventas. */
  propuesta: number | null
  /** Las recibidas del año con prorrata: cuántas, su I.V.A. y lo que se deduce. */
  recibidas: number
  iva: number
  deducido: number
  /** El último 303 del año está presentado: ya no se cambia. */
  cerrado: boolean
}

const num = (x: unknown): number | null => (x === null || x === undefined ? null : Number(x))

/** Lo que devuelve conta_prorrata_de, en limpio; null si la empresa no aplica prorrata. */
export function aProrrataDelAnio(x: Record<string, unknown> | null | undefined): ProrrataDelAnio | null {
  if (x?.aplica !== true) return null
  return {
    tipo: x.tipo === 'E' ? 'E' : 'G', provisional: num(x.provisional), de: String(x.de ?? ''), definitiva: num(x.definitiva),
    conDerecho: Number(x.con_derecho ?? 0), sinDerecho: Number(x.sin_derecho ?? 0), alCero: Number(x.al_cero ?? 0), propuesta: num(x.propuesta),
    recibidas: Number(x.recibidas ?? 0), iva: Number(x.iva ?? 0), deducido: Number(x.deducido ?? 0), cerrado: x.cerrado === true,
  }
}

/** La prorrata del año de una empresa en estimación; null si no la aplica. */
export async function leerProrrataDelAnio(companyId: string, ejercicio: number): Promise<ProrrataDelAnio | null> {
  return aProrrataDelAnio(await rpc<Record<string, unknown>>('conta_prorrata_de', { p_company: companyId, p_year: ejercicio, p_con_ventas: true }))
}

/** Guarda el tipo y los % del año (null: el provisional sale de donde salía; la definitiva, sin poner). Devuelve lo que ha hecho. */
export async function guardarProrrataDelAnio(companyId: string, ejercicio: number, p: { tipo: TipoProrrata; provisional: number | null; definitiva: number | null }): Promise<string> {
  const r = await rpc<{ texto?: string }>('conta_prorrata_poner', { p_company: companyId, p_year: ejercicio, p_tipo: p.tipo, p_provisional: p.provisional, p_definitiva: p.definitiva })
  return r.texto ?? 'Guardado.'
}

/** Lo escrito en un % («60», «62,5», vacío): el número, null si está vacío, o undefined si no vale. La definitiva, sin decimales. */
export function leerPorcentaje(x: string, entero = false): number | null | undefined {
  const t = x.trim().replace('%', '').trim().replace(',', '.')
  if (!t) return null
  if (!(entero ? /^\d{1,3}$/ : /^\d{1,3}(\.\d{1,2})?$/).test(t)) return undefined
  const n = Number(t)
  return n <= 100 ? n : undefined
}

/** El formulario se rehace con lo LEÍDO, no al guardar: si no, enseñaría lo de antes y un segundo «Guardar» borraría lo recién puesto. */
export const claveFormulario = (para: string, p: ProrrataDelAnio) => [para, p.tipo, p.de, p.provisional, p.definitiva].join('|')
