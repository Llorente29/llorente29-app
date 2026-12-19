// supabase/functions/_shared/factura/loteQbo/pagoDe.ts
//
// QF2a · La forma de pago de una factura de la revisión (antes en r22/pdf.ts, que arrastra jsPDF): la domiciliación con el IBAN
// oculto (el país real del mandato) o su nombre. Puro; lo usan la pantalla y el armado del lote del servidor.

import { ibanOculto, type DatosFacturaQbo } from '../../facturaQboPdf.ts'
import type { Borrador } from './borradores.ts'

export function pagoDe(f: Borrador): DatosFacturaQbo['pago'] {
  if (f.forma === 'Domiciliación bancaria SEPA') return { forma: f.forma, detalle: ibanOculto(f.cuenta?.pais ?? null, f.cuenta?.final ?? null) }
  return { forma: f.forma, detalle: null }
}
