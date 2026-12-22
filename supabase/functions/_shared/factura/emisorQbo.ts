// supabase/functions/_shared/factura/emisorQbo.ts
//
// QF2c · El emisor de la factura de QBO (nombre, NIF, la dirección en dos líneas y el contacto), de la empresa (company). Antes vivía en
// src/modules/conta/gestoria/r22/pdf.ts; se mueve aquí, tal cual, para que el PDF que hace el servidor (la vuelta sola) sea el mismo
// que el de la pantalla. La pantalla lo importa de aquí.

import type { DatosFacturaQbo } from '../facturaQboPdf.ts'

type Fila = Record<string, unknown>
const s = (v: unknown): string | null => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim())

/** El emisor de la factura, de la empresa (company): nombre, NIF, la dirección en dos líneas y el contacto. */
export function emisorQbo(emp: Fila, logo: DatosFacturaQbo['emisor']['logo']): DatosFacturaQbo['emisor'] {
  const calle = [s(emp.fiscal_street_type), s(emp.fiscal_street), s(emp.fiscal_number), s(emp.fiscal_extra)].filter(Boolean).join(' ')
  const ciudad = [s(emp.fiscal_postal_code), s(emp.fiscal_city)].filter(Boolean).join(' ')
  return {
    nombre: s(emp.legal_name) ?? s(emp.trade_name) ?? '',
    nif: s(emp.tax_id) ?? '',
    direccion: [calle, ciudad].filter(Boolean),
    contacto: [s(emp.phone), s(emp.email)].filter(Boolean).join(' · ') || null,
    logo,
  }
}
