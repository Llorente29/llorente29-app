// src/modules/conta/piel/recibidas/servicioLista.ts
//
// D3 · Lo que la lista de recibidas con la piel nueva lee además de la de hoy, para las columnas de la maqueta. Solo
// lecturas de lo que ya se guarda (nada nuevo en la base), cada una por su cuenta y su empresa (regla 9):
//   · el libro de recibidas de la ventana (vat_book_entry, leerLibroRegistro: el mismo de Libros) → NIF, tipos de IVA,
//     retención y operación; y «Exportar libro registro»;
//   · la serie 2 de los ejercicios de la ventana (conta_serie_documentos, la de «Documento» de la ficha) → Doc., asiento
//     y fecha de introducción;
//   · los pagos de las facturas (supplier_invoice_payment, los de la ficha) → «Parcial · 343,12»;
//   · el NIF y la subcuenta de cada proveedor (supplier.tax_id y company_account_link, los de la ficha).
// Y la cola de la ficha («Bandeja 2 / 10») con los mismos filtros de la piel que la lista.

import { conSuMotivo } from '@/modules/conta/services/apuntaSoloService'
import { tabla, mensaje } from '@/modules/conta/services/bd'
import { leerLibroRegistro } from '@/modules/conta/services/librosService'
import { leerDocumentos, leerExtrasFacturas, proveedoresDeLaCuenta } from '@/modules/conta/services/documentosService'
import { codigosDeProveedores } from '@/modules/conta/nucleo/recibida/servicio'
import { documentosDeLaSerie } from '@/modules/conta/nucleo/serie/servicio'
import type { DocumentoSerie } from '@/modules/conta/nucleo/serie/serie'
import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import { colaDeFacturas, filasDeLaLista, filtrosDe } from '@/modules/conta/documentos/recibidas'
import { aniosDe, detalleDelLibroRecibidas, filtrarPiel, filtrosPielDe, mesPorIntroduccion, pagadoPorFactura, ventanaPiel } from './lista'

/** La serie de las recibidas (la 2 de Diez y ERP10: «FACTURAS RECIBIDAS»). */
export const SERIE_RECIBIDAS = 2

/** El libro de recibidas (y de bienes de inversión) de la ventana. */
export const libroDeRecibidas = (accountId: string, companyId: string, desde: string, hasta: string): Promise<AnotacionLibro[]> =>
  leerLibroRegistro(accountId, companyId, ['received', 'investment'], desde, hasta)

/** Los documentos de la serie 2 de los ejercicios de la ventana. */
export async function serieDeRecibidas(companyId: string, desde: string, hasta: string): Promise<DocumentoSerie[]> {
  return (await Promise.all(aniosDe(desde, hasta).map((a) => documentosDeLaSerie(companyId, SERIE_RECIBIDAS, a)))).flat()
}

/** Lo pagado de cada factura (la suma de sus pagos), de 200 en 200. */
export async function pagadoDeFacturas(accountId: string, ids: readonly string[]): Promise<Map<string, number>> {
  const pagos: { factura: string; importe: number }[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await tabla('supplier_invoice_payment').select('invoice_id, amount').eq('account_id', accountId).in('invoice_id', ids.slice(i, i + 200))
    if (error) throw new Error(mensaje('No se han podido leer los pagos de las facturas', error))
    for (const p of (data ?? []) as Record<string, unknown>[]) pagos.push({ factura: String(p.invoice_id), importe: Number(p.amount ?? 0) })
  }
  return pagadoPorFactura(pagos)
}

/** El NIF y la subcuenta de cada proveedor de la cuenta (en la empresa), por su id. */
export async function proveedoresConCuenta(accountId: string, companyId: string): Promise<Map<string, { nif: string | null; cuenta: string | null }>> {
  const [provs, codigos] = await Promise.all([proveedoresDeLaCuenta(accountId), codigosDeProveedores(accountId, companyId)])
  return new Map(provs.map((p) => [p.id, { nif: p.nif, cuenta: codigos.get(p.id) || null }]))
}

/**
 * La cola de la ficha con la piel: la de la lista (filasDeLaLista, sus pestañas y filtros) y, además, los de la piel
 * («por fecha de» introducción con un mes y «Operación»). Sin ellos, la misma que colaRecibidas.
 */
export async function colaRecibidasPiel(accountId: string, companyId: string, hoy: string, query: URLSearchParams): Promise<string[]> {
  const f = filtrosDe(query)
  const p = filtrosPielDe(query)
  const { desde, hasta } = ventanaPiel(f.mes, hoy, p)
  const d = await leerDocumentos(companyId, desde, hasta)
  const ids = d.filas.filter((x) => x.tipo === 'factura').map((x) => x.id)
  const extras = await conSuMotivo(companyId, await leerExtrasFacturas(accountId, ids).catch(() => new Map()), f)
  const porIntro = mesPorIntroduccion(f.mes, p)
  const [enSerie, libro] = await Promise.all([
    porIntro ? serieDeRecibidas(companyId, desde, hasta) : Promise.resolve([] as DocumentoSerie[]),
    p.op ? libroDeRecibidas(accountId, companyId, desde, hasta) : Promise.resolve([] as AnotacionLibro[]),
  ])
  const filas = filtrarPiel(d.filas, f.mes, p, { enSerie: new Map(enSerie.map((s) => [s.id, s])), detalle: detalleDelLibroRecibidas(libro) })
  return colaDeFacturas(filasDeLaLista(filas, extras, porIntro ? { ...f, mes: '' } : f))
}
