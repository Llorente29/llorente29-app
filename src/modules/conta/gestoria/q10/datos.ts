// src/modules/conta/gestoria/q10/datos.ts
//
// Q10 · Lo que lee «Las facturas de noviembre». SOLO LEE: nada se emite, se
// guarda ni se envía desde aquí (eso es el PR siguiente, con el sí de Julio).
//   · De Sumied, de la empresa (regla 9: todo por company_id, y las fichas por
//     account_id): los cobros del mes de GoCardless, sus suscripciones y
//     mandatos, los enlaces de cada cliente de GoCardless y las fichas atadas.
//     Columnas comprobadas contra producción el 25/11 (regla 40).
//   · De ERP10, por la conexión (conta-erp10-leer, «traer», solo GET): las
//     facturas emitidas de los meses de antes, para la retención de cada
//     cliente (su última factura) y el último número de la serie.

import { dbDeLaPantalla } from '@/modules/conta/services/dbLote'
import { leerFacturasDelMes as leerFacturasDelMesCon } from '../../../../../supabase/functions/_shared/factura/loteQbo/leer'
import { traerPaginaErp10 } from '@/modules/conta/services/erp10ApiService'
import type { FacturaErp10Q10 } from './facturasDelMes'

type Fila = Record<string, unknown>

// QF2a · Estas lecturas viven en _shared/factura/loteQbo/leer.ts (las comparte el servidor); aquí, con el cliente de la pantalla.
export type { DatosQ10 } from '../../../../../supabase/functions/_shared/factura/loteQbo/leer'
export const leerFacturasDelMes = async (cuenta: string, empresa: string, mes: string) => leerFacturasDelMesCon(dbDeLaPantalla(), cuenta, empresa, mes)

/** Los meses de antes de `mes`, del más nuevo al más viejo, dentro del mismo año: «2026-11» → 2026-11, 2026-10… 2026-01. */
export const mesesHaciaAtras = (mes: string) => {
  const [a, m] = mes.split('-').map(Number)
  return Array.from({ length: m }, (_, i) => `${a}-${String(m - i).padStart(2, '0')}`)
}

/**
 * Las facturas emitidas de ERP10 de un mes, todas sus páginas. Solo GET, por
 * la conexión de la sociedad; si ERP10 tarda (504), vuelve a pedir esa misma
 * página una vez.
 */
export async function facturasErp10DelMes(empresa: string, mes: string): Promise<FacturaErp10Q10[]> {
  const r: FacturaErp10Q10[] = []
  for (let pagina = 0; pagina < 50; pagina++) {
    const pedir = () => traerPaginaErp10(empresa, { que: 'facturas', ejercicio: mes.slice(0, 4), mes, pagina })
    const pag = await pedir().catch((e: Error & { noReintentar?: boolean }) => { if (e.noReintentar) throw e; return pedir() })
    for (const f of pag.filas as unknown as Fila[]) {
      const ret = f.retencion as { tipo: number | null; importe: number } | null
      r.push({ cuenta: String(f.cuenta ?? ''), nif: String(f.nif ?? ''), numero: String(f.numero ?? ''), fecha: Number(f.fechaFactura ?? f.fecha ?? 0), retencion: ret ?? null })
    }
    if (pag.ultima) break
  }
  return r.filter((f) => f.cuenta.startsWith('43'))
}
