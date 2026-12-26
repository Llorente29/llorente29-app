// src/modules/conta/services/pagosCuentaService.ts
//
// El pago a cuenta del 202 que ya está en los libros: un asiento validado que carga la 473 y sale del banco (57x) en el mes
// del plazo. Un pago no demuestra que el modelo se presentara: sirve para decir «pagado, falta el justificante» en vez de
// darlo sin más por atrasado. Solo lee. Si no se puede leer, no hay pago visto y todo sigue como lo dice la base.

import { tabla } from '@/modules/conta/services/bd'
import type { PagoVisto } from '@/modules/conta/impuestos/pagoVisto'
import { mesDe, finDeMes } from '@/modules/conta/impuestos/pagoVisto'

type Linea = { entry_id: string; company_id: string; debit: number | string; journal_entry: { entry_date: string } }

/** Los pagos a cuenta de estas empresas en el mes `mes` (AAAA-MM). */
export async function leerPagosACuenta(companyIds: readonly string[], mes: string): Promise<PagoVisto[]> {
  if (companyIds.length === 0) return []
  try {
    const a = await tabla('journal_line').select('entry_id, company_id, debit, journal_entry!inner(entry_date, status), company_account!inner(code)')
      .in('company_id', companyIds as string[]).gt('debit', 0).like('company_account.code', '473%')
      .eq('journal_entry.status', 'validado').gte('journal_entry.entry_date', `${mes}-01`).lte('journal_entry.entry_date', finDeMes(mes))
    const lineas = (a.data ?? []) as unknown as Linea[]
    if (a.error || lineas.length === 0) return []
    const b = await tabla('journal_line').select('entry_id, company_account!inner(code)')
      .in('entry_id', lineas.map((l) => l.entry_id)).gt('credit', 0).like('company_account.code', '57%')
    if (b.error) return []
    const delBanco = new Set(((b.data ?? []) as unknown as { entry_id: string }[]).map((x) => x.entry_id))
    return lineas.filter((l) => delBanco.has(l.entry_id)).map((l) => ({
      empresa: l.company_id, mes: mesDe(l.journal_entry.entry_date), fecha: l.journal_entry.entry_date, importe: Number(l.debit),
    }))
  } catch {
    return []
  }
}
