// supabase/functions/_shared/erp10IspInterior.ts
//
// A30 (05/12) · Una recibida con inversión del sujeto pasivo: ¿de España (ISP interior) o de fuera de la UE? La base la da
// igual a la salida a ERP10 (conta_erp10_recibidas_por_salir: «isp» si una línea lleva el tipo «isp», que es el mismo para
// las dos), y en ERP10 no van iguales (la de España, con ProrrataIva). Aquí se mira lo que la decide, como la regla 11
// (conta_operacion_clase y conta_proveedor_iva_clase): el tipo de operación de la factura (supplier_invoice.vat_operation)
// y, si está vacío, la ficha del proveedor (España con régimen «inversión del sujeto pasivo»). Lo usan el navegador
// (erp10Service.ts) y el servidor (erp10Puerto.ts), con su cliente, para que los dos vean lo mismo.

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

/** Lo que decide si una ISP es de España: el tipo de operación de la factura y el país y el régimen de la ficha. */
export type DatosIsp = { operacion: string | null; pais: string | null; regimen: string | null }

/**
 * ¿ISP interior (clase isp_nacional)? La factura manda; sin tipo de operación en ella, la ficha (como la regla 11).
 * FRC2 (26/12) · No (de fuera de la UE), solo si lo dice la factura: desde hoy también sale, y lo que entra en ERP10 no se borra. Lo
 * demás no se sabe (nulo) y no sale por la conexión.
 */
export function esIspInterior(d: DatosIsp): boolean | null {
  if (d.operacion) return d.operacion === 'isp_interior' ? true : d.operacion === 'fuera_ue' ? false : null
  const pais = (d.pais ?? '').trim().toUpperCase() || 'ES'
  return pais === 'ES' && d.regimen === 'inversion_sujeto_pasivo' ? true : null
}

/**
 * Marca cada recibida «isp» de lo que devuelve conta_erp10_recibidas_por_salir con `ispInterior` (true o false; nulo, no se sabe). Si no
 * se puede leer, la deja sin marcar: no sale por la conexión y lo dice (sale con el Excel, como antes). Devuelve una copia.
 */
export async function marcarIspInterior(db: Db, companyId: string, crudo: Record<string, unknown>): Promise<Record<string, unknown>> {
  const rs = (crudo.recibidas ?? []) as Record<string, unknown>[]
  const ids = rs.filter((x) => x.operacion === 'isp').map((x) => String(x.entryId))
  if (!ids.length) return crudo
  try {
    const porAsiento = new Map<string, DatosIsp>()
    for (let i = 0; i < ids.length; i += 100) {
      const trozo = ids.slice(i, i + 100)
      // La factura de cada asiento: por su enlace en la factura (journal_entry_id) o por el origen del asiento (source_id).
      const { data: es, error: e1 } = await db.from('journal_entry').select('id, source_type, source_id').eq('company_id', companyId).in('id', trozo)
      if (e1) throw e1
      const origen = new Map<string, string>()
      for (const e of (es ?? []) as { id: string; source_type: string | null; source_id: string | null }[]) {
        if (e.source_type === 'supplier_invoice' && e.source_id) origen.set(String(e.source_id), String(e.id))
      }
      const campos = 'id, journal_entry_id, vat_operation, supplier(country_code, vat_regime)'
      const [a, b] = await Promise.all([
        // Los asientos ya son de la empresa (journal_entry, arriba): sus facturas, por su id. company_id de la factura no se
        // usa: las de antes del 17/10 lo tienen vacío.
        db.from('supplier_invoice').select(campos).in('journal_entry_id', (es ?? []).map((e: { id: string }) => e.id)),
        origen.size ? db.from('supplier_invoice').select(campos).in('id', [...origen.keys()]) : Promise.resolve({ data: [], error: null }),
      ])
      if (a.error) throw a.error
      if (b.error) throw b.error
      type F = { id: string; journal_entry_id: string | null; vat_operation: string | null; supplier: { country_code: string | null; vat_regime: string | null } | null }
      // Como la base (x04): primero la que es el origen del asiento, después la enlazada.
      for (const f of [...((b.data ?? []) as F[]), ...((a.data ?? []) as F[])]) {
        const entry = origen.get(String(f.id)) ?? (f.journal_entry_id ? String(f.journal_entry_id) : null)
        if (!entry || porAsiento.has(entry)) continue
        porAsiento.set(entry, { operacion: f.vat_operation ?? null, pais: f.supplier?.country_code ?? null, regimen: f.supplier?.vat_regime ?? null })
      }
    }
    return {
      ...crudo,
      recibidas: rs.map((x) => {
        if (x.operacion !== 'isp') return x
        const d = porAsiento.get(String(x.entryId))
        return { ...x, ispInterior: d ? esIspInterior(d) : null }
      }),
    }
  } catch {
    return crudo
  }
}
