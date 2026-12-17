// src/modules/conta/nucleo/emitida/serieAlEmitir.ts
//
// ha8in7 (Julio, 17/12) · La serie de una factura nueva se elige entre las de Numeración de la empresa (las de cada despacho;
// nada fijo). Puro: qué series se ofrecen, cuál sale elegida y si la fecha rompe el orden de la serie. El número lo da la base al
// emitir (conta_venta_emitir); la lista (conta_venta_series_para_emitir) solo anuncia el que saldría.

export interface SerieParaEmitir {
  serie: string
  nombre: string
  /** 'invoice' (completa) o 'simplified'. */
  tipo: string
  porDefecto: boolean
  /** La de las rectificativas de ERP10 (la 2 de QBO): una factura nueva no va en ella. */
  rectificativas: boolean
  /** Numeración de QBO en una empresa que factura con Sumied: antes de emitir, Sumied vuelve a leer ERP10. */
  leerErp10: boolean
  siguiente: number
  siguienteTexto: string
  /** La última emitida de la serie en ese año (la de fecha más reciente) y su fecha (AAAA-MM-DD). */
  ultima: string | null
  ultimaFecha: string | null
}

/** Las que se ofrecen en una factura nueva (no rectificativa): todas menos la de las rectificativas. */
export const seriesElegibles = (xs: readonly SerieParaEmitir[]): SerieParaEmitir[] => xs.filter((x) => !x.rectificativas)

/** La que sale elegida: la que ya traía (la de la copiada o el borrador) si se ofrece; si no, la por defecto; si no, la primera. */
export function serieInicial(xs: readonly SerieParaEmitir[], traida: string | null): string | null {
  if (traida && xs.some((x) => x.serie === traida)) return traida
  return (xs.find((x) => x.porDefecto) ?? xs[0])?.serie ?? null
}

const dma = (f: string): string => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`

/**
 * Los números de una serie van en el orden de sus fechas: una fecha anterior a la de la última emitida de la serie no se emite
 * (la base la frena igual). Devuelve la frase para la pantalla, o null si la fecha vale.
 */
export function fechaFueraDeOrden(fecha: string, s: Pick<SerieParaEmitir, 'serie' | 'ultima' | 'ultimaFecha'>): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !s.ultimaFecha || fecha >= s.ultimaFecha) return null
  return `La ${s.ultima ?? `última de la serie ${s.serie}`} es del ${dma(s.ultimaFecha)}: en una serie los números van en el orden de sus fechas. Pon el ${dma(s.ultimaFecha)} o una fecha posterior.`
}

/** De la fila de la base (snake_case) a la de la pantalla. */
export function deLaBase(x: Record<string, unknown>): SerieParaEmitir {
  const t = (v: unknown) => (v === null || v === undefined ? null : String(v))
  return {
    serie: String(x.serie ?? ''), nombre: String(x.nombre ?? ''), tipo: String(x.tipo ?? 'invoice'), porDefecto: x.por_defecto === true,
    rectificativas: x.rectificativas === true, leerErp10: x.leer_erp10 === true, siguiente: Number(x.siguiente ?? 0),
    siguienteTexto: String(x.siguiente_texto ?? ''), ultima: t(x.ultima), ultimaFecha: t(x.ultima_fecha),
  }
}
