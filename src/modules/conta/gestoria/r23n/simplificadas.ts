// src/modules/conta/gestoria/r23n/simplificadas.ts
//
// R23n (Julio, 30/11) · Las facturas simplificadas de QBO: serie 2026/S desde la S/1, sin destinatario (Verifactu F2), para los
// cobros que nadie sabe de quién son (o de quien no da NIF). Puro: sin base ni pantalla.
//   · simplificadasDeLaBase: lo que da conta_qbo_simplificadas_del_mes (cada cobro, su texto, su nota interna y, si está
//     emitida, su número, su fecha y lo que pinta su PDF);
//   · numeroPrevisto: el número que llevará cada una por emitir, en el orden de los cobros (como las numera la base);
//   · fraseConfirmarSimplificadas: lo que se pregunta antes de emitir;
//   · datosDeSimplificada: los datos de su PDF, de lo guardado al emitirla: «Factura simplificada», sin el recuadro del cliente.
// Lo prueba tests/unit/modules/conta/r23n/simplificadas.test.ts.

import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { DatosFacturaQbo, FilaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

export interface Simplificada {
  clave: string
  /** El día del cobro (AAAA-MM-DD). */
  fecha: string
  via: string
  cent: number
  abonado: boolean
  texto: string
  /** La nota interna de QBO sobre quién pagó: no sale en la factura. */
  nota: string | null
  /** R23u · Quién decidió que es una simplificada y cuándo (su «Revisada al decidir»). */
  quien?: string | null
  at?: string | null
  invoiceId: string | null
  numero: string | null
  fechaFactura: string | null
  baseCent: number | null
  ivaCent: number | null
  totalCent: number | null
  conPdf: boolean
  pdf: { filas: FilaQbo[]; pago: DatosFacturaQbo['pago']; pagado: DatosFacturaQbo['pagado'] } | null
}
export interface SimplificadasMes {
  mes: string
  serieLista: boolean
  ejercicio: number
  /** El número de la siguiente de la serie S en el año del mes. */
  siguiente: number
  lista: Simplificada[]
}

type Fila = Record<string, unknown>
const txt = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v))
const numN = (v: unknown) => (v == null || v === '' ? null : Number(v))

export function simplificadasDeLaBase(r: Fila | null | undefined): SimplificadasMes {
  const lista = Array.isArray(r?.simplificadas) ? (r!.simplificadas as Fila[]) : []
  return {
    mes: String(r?.mes ?? ''), serieLista: r?.serie_lista === true, ejercicio: Number(r?.ejercicio ?? 0), siguiente: Number(r?.siguiente ?? 1),
    lista: lista.map((x) => {
      const p = (x.pdf_datos ?? null) as Fila | null
      return {
        clave: String(x.clave), fecha: String(x.fecha ?? '').slice(0, 10), via: String(x.via ?? ''), cent: Number(x.cent ?? 0), abonado: x.abonado === true,
        texto: String(x.texto ?? ''), nota: txt(x.nota), quien: txt(x.quien), at: txt(x.at), invoiceId: txt(x.invoice_id), numero: txt(x.numero), fechaFactura: txt(x.fecha_factura)?.slice(0, 10) ?? null,
        baseCent: numN(x.base_cent), ivaCent: numN(x.iva_cent), totalCent: numN(x.total_cent), conPdf: x.con_pdf === true,
        pdf: p ? { filas: (p.filas ?? []) as FilaQbo[], pago: (p.pago ?? { forma: 'Transferencia bancaria', detalle: null }) as DatosFacturaQbo['pago'],
          pagado: (p.pagado ?? null) as DatosFacturaQbo['pagado'] } : null,
      }
    }),
  }
}

/** Las que quedan por emitir (con su abono en el banco), en el orden en que la base las numera: por el día del cobro y su clave. */
export const porEmitir = (s: SimplificadasMes) => s.lista.filter((x) => !x.invoiceId && x.abonado)
  .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.clave.localeCompare(b.clave))

/** El número que llevará una por emitir («2026/S/1»), o el suyo si ya está emitida; null si no va a emitirse aún. */
export function numeroPrevisto(s: SimplificadasMes, clave: string): string | null {
  const x = s.lista.find((y) => y.clave === clave)
  if (!x) return null
  if (x.numero) return x.numero
  const i = porEmitir(s).findIndex((y) => y.clave === clave)
  return i < 0 ? null : `${s.ejercicio}/S/${s.siguiente + i}`
}

/** «Vas a emitir 4 facturas simplificadas, de la 2026/S/1 a la 2026/S/4, por 382,80 €. ¿Emitir?» */
export function fraseConfirmarSimplificadas(s: SimplificadasMes): string {
  const xs = porEmitir(s)
  const cent = xs.reduce((t, x) => t + x.cent, 0)
  const desde = `${s.ejercicio}/S/${s.siguiente}`, hasta = `${s.ejercicio}/S/${s.siguiente + xs.length - 1}`
  return xs.length === 1
    ? `Vas a emitir 1 factura simplificada, la ${desde}, por ${euros(cent)}. ¿Emitir?`
    : `Vas a emitir ${xs.length} facturas simplificadas, de la ${desde} a la ${hasta}, por ${euros(cent)}. ¿Emitir?`
}

/** Los datos del PDF de una simplificada emitida, de lo guardado al emitirla: sin destinatario. Sin lo guardado, lanza. */
export function datosDeSimplificada(x: Simplificada, emisor: DatosFacturaQbo['emisor']): DatosFacturaQbo {
  if (!x.numero || !x.fechaFactura || !x.pdf || !x.pdf.filas.length || x.baseCent == null || x.ivaCent == null || x.totalCent == null) {
    throw new Error(`La simplificada del cobro del ${x.fecha} no está emitida o no tiene guardado lo que pinta su PDF.`)
  }
  return {
    emisor, numero: x.numero, fecha: x.fechaFactura, periodo: null, simplificada: true,
    cliente: { nombre: 'Sin destinatario', nif: null, direccion: [], codigo: null },
    filas: x.pdf.filas, pago: x.pdf.pago, porTipo: [{ tipo: 21, baseCent: x.baseCent, ivaCent: x.ivaCent }],
    baseCent: x.baseCent, ivaCent: x.ivaCent, retencion: null, suplidos: [], totalCent: x.totalCent, pagado: x.pdf.pagado, pie: { registro: null, datos: null },
  }
}
