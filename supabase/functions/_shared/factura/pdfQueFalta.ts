// supabase/functions/_shared/factura/pdfQueFalta.ts
//
// El PDF que falta, hecho en el servidor: una factura emitida en Sumied que espera a su PDF para pasar a ERP10 y a la que nadie se lo ha
// hecho (se cerró el navegador, o no nació en una pantalla). El MISMO modelo y las mismas cifras que «Hacer el PDF» de su ficha
// (datosDelPdf + datosQboDeVenta): lo que pinta llega ya leído de conta_facturas_sin_pdf. No envía nada a nadie.
// Sin red ni base propias: todo llega en `PiezasPdf` (la edge da las de verdad; las unitarias, simuladas).

import type { DatosFacturaPdf } from '../facturaVentaPdf.ts'
import type { DatosFacturaQbo } from '../facturaQboPdf.ts'
import { datosDeEmitida, emitidaDeLaBase } from './loteQbo/lote.ts'
import { datosQboDeVenta, diferenciasDeLineas, direccionQbo, MENCION_SIN_IVA, pagadoDeCobros } from './qboDeVenta.ts'

type Num = number | string
export interface FacturaSinPdf {
  id: string
  numero: string
  fecha: string
  vence: string | null
  fechaOperacion: string | null
  notas: string | null
  cliente: { nombre?: string | null; nif?: string | null; calle?: string | null; cp?: string | null; ciudad?: string | null; provincia?: string | null }
  codigo: number | null
  formaCobro: string | null
  base: Num; iva: Num; recargo: Num; retencion: Num; retencionPct: Num | null; total: Num
  tipos: { pct: Num; base: Num; iva: Num; rec: Num }[]
  lineas: { concepto: string; cantidad: Num; precio: Num; descuento: Num; tipo: Num; importe: Num }[]
  suplidos: number
  porque: string | null
  verifactu: boolean
  cobros: { fecha: string; importe: Num }[]
  corrige: { numero: string; tipo: string; motivo: string | null; lineas: { concepto: string; tipo: Num; importe: Num }[] } | null
}

/** Una de «Facturar el mes»: lo guardado al emitirla, como lo da conta_qbo_pdf_de_emitidas. */
export interface EmitidaSinPdf { id: string; numero: string; guardada: Record<string, unknown> }

const n = (x: Num | null | undefined) => Number(x ?? 0)

/** La de «Facturar el mes», con lo guardado y el mismo PDF que hace esa pantalla; las demás, con sus líneas. */
export const datosDe = (f: FacturaSinPdf | EmitidaSinPdf, emisor: DatosFacturaQbo['emisor']): DatosFacturaQbo =>
  'guardada' in f ? datosDeEmitida(emitidaDeLaBase(f.guardada), emisor) : datosDeSinPdf(f, emisor)

/** Lo que pinta el modelo de QBO de esa factura. Lanza si lleva algo que el modelo no pinta (y el PDF no se hace). */
export function datosDeSinPdf(f: FacturaSinPdf, emisor: DatosFacturaQbo['emisor']): DatosFacturaQbo {
  if (f.verifactu) throw new Error(`La ${f.numero} lleva el QR de VERI*FACTU y el modelo de factura de la empresa aún no lo pinta: su PDF no se hace.`)
  if (n(f.suplidos) > 0) throw new Error(`La ${f.numero} lleva suplidos: su PDF se hace desde su ficha.`)
  const lineas = f.lineas.map((l) => ({ concepto: l.concepto, cantidad: n(l.cantidad), precio: n(l.precio), descuento: n(l.descuento), tipo: n(l.tipo), importe: n(l.importe) }))
  const mencion = f.porque && lineas.some((l) => l.tipo === 0) ? MENCION_SIN_IVA[f.porque as keyof typeof MENCION_SIN_IVA] : null
  if (lineas.some((l) => l.tipo === 0) && !mencion && f.corrige?.tipo !== 'datos') throw new Error(`La ${f.numero} lleva líneas sin IVA y no dice por qué: su PDF no se hace.`)
  const c = f.corrige
  const datos: DatosFacturaPdf = {
    empresa: { nombre: emisor.nombre, nif: emisor.nif, direccion: null },
    numero: f.numero, fecha: f.fecha, fechaOperacion: f.fechaOperacion, vence: f.vence, formaCobro: f.formaCobro,
    cliente: { nombre: f.cliente.nombre ?? '', nif: f.cliente.nif || 'consumidor final', direccion: null },
    lineas,
    porTipo: f.tipos.map((t) => ({ tipo: n(t.pct), base: n(t.base), iva: n(t.iva), recargo: n(t.rec) })),
    base: n(f.base), iva: n(f.iva), recargo: n(f.recargo),
    retencion: n(f.retencion) ? { pct: n(f.retencionPct), importe: n(f.retencion) } : null,
    total: n(f.total), notas: f.notas,
    rectifica: c ? { numero: c.numero, motivo: c.motivo ?? '', que: c.tipo === 'anular' ? 'la anula entera' : c.tipo === 'datos' ? 'corrige los datos del cliente' : 'corrige los importes',
      ...(c.tipo === 'importes' ? { diferencias: diferenciasDeLineas(lineas, c.lineas.map((l) => ({ concepto: l.concepto, tipo: n(l.tipo), importe: n(l.importe) }))) } : {}) } : null,
    sinIva: mencion,
  }
  const d = { calle: null, cp: null, ciudad: null, provincia: null, ...f.cliente }
  return datosQboDeVenta(datos, { emisor, codigo: f.codigo == null ? null : Number(f.codigo), direccion: direccionQbo(d), pagado: pagadoDeCobros(f.cobros.map((x) => ({ fecha: x.fecha, importe: n(x.importe) })), n(f.total)) })
}

export interface PiezasPdf {
  pendientes: () => Promise<{ id: string; account_id: string; company_id: string; factura: FacturaSinPdf | EmitidaSinPdf }[]>
  /** El emisor de la empresa, con su logo. */
  emisor: (companyId: string) => Promise<DatosFacturaQbo['emisor']>
  /** facturaQboPdf con jsPDF. */
  pintar: (d: DatosFacturaQbo) => Uint8Array
  /** Sube el PDF y lo guarda con la factura (conta_venta_pdf_guardar). */
  guardar: (accountId: string, invoiceId: string, pdf: Uint8Array) => Promise<void>
}

/** Una a una, hasta `tope` hechos: si una falla, las demás siguen (no tapa a nadie), y se dice cuál y por qué. */
export async function hacerLosQueFaltan(p: PiezasPdf, tope = 3): Promise<{ hechos: string[]; fallos: { numero: string; motivo: string }[] }> {
  const r: { hechos: string[]; fallos: { numero: string; motivo: string }[] } = { hechos: [], fallos: [] }
  const emisores = new Map<string, DatosFacturaQbo['emisor']>()
  for (const x of await p.pendientes()) {
    if (r.hechos.length >= tope) break
    try {
      const e = emisores.get(x.company_id) ?? (await p.emisor(x.company_id))
      emisores.set(x.company_id, e)
      await p.guardar(x.account_id, x.id, p.pintar(datosDe(x.factura, e)))
      r.hechos.push(x.factura.numero)
    } catch (err) { r.fallos.push({ numero: x.factura.numero, motivo: err instanceof Error ? err.message : String(err) }) }
  }
  return r
}
