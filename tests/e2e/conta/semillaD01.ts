// tests/e2e/conta/semillaD01.ts
//
// Las dos recibidas de la semilla D01 (supabase/seeds/conta/seed_d01_staging.sql: F-2026-1022 de Mayorista Prueba
// Alfa y 2026/0512 de Suministros Eléctricos Prueba Norte), como las leería hoy. Las usan d01/documentos (#1046) y
// s01/esqueleto («Recibida (maqueta 3)»): una sola copia.

import { expect } from '@playwright/test'
import { rest } from './api'
import { enCarril, type Sesion } from './sesion'

/**
 * E03 (#727, 18/11): una recibida leída sin «a nombre de quién va» (sin destinatario en la lectura) ya no está
 * «Por revisar»: Sumied pregunta («¿De quién es?», en «Por aclarar»). Las dos de la semilla D01 son de antes del
 * E03 y su lectura no lo traía. El papel dice «Cliente: Taberna de Prueba Norte, S.L.»: se pone en su lectura, con
 * el NIF de la empresa, como lo leería hoy. Si ya lo tiene, sigue.
 */
export async function semillaD01ANombreDeLaEmpresa(s: Sesion) {
  for (const id of ['d0100000-0000-4000-8000-0000000000f1', 'd0100000-0000-4000-8000-0000000000f2'].map((x) => enCarril(x))) {
    const r = await rest<{ reading: { factura?: Record<string, unknown> } | null; company: { legal_name: string; tax_id: string } }[]>(s, 'GET',
      `supplier_invoice?id=eq.${id}&select=reading,company:company_id(legal_name,tax_id)`)
    expect(r.status, JSON.stringify(r.datos)).toBe(200)
    const [f] = r.datos
    expect(f?.company?.tax_id, `la empresa de la factura ${id}, con su NIF`).toBeTruthy()
    const factura = f.reading?.factura ?? {}
    const dest = factura.destinatario as { nif?: string } | undefined
    if (dest?.nif === f.company.tax_id) continue
    const reading = { ...(f.reading ?? {}), factura: { ...factura, destinatario: { nombre: f.company.legal_name, nif: f.company.tax_id } } }
    const p = await rest(s, 'PATCH', `supplier_invoice?id=eq.${id}`, { reading })
    expect(p.status, JSON.stringify(p.datos)).toBe(200)
  }
}
