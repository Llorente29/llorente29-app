// src/modules/conta/services/libroIngresosService.ts
//
// X39 · La salida a ERP10 de una empresa con el libro de ingresos (autónomo), contra la base:
//   · cómo lleva ERP10 la contabilidad de la empresa (conta_erp10_libro_ingresos: modo, actividad, grupos,
//     cambiado_en, cambiado_por_nombre; migración 20261202T1840) y cambiarlo (conta_erp10_salida_modo_poner);
//   · las facturas de venta del mes (customer_invoice: id, entry_id, status, doc_type, corrects_id, fiscal_year,
//     series_code, number, number_text, issue_date, customer, base, tax, surcharge_amount, withholding_amount,
//     suplidos, total, pdf_path) con sus líneas (customer_invoice_line: invoice_id, position, concept, amount, tax_pct,
//     tax_amount, withholding_rate_id) y el % de su retención (withholding_rate: id, rate). Nombres comprobados contra
//     producción (information_schema, 02/12).
//   · SAL1 (16/12) · lo que ya salió: conta_erp10_libro_salida (id, mes, via, fichero, facturas, total, creado_por_nombre,
//     creado_en, retirada_en, retirada_por_nombre, retirada_motivo) y conta_erp10_libro_salida_factura (salida_id,
//     invoice_id, numero, huella, estado), de la migración 20261216T0700; lo que ERP10 ya tiene: conta_estimacion_erp10
//     (documento_id, tipo «emitida»; la escribe la traída de ERP10). Apuntar y deshacer: conta_erp10_libro_apuntar y
//     conta_erp10_libro_retirar.

import { mensaje, rpc, tabla } from '@/modules/conta/services/bd'
import { aModoSalida, PLAN_GENERAL, type FacturaLibro, type ModoErp10, type ModoSalida, type SalidaFacturaLibro, type SalidaLibro } from '@/modules/conta/erp10/libroIngresos'

const noExiste = (e: { code?: string; message: string }) => e.code === '42P01' || e.code === '42703' || /does not exist|could not find/i.test(e.message)

/** Cómo lleva ERP10 la contabilidad de la empresa. Sin fila (o en una base sin la 1840), el plan general. */
export async function leerModoSalida(accountId: string, companyId: string): Promise<ModoSalida> {
  const { data, error } = await tabla('conta_erp10_libro_ingresos').select('modo, actividad, grupos, cambiado_en, cambiado_por_nombre')
    .eq('account_id', accountId).eq('company_id', companyId).maybeSingle()
  if (error) {
    if (noExiste(error as { code?: string; message: string })) return PLAN_GENERAL
    throw new Error(mensaje('No se ha podido leer cómo lleva ERP10 la contabilidad', error))
  }
  return aModoSalida(data as Record<string, unknown> | null)
}

/** Lo cambia (un administrador). Devuelve la frase de lo que ha quedado (regla 8). */
export async function ponerModoSalida(companyId: string, o: { modo: ModoErp10; actividad: string | null; grupos: Record<string, string>; quien: string | null }): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_salida_modo_poner', {
    p_company: companyId, p_modo: o.modo, p_actividad: o.actividad, p_grupos: o.grupos, p_quien_nombre: o.quien,
  })
  return String(r.texto)
}

