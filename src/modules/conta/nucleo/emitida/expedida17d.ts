// src/modules/conta/nucleo/emitida/expedida17d.ts
//
// E3 · Lo que la ventana «Introducción de facturas expedidas» (maqueta 18e3, aprobada por Julio el 05/12) dice de cada
// casilla, puro: el documento que se ve (el de ERP10 si ha salido), la serie del cobro, el concepto del cobro y los
// «Otros datos» de la factura (los que se saben de la factura y de su cliente; nada inventado).

import type { EnvioDeUnAsiento } from '@/modules/conta/erp10/salidaSola'

/** La serie de las expedidas (la 1 de Diez y ERP10: «FACTURAS EXPEDIDAS»). */
export const SERIE_EXPEDIDAS = 1

/**
 * El documento que se ve (Julio, 05/12: con salida a ERP10, el número de ERP10, como en ERP10): el de ERP10 si ya está
 * allí, por la conexión o con el Excel; si no, el del asiento de Sumied; sin asiento, vacío («lo pone el programa»).
 */
export function documentoQueSeVe(o: { asiento: number | null; envio: EnvioDeUnAsiento | null; conElExcel: { documento: number | null } | null }): { valor: string; titulo: string } {
  if (o.envio?.estado === 'en_erp10' && o.envio.documento !== null) {
    return { valor: String(o.envio.documento), titulo: `En ERP10 · serie ${o.envio.serie ?? SERIE_EXPEDIDAS}, documento ${o.envio.documento}` }
  }
  if (o.conElExcel?.documento) return { valor: String(o.conElExcel.documento), titulo: `En ERP10 (con el Excel) · documento ${o.conElExcel.documento}` }
  if (o.asiento !== null) return { valor: String(o.asiento), titulo: `Serie ${SERIE_EXPEDIDAS} · asiento ${o.asiento} de Sumied` }
  return { valor: '', titulo: 'Lo pone el programa al guardarla' }
}

/** La serie del cobro (como ERP10): por un banco, la de tesorería (3); por otra cuenta, la general (4). Sin cobro, ninguna. */
export function serieDelCobro(que: 'banco' | 'otra' | 'pendiente'): { serie: number | null; nombre: string } {
  if (que === 'banco') return { serie: 3, nombre: 'TESORERÍA' }
  if (que === 'otra') return { serie: 4, nombre: 'GENERAL' }
  return { serie: null, nombre: '' }
}

/** El concepto del cobro, como el de ERP10 en la maqueta: «Cobro <número>-<cliente>». */
export const conceptoDelCobro = (numero: string, cliente: string | null | undefined): string =>
  numero.trim() || cliente?.trim() ? `Cobro ${numero.trim()}${cliente?.trim() ? `-${cliente.trim()}` : ''}`.trim() : ''

/** El concepto del asiento de la expedida, como el de ERP10: «<número>-<cliente>». */
export const conceptoDeLaExpedida = (numero: string, cliente: string | null | undefined): string =>
  [numero.trim(), cliente?.trim() ?? ''].filter(Boolean).join('-')

export interface OtrosDatosExpedida {
  fechaContable: string
  fechaFiscal: string
  tipoFactura: { codigo: string; texto: string }
  clave: { codigo: string; texto: string }
  desglose: { codigo: string; texto: string }
}

/**
 * «Otros datos» de la expedida (el ⊕ de «Tipo de operación»), de lo que se sabe: la fecha contable, la del asiento (sin
 * asiento, la de la factura); la fiscal, la de la factura; el tipo, F1 (completa) o F2 (simplificada: sin NIF del
 * cliente); la clave de régimen, 01 (general; 02, exportación); el desglose del IVA por la operación del cliente.
 */
export function otrosDatosExpedida(o: { fecha: string; fechaAsiento: string | null; nifCliente: string | null; operacion: string | null; recargo: boolean }): OtrosDatosExpedida {
  const simplificada = !o.nifCliente?.trim()
  const clave = o.operacion === 'export' ? { codigo: '02', texto: 'Exportación' } : { codigo: '01', texto: 'Operación de régimen general' }
  const desglose = o.operacion === 'eu' ? { codigo: 'E5', texto: 'Exenta por el artículo 25 (entrega intracomunitaria)' }
    : o.operacion === 'export' ? { codigo: 'E2', texto: 'Exenta por el artículo 21 (exportación)' }
      : { codigo: 'S1', texto: 'No exenta, sin inversión del sujeto pasivo' }
  return {
    fechaContable: o.fechaAsiento ?? o.fecha,
    fechaFiscal: o.fecha,
    tipoFactura: simplificada ? { codigo: 'F2', texto: 'Factura simplificada' } : { codigo: 'F1', texto: 'Factura' },
    clave,
    desglose,
  }
}
