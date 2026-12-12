// src/modules/conta/nucleo/emitida/filtrosExpedidas.ts
//
// D4a · Lo que le faltaba a la lista de expedidas de la piel nueva para ser como la de recibidas (D3, #1016) y la
// maqueta: «por fecha de» (introducción o factura), «Operación», ordenar por su columna, las casillas de marcar y
// «Exportar libro registro» de las marcadas (o de las que se ven). Sin React, y nada nuevo en la base: la fecha de
// introducción es la del asiento de la serie 1 (conta_serie_documentos, como la columna «F. introd.») y la operación la
// de su anotación en el libro de expedidas (columnasExpedidas.detalleDelLibro).

import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import type { FacturaVenta } from '@/modules/conta/lib/facturasVenta'
import { limites, ventanaParaRevisar } from '@/modules/conta/documentos/documentos'
import type { DocumentoSerie } from '../serie/serie'
import { documentoYAsiento, type DetalleLibro, type OperacionLista } from './columnasExpedidas'

/** El filtro «Operación» (?op=): la clave de la dirección y lo que dice (las mismas palabras de la columna). */
export const OPERACIONES_EXPEDIDAS: readonly { clave: string; texto: OperacionLista }[] = [
  { clave: 'interior', texto: 'Interior' }, { clave: 'intra', texto: 'Intracom.' }, { clave: 'exportacion', texto: 'Exportación' },
  { clave: 'isp', texto: 'ISP' }, { clave: 'exenta', texto: 'Exenta' }, { clave: 'no-sujeta', texto: 'No sujeta' },
]

/** «por fecha de» (?por=factura; por defecto, introducción, como recibidas y ERP10) y «Operación» (?op=). */
export interface FiltrosPielExpedidas { por: 'introduccion' | 'factura'; op: string }

export function filtrosPielExpedidas(query: URLSearchParams): FiltrosPielExpedidas {
  const op = query.get('op') ?? ''
  return { por: query.get('por') === 'factura' ? 'factura' : 'introduccion', op: OPERACIONES_EXPEDIDAS.some((o) => o.clave === op) ? op : '' }
}

/**
 * La ventana que se lee. Por fecha de factura (o sin mes), la de siempre: el mes, o los últimos 12. Por introducción con
 * un mes, el mes y los 11 de antes: una factura de octubre contabilizada en noviembre es de noviembre.
 */
export function ventanaExpedidas(mes: string, hoy: string, p: FiltrosPielExpedidas): { desde: string; hasta: string } {
  if (!mes) return ventanaParaRevisar(hoy)
  return p.por === 'introduccion' ? ventanaParaRevisar(`${mes}-01`) : limites(mes)
}

/** La fecha de introducción: la del asiento de la serie 1; sin él (un borrador, una del libro sin serie), la de la factura. */
export const fechaDeIntroduccion = (f: FacturaVenta, enSerie: ReadonlyMap<string, DocumentoSerie>): string =>
  documentoYAsiento(f, enSerie).fechaIntro ?? f.fecha

/**
 * Las facturas que pasan los filtros de la piel, antes de los de hoy (pestaña, origen, serie, local, búsqueda): el mes por
 * su fecha de introducción (si «por fecha de» es introducción) y la operación (la de su anotación: una sin asiento aún no la
 * tiene y no sale con «Operación» elegida). Devuelve también el mes que les queda a los filtros de hoy: con introducción
 * ya está aplicado aquí, y el de hoy (por la fecha de factura) no va.
 */
export function filtrarExpedidas(fs: readonly FacturaVenta[], mes: string, p: FiltrosPielExpedidas,
  info: { enSerie: ReadonlyMap<string, DocumentoSerie>; detalle: (f: FacturaVenta) => DetalleLibro | undefined }): { facturas: FacturaVenta[]; mesDeHoy: string } {
  const op = OPERACIONES_EXPEDIDAS.find((o) => o.clave === p.op)?.texto ?? null
  const porIntro = !!mes && p.por === 'introduccion'
  const facturas = fs.filter((f) => (!porIntro || fechaDeIntroduccion(f, info.enSerie).startsWith(mes))
    && (!op || info.detalle(f)?.operacion === op))
  return { facturas, mesDeHoy: porIntro ? '' : mes }
}

/** Las columnas que se ordenan pulsando su título: el id de la columna ↔ el orden de la lista de hoy (?orden=). */
export const ORDEN_DE_COLUMNA: Readonly<Record<string, string>> = { ff: 'fecha', num: 'numero', cli: 'cliente', total: 'total' }
export const columnaDeOrden = (orden: string): string => Object.entries(ORDEN_DE_COLUMNA).find(([, o]) => o === orden)?.[0] ?? orden

/** El sentido al pulsar un título: el de siempre, de más a menos; si ya estaba así, al revés. */
export const sentidoAlPulsar = (actual: { columna: string; sentido: 'asc' | 'desc' }, columna: string): 'asc' | 'desc' =>
  actual.columna === columna && actual.sentido === 'desc' ? 'asc' : 'desc'

/**
 * Lo que baja «Exportar libro registro»: las anotaciones del libro de expedidas de las marcadas (o, sin marcar ninguna, de
 * las que se ven). Solo las que tienen asiento tienen anotación; las anuladas no van (las quita el propio Excel).
 */
export function anotacionesParaExportar(filas: readonly FacturaVenta[], marcadas: ReadonlySet<string>, anotaciones: readonly AnotacionLibro[]): AnotacionLibro[] {
  const elegidas = marcadas.size ? filas.filter((f) => marcadas.has(f.id)) : filas
  const asientos = new Set(elegidas.map((f) => f.entryId).filter((x): x is string => !!x))
  return anotaciones.filter((a) => a.book === 'issued' && !!a.entryId && asientos.has(a.entryId))
}