/** Las series de facturas de venta de la empresa (invoice_series.code), en orden. */
export async function leerSeriesDeFacturas(accountId: string, companyId: string): Promise<string[]> {
  const { data, error } = await tabla('invoice_series').select('code').eq('account_id', accountId).eq('company_id', companyId)
  if (error) return []
  return [...new Set(((data ?? []) as { code: unknown }[]).map((x) => String(x.code ?? '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
}

const num = (v: unknown) => (v === null || v === undefined || v === '' ? 0 : Number(v))
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Las facturas de venta emitidas del mes (no los borradores), con sus líneas, como las lee el libro de ingresos. */
export async function leerFacturasLibro(accountId: string, companyId: string, mes: string): Promise<FacturaLibro[]> {
  const desde = `${mes.slice(0, 7)}-01`
  const [a, m] = desde.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return leerFacturasLibroEntre(accountId, companyId, desde, `${mes.slice(0, 7)}-${String(ultimo).padStart(2, '0')}`, 'del mes')
}

/** AUT1 · Las facturas de venta emitidas (no los borradores) entre dos días, los dos incluidos, con sus líneas. */
export async function leerFacturasLibroEntre(accountId: string, companyId: string, desde: string, hasta: string, de = 'del periodo'): Promise<FacturaLibro[]> {
  const { data, error } = await tabla('customer_invoice')
    .select('id, entry_id, status, doc_type, corrects_id, fiscal_year, series_code, number, number_text, issue_date, customer, base, tax, surcharge_amount, withholding_amount, suplidos, total, pdf_path, import_run_id')
    .eq('account_id', accountId).eq('company_id', companyId).neq('status', 'borrador')
    .gte('issue_date', desde).lte('issue_date', hasta).order('issue_date').order('number')
  if (error) throw new Error(mensaje(`No se han podido leer las facturas ${de}`, error))
  const facturas = (data ?? []) as Record<string, unknown>[]
  if (!facturas.length) return []

  const ids = facturas.map((f) => String(f.id))
  const lineas: Record<string, unknown>[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const { data: ls, error: el } = await tabla('customer_invoice_line')
      .select('invoice_id, position, concept, amount, tax_pct, tax_amount, withholding_rate_id')
      .eq('account_id', accountId).in('invoice_id', ids.slice(i, i + 100)).order('position')
    if (el) throw new Error(mensaje('No se han podido leer las líneas de las facturas', el))
    lineas.push(...((ls ?? []) as Record<string, unknown>[]))
  }
  const tipos = [...new Set(lineas.map((l) => txt(l.withholding_rate_id)).filter((x): x is string => !!x))]
  const pct = new Map<string, number>()
  if (tipos.length) {
    const { data: ws, error: ew } = await tabla('withholding_rate').select('id, rate').in('id', tipos)
    if (ew) throw new Error(mensaje('No se ha podido leer el % de la retención', ew))
    for (const w of (ws ?? []) as Record<string, unknown>[]) pct.set(String(w.id), num(w.rate))
  }
  const porFactura = new Map<string, Record<string, unknown>[]>()
  for (const l of lineas) porFactura.set(String(l.invoice_id), [...(porFactura.get(String(l.invoice_id)) ?? []), l])

  return facturas.map((f) => {
    const c = (f.customer && typeof f.customer === 'object' ? f.customer : {}) as Record<string, unknown>
    return {
      id: String(f.id), entryId: txt(f.entry_id), estado: String(f.status ?? ''), tipo: String(f.doc_type ?? ''), rectifica: !!f.corrects_id,
      ejercicio: f.fiscal_year == null ? null : Number(f.fiscal_year), serie: String(f.series_code ?? '').trim(),
      numero: f.number == null ? null : Number(f.number), numeroTexto: txt(f.number_text), fecha: String(f.issue_date ?? ''),
      nif: txt(c.nif), nombre: txt(c.nombre),
      base: num(f.base), iva: num(f.tax), recargo: num(f.surcharge_amount), retencion: num(f.withholding_amount), suplidos: num(f.suplidos), total: num(f.total), pdf: txt(f.pdf_path),
      importada: !!f.import_run_id,
      lineas: (porFactura.get(String(f.id)) ?? []).map((l) => {
        const w = txt(l.withholding_rate_id)
        return { concepto: String(l.concept ?? ''), base: num(l.amount), ivaPct: num(l.tax_pct), cuota: num(l.tax_amount), retencionPct: w ? (pct.get(w) ?? null) : null }
      }),
    }
  })
}

// ── SAL1 · Lo que ya salió ───────────────────────────────────────────────────────────────────────────────────────

export type SalidasDelMes = { salidas: SalidaLibro[]; vivas: SalidaFacturaLibro[]; enErp10: Set<string> }

/** Las salidas del mes (las deshechas también, para el historial), las facturas vivas de entre `ids` y cuáles tiene ERP10. */
export async function leerSalidasLibro(accountId: string, companyId: string, mes: string, ids: readonly string[]): Promise<SalidasDelMes> {
  const { data, error } = await tabla('conta_erp10_libro_salida')
    .select('id, mes, via, fichero, facturas, total, creado_por_nombre, creado_en, retirada_en, retirada_por_nombre, retirada_motivo')
    .eq('account_id', accountId).eq('company_id', companyId).eq('mes', `${mes.slice(0, 7)}-01`).order('creado_en', { ascending: false })
  if (error) throw new Error(mensaje('No se ha podido leer lo que ya salió a ERP10', error))
  const salidas: SalidaLibro[] = ((data ?? []) as Record<string, unknown>[]).map((s) => ({
    id: String(s.id), mes: String(s.mes), via: s.via === 'api' ? 'api' : 'excel', fichero: txt(s.fichero), facturas: num(s.facturas), total: num(s.total),
    creadoPor: txt(s.creado_por_nombre), creadoEn: String(s.creado_en), retiradaEn: txt(s.retirada_en), retiradaPor: txt(s.retirada_por_nombre), retiradaMotivo: txt(s.retirada_motivo),
  }))
  const vivas: SalidaFacturaLibro[] = []
  const enErp10 = new Set<string>()
  for (let i = 0; i < ids.length; i += 100) {
    const trozo = ids.slice(i, i + 100)
    const [v, k] = await Promise.all([
      tabla('conta_erp10_libro_salida_factura').select('salida_id, invoice_id, numero, huella')
        .eq('account_id', accountId).eq('company_id', companyId).eq('estado', 'salida').in('invoice_id', trozo),
      tabla('conta_estimacion_erp10').select('documento_id')
        .eq('account_id', accountId).eq('company_id', companyId).eq('tipo', 'emitida').in('documento_id', trozo),
    ])
    if (v.error) throw new Error(mensaje('No se ha podido leer qué facturas ya salieron a ERP10', v.error))
    if (k.error) throw new Error(mensaje('No se ha podido leer qué facturas tiene ya ERP10', k.error))
    for (const x of (v.data ?? []) as Record<string, unknown>[]) {
      vivas.push({ salidaId: String(x.salida_id), invoiceId: String(x.invoice_id), numero: String(x.numero ?? ''), huella: String(x.huella ?? '') })
    }
    for (const x of (k.data ?? []) as Record<string, unknown>[]) enErp10.add(String(x.documento_id))
  }
  return { salidas, vivas, enErp10 }
}

/** Apunta lo que sale (un administrador). Si algo ya salió o ERP10 ya lo tiene, no apunta nada y lo dice. */
export async function apuntarSalidaLibro(companyId: string, o: {
  mes: string; fichero: { nombre: string; huella: string }; facturas: { invoice_id: string; huella: string }[]; quien: string | null
}): Promise<{ salida: string; texto: string }> {
  const r = await rpc<{ salida: string; texto: string }>('conta_erp10_libro_apuntar', {
    p_company: companyId, p_mes: `${o.mes.slice(0, 7)}-01`, p_via: 'excel', p_fichero: o.fichero, p_facturas: o.facturas, p_quien_nombre: o.quien,
  })
  return { salida: String(r.salida), texto: String(r.texto) }
}

/** Deshace una salida que no se importó (un administrador), con su motivo. Devuelve la frase de lo que ha quedado. */
export async function retirarSalidaLibro(salidaId: string, motivo: string, quien: string | null): Promise<string> {
  const r = await rpc<{ texto: string }>('conta_erp10_libro_retirar', { p_salida: salidaId, p_motivo: motivo, p_quien_nombre: quien })
  return String(r.texto)
}
