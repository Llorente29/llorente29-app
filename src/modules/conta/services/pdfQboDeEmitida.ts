// src/modules/conta/services/pdfQboDeEmitida.ts
//
// TXT1 · Una factura de «Facturar el mes» (la que está en conta_factura_sumied_emitida) lleva SIEMPRE el modelo de QBO, también
// cuando su PDF se rehace desde su ficha («Hacer el PDF», tras «Modificar» o «Corregir texto»). Se hace con lo guardado al emitirla
// (pdf_datos), como en «Facturar el mes». Una factura que no sale de ahí: devuelve false y sigue el modelo de siempre.
import { tabla } from '@/modules/conta/services/bd'
import { emisorQbo } from '@/modules/conta/gestoria/r22/pdf'
import { datosDeEmitida } from '@/modules/conta/gestoria/r23/lote'
import { guardarPdfQbo, leerEmitidasGuardadas } from '@/modules/conta/services/emitirQboService'
import { logoParaPdf } from '@/modules/conta/services/ventasService'

type Fila = Record<string, unknown>

export async function pdfQboSiEsDeFacturarElMes(accountId: string, companyId: string, invoiceId: string): Promise<boolean> {
  const { data, error } = await tabla('conta_factura_sumied_emitida').select('mes').eq('account_id', accountId).eq('invoice_id', invoiceId).limit(1)
  if (error) throw new Error(`No he podido mirar si es de Facturar el mes (${error.message}).`)
  const mes = (data as Fila[] | null)?.[0]?.mes
  if (!mes) return false
  const [{ data: emp, error: e2 }, guardadas] = await Promise.all([
    tabla('company').select('legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, email, phone, logo_path')
      .eq('account_id', accountId).eq('id', companyId).maybeSingle(),
    leerEmitidasGuardadas(companyId, String(mes)),
  ])
  if (e2 || !emp) throw new Error('No he podido leer los datos de la empresa.')
  const e = guardadas.find((x) => x.invoiceId === invoiceId)
  if (!e) return false
  const lp = (emp as Fila).logo_path
  const logo = typeof lp === 'string' && lp ? await logoParaPdf(lp) : null
  await guardarPdfQbo(accountId, invoiceId, datosDeEmitida(e, emisorQbo(emp as Fila, logo)))
  return true
}
