// src/modules/conta/erp10/urlDocumento.ts
//
// X36b (30/11) · El PDF de cada factura emitida que sale a ERP10 por Excel, por «Url documento». Julio (30/11): «en los
// dos casos tiene que ir con el pdf adjunto». ERP10 descarga el PDF de la dirección de esa columna: la de Diez (B01r26),
// https://…/functions/v1/conta-pdf/<llave>, con una llave por factura que se puede retirar (no una URL firmada de diez
// años). Puro: sin red ni base.
//
//   · La columna: «Url documento» es el campo 056 de la configuración de importación (en Diez, el mismo código), en la
//     columna 39 de expedidas.xlsx, después de las que ya tiene. «Ruta documento» (057, columna 26) se queda como está:
//     la ruta del PDF en el ordenador de ERP10, con el zip.
//   · La URL va SOLO en el libro que se baja: la fila con la que se apunta lo que sale (y su huella) no cambia, para que
//     lo ya salido no se vea como distinto.

import { XML_EXPEDIDAS_ERP10 } from '@/modules/conta/erp10/configuracion'
import type { Fila } from '@/modules/conta/erp10/ficheros'

/** La columna de «Url documento» en expedidas.xlsx (1 = A). */
export const COLUMNA_URL_DOCUMENTO = 39

/**
 * La configuración de expedidas que se carga en ERP10, con «Url documento» (Campo056) en su columna. X36c: la de
 * XML_EXPEDIDAS_ERP10, que lleva además el NIF, el nombre y la retención (erp10Configuracion.ts).
 */
export const XML_EXPEDIDAS_CON_URL = XML_EXPEDIDAS_ERP10

/** La dirección del PDF de una llave (la de conta-pdf). Null si la base o la llave no valen: sin dirección, va vacía. */
export function urlDelPdf(base: string, llave: string): string | null {
  const b = base.trim().replace(/\/+$/, '')
  if (!/^https:\/\/[^/\s]+$/.test(b) || !/^[0-9a-f]{32}$/.test(llave)) return null
  return `${b}/functions/v1/conta-pdf/${llave}`
}

/** La fila del libro con su «Url documento» (vacía si no la hay). No toca la fila de origen. */
export function conUrlDocumento(fila: Fila, url: string | null | undefined): Fila {
  const f = [...fila]
  while (f.length < COLUMNA_URL_DOCUMENTO) f.push('')
  f[COLUMNA_URL_DOCUMENTO - 1] = url ?? ''
  return f
}

/** Cuántas emitidas salen con su PDF por «Url documento», y cuáles no (por su número). */
export function cuentaUrls(expedidas: readonly { entryId: string; numero?: string }[], urls: ReadonlyMap<string, string>): { con: number; sin: string[] } {
  const sin = expedidas.filter((e) => !urls.get(e.entryId)).map((e) => e.numero ?? e.entryId)
  return { con: expedidas.length - sin.length, sin }
}
