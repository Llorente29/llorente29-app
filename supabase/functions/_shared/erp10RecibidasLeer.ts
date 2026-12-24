// supabase/functions/_shared/erp10RecibidasLeer.ts
//
// SYN2b (18/12) · Las recibidas de un autónomo que están en los libros de Sumied y NO en ERP10, leídas de la base para mandarlas
// por la API (erp10RecibidaApi.ts). Una recibida está «por salir» si:
//   · está guardada en los libros (conta_estimacion_grupo, documento 'recibida') con su número del libro;
//   · no vino de ERP10 (conta_estimacion_erp10) ni ha salido ya (conta_erp10_vinculo, clase 'recibida');
//   · su fecha es del mes pedido y no está descartada ni anulada.
// Su TipoFactura, como en el 303 de estimación (IVA1b y CUA1): autoliquidada = el total es la base menos la retención, con cuota;
// entonces el de la última recibida de ERP10 del mismo N.I.F. (5 o 7) y, sin ninguna, por el país (UE → 5; si no, 7). Lo demás, 1.

import { todas, txt, type Fila } from './erp10LibroLeer.ts'
import { claveRecibida, euros, porQueNoVaRecibida, tipoRetencionErp10, totalRecibida, type RecibidaLibro, type TipoRecibida } from './erp10RecibidaApi.ts'

export type RecibidaPorSalir = RecibidaLibro & { actividadErp10: number | null; pdfRuta: string | null }
export type RecibidaNoSale = { id: string; numero: string; porque: string }

const UE = new Set(['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'EL', 'GR', 'FI', 'FR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'XI'])
const c = (x: unknown) => Math.round(Number(x ?? 0) * 100)
const fin = (mes: string) => { const d = new Date(`${mes}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10) }

/** El país de un N.I.F. (sus dos letras si empieza por ellas y no es un N.I.F. español con letra inicial), o 'ES'. */
export function paisDelNif(nif: string | null | undefined): string {
  const n = String(nif ?? '').trim().toUpperCase()
  return /^[A-Z]{2}/.test(n) && !/^[A-Z]\d/.test(n) ? n.slice(0, 2) : 'ES'
}

/** ¿Autoliquidada? El total es la base menos la retención (el proveedor no cobra el I.V.A.) y hay cuota. Como IVA1b. */
export const esAutoliquidada = (si: { tax_total?: unknown; grand_total?: unknown; tax_base_total?: unknown; withholding_amount?: unknown }) =>
  c(si.tax_total) !== 0 && Math.abs(c(si.grand_total) - (c(si.tax_base_total) - c(si.withholding_amount))) < 2

/** REV2 · Los motivos por los que el I.V.A. de una recibida nacida en Sumied va al gasto (los mismos que _conta_iva_al_gasto en la base). «sin_roi» no: esa se autoliquida. */
const MOTIVOS_AL_GASTO = new Set(['ticket_sin_nif', 'no_a_nombre', 'otro'])

/** … y solo del 4T de 2026 en adelante: lo presentado antes no cambia. */
const DESDE_AL_GASTO = '2026-10-01'

/** REV2 · ¿Su I.V.A. va al gasto (y no lo deduce el 303)? */
export const ivaAlGasto = (f: { vat_non_deductible?: unknown; vat_non_deductible_reason?: unknown; tax_total?: unknown; surcharge_total?: unknown; invoice_date?: unknown }) =>
  String(f.invoice_date ?? '') >= DESDE_AL_GASTO && f.vat_non_deductible === true && MOTIVOS_AL_GASTO.has(String(f.vat_non_deductible_reason ?? '')) && c(f.tax_total) + c(f.surcharge_total) !== 0

/** REV3 · Mientras no se encienda (conta_erp10_traida_libros_cuenta.iva_gasto_sube_en). */
const AL_GASTO_NO_SALE = 'Su I.V.A. no se deduce y va al gasto (grupo 19 de Cegid): aún no sale sola. Apúntala en Cegid a mano, con la base en su grupo y el I.V.A. en el 19.'

/** El TipoFactura de ERP10: 1 si no es autoliquidada; si lo es, el de su proveedor en ERP10 (5 o 7) o, sin él, por el país. */
export function tipoDe(autoliquidada: boolean, nif: string | null, deErp10: number | null | undefined): TipoRecibida {
  if (!autoliquidada) return 1
  if (deErp10 === 5 || deErp10 === 7) return deErp10
  return UE.has(paisDelNif(nif)) ? 5 : 7
}

/**
 * ESP7 · El signo de una recibida para ERP10. Un abono va en negativo, pero en Sumied se guarda en positivo si vino de ERP10 y en
 * negativo si se leyó de su PDF (ABO1): darle la vuelta siempre subía en positivo el leído del PDF. `signo`: por cuánto se
 * multiplican sus tramos; `menos`: el signo que lleva (para la retención, que se guarda de las dos formas).
 */
export function signoDe(f: { doc_kind?: unknown; grand_total?: unknown; tax_base_total?: unknown }): { signo: 1 | -1; menos: 1 | -1 } {
  const total = c(f.grand_total) || c(f.tax_base_total)
  if (f.doc_kind !== 'credit_note') return { signo: 1, menos: total < 0 ? -1 : 1 }
  return { signo: total > 0 ? -1 : 1, menos: -1 }
}

/**
 * ESP7 · Lo que se manda a ERP10 sale de los tramos: con recargo de equivalencia, o si no suman el total de la factura, entraría con
 * otro importe (y ERP10 no deja corregirlo desde aquí). Se aparta con su motivo. Nulo si suma al céntimo.
 */
export function noSuma(r: Pick<RecibidaPorSalir, 'tramos' | 'retencion' | 'tipo'>, f: { grand_total?: unknown }, tramos: readonly { surcharge_amount?: unknown }[]): string | null {
  if (tramos.some((t) => c(t.surcharge_amount) !== 0)) return 'Lleva recargo de equivalencia: aún no sale por la API. Sácala con el Excel.'
  if (!r.tramos.length) return null // «No lleva importes», con su propio motivo.
  const sale = Math.abs(totalRecibida(r)), total = Math.abs(c(f.grand_total))
  return sale === total ? null : `Sus tipos de I.V.A. suman ${euros(sale)} € y la factura dice ${euros(total)} €: corrígela en Sumied y vuelve a guardarla en los libros.`
}

// deno-lint-ignore no-explicit-any
export async function recibidasPorSalir(srv: any, accountId: string, companyId: string, mes: string): Promise<{ lista: RecibidaPorSalir[]; noSalen: RecibidaNoSale[]; conocidas: Set<string> }> {
  const q = (t: string) => srv.from(t)
  const guardadas = await todas((a, b) => q('conta_estimacion_grupo').select('id, documento_id, grupo, numero, actividad_id').eq('account_id', accountId).eq('company_id', companyId).eq('documento', 'recibida').order('id').range(a, b), 'las recibidas guardadas')
  const [traidas, salidas] = await Promise.all([
    todas((a, b) => q('conta_estimacion_erp10').select('documento_id, ejercicio, actividad, numero').eq('account_id', accountId).eq('company_id', companyId).eq('tipo', 'recibida').order('id').range(a, b), 'lo traído de ERP10'),
    todas((a, b) => q('conta_erp10_vinculo').select('doc_id, ejercicio, actividad, numero').eq('account_id', accountId).eq('company_id', companyId).eq('modo', 'estimacion').eq('clase', 'recibida').order('id').range(a, b), 'lo que ya salió'),
  ])
  const fuera = new Set([...traidas.map((r) => String(r.documento_id)), ...salidas.map((r) => String(r.doc_id))])
  // ESP7 · Las de ERP10 que ya son de una de Sumied: una igual a otra de estas no es la misma escrita a mano (gemela).
  const conocidas = new Set([...traidas, ...salidas].filter((x) => x.numero != null).map((x) => claveRecibida(Number(x.ejercicio), Number(x.actividad), Number(x.numero))))
  const grupos = new Map<string, Fila>()
  for (const g of guardadas) if (!fuera.has(String(g.documento_id))) grupos.set(String(g.documento_id), g)
  const ids = [...grupos.keys()]
  if (!ids.length) return { lista: [], noSalen: [], conocidas }

  const facturas: Fila[] = []
  for (let i = 0; i < ids.length; i += 100) {
    facturas.push(...await todas((a, b) => q('supplier_invoice').select('id, supplier_id, invoice_number, invoice_date, doc_kind, issuer_tax_id, issuer_name, tax_base_total, tax_total, surcharge_total, grand_total, withholding_amount, withholding_base, raw_document_url, status, discarded_at, vat_prorrata, vat_non_deductible, vat_non_deductible_reason')
      .eq('account_id', accountId).eq('company_id', companyId).in('id', ids.slice(i, i + 100)).gte('invoice_date', mes).lte('invoice_date', fin(mes)).order('id').range(a, b), 'las recibidas del mes'))
  }
  const vivas = facturas.filter((f) => !f.discarded_at && !['anulada', 'descartada'].includes(String(f.status)))
  if (!vivas.length) return { lista: [], noSalen: [], conocidas }
  const vivasIds = vivas.map((f) => String(f.id))
  const grupoIds = vivasIds.map((id) => String(grupos.get(id)!.id))
  const provIds = [...new Set(vivas.map((f) => f.supplier_id).filter(Boolean).map(String))]
  const actIds = [...new Set(vivasIds.map((id) => grupos.get(id)!.actividad_id).filter(Boolean).map(String))]
  const [tramos, lineas, provs, acts] = await Promise.all([
    todas((a, b) => q('supplier_invoice_tax').select('id, supplier_invoice_id, vat_pct, base, vat_amount, surcharge_amount').eq('account_id', accountId).in('supplier_invoice_id', vivasIds).order('id').range(a, b), 'los tipos de I.V.A.'),
    todas((a, b) => q('conta_estimacion_linea').select('id, grupo_id, grupo, concepto').eq('account_id', accountId).eq('company_id', companyId).in('grupo_id', grupoIds).order('id').range(a, b), 'las líneas'),
    provIds.length ? todas((a, b) => q('supplier').select('id, name, legal_name, tax_id').in('id', provIds).order('id').range(a, b), 'los proveedores') : Promise.resolve([] as Fila[]),
    actIds.length ? todas((a, b) => q('company_activity').select('id, erp10_number').eq('company_id', companyId).in('id', actIds).order('id').range(a, b), 'las actividades') : Promise.resolve([] as Fila[]),
  ])
  const prov = new Map(provs.map((p) => [String(p.id), p]))
  const act = new Map(acts.map((x) => [String(x.id), x.erp10_number == null ? null : Number(x.erp10_number)]))

  // El TipoFactura que ERP10 da a cada proveedor autoliquidado (su última recibida de ERP10 del mismo N.I.F.).
  const nifDe = (f: Fila) => txt(f.issuer_tax_id) ?? txt(prov.get(String(f.supplier_id))?.tax_id) ?? null
  const nifsAuto = [...new Set(vivas.filter(esAutoliquidada).map(nifDe).filter((n): n is string => !!n))]
  const tipoNif = new Map<string, number>()
  if (nifsAuto.length) {
    const delNif = await todas((a, b) => q('supplier_invoice').select('id, issuer_tax_id, invoice_date').eq('account_id', accountId).eq('company_id', companyId).in('issuer_tax_id', nifsAuto).order('id').range(a, b), 'las recibidas del mismo proveedor')
    const claves = delNif.length ? await todas((a, b) => q('conta_estimacion_erp10').select('documento_id, ejercicio, actividad, numero').eq('account_id', accountId).eq('company_id', companyId).eq('tipo', 'recibida').in('documento_id', delNif.map((x) => String(x.id))).order('id').range(a, b), 'sus claves de ERP10') : []
    let tipos: Fila[] = []
    try {
      tipos = claves.length ? await todas((a, b) => q('conta_estimacion_erp10_tipo').select('ejercicio, actividad, numero, tipo_factura').eq('account_id', accountId).eq('company_id', companyId).in('tipo_factura', [5, 7]).order('ejercicio').order('actividad').order('numero').range(a, b), 'el TipoFactura de ERP10') : []
    } catch { tipos = [] } // Sin la tabla (antes del CUA1): por el país.
    const tipoClave = new Map(tipos.map((t) => [`${t.ejercicio}/${t.actividad}/${t.numero}`, Number(t.tipo_factura)]))
    const clave = new Map(claves.map((k) => [String(k.documento_id), `${k.ejercicio}/${k.actividad}/${k.numero}`]))
    for (const x of [...delNif].sort((a, b) => String(a.invoice_date).localeCompare(String(b.invoice_date)))) {
      const t = tipoClave.get(clave.get(String(x.id)) ?? '')
      if (t) tipoNif.set(String(x.issuer_tax_id), t) // la última por fecha gana
    }
  }

  // REV3 · ¿Está encendido que salgan las que llevan su I.V.A. al gasto? La misma llave que mira la cola (_conta_iva_gasto_sube_en).
  let alGastoSube = false
  if (vivas.some(ivaAlGasto)) {
    // Sin poder leerla (o sin la columna, si se deshace la tanda), apagada: que no paren las demás.
    const [llave] = await todas((a, b) => q('conta_erp10_traida_libros_cuenta').select('account_id, iva_gasto_sube_en').eq('account_id', accountId).order('account_id').range(a, b), 'si salen las que llevan su I.V.A. al gasto').catch(() => [] as Fila[])
    const desde = txt(llave?.iva_gasto_sube_en)
    alGastoSube = desde != null && Date.parse(desde) <= Date.now()
  }

  const lista: RecibidaPorSalir[] = []
  const noSalen: RecibidaNoSale[] = []
  for (const f of vivas.sort((a, b) => Number(grupos.get(String(a.id))!.numero ?? 0) - Number(grupos.get(String(b.id))!.numero ?? 0))) {
    const g = grupos.get(String(f.id))!
    const numero = String(f.invoice_number ?? '').trim()
    const ls = lineas.filter((l) => String(l.grupo_id) === String(g.id))
    if (new Set(ls.map((l) => String(l.grupo))).size > 1) { noSalen.push({ id: String(f.id), numero, porque: 'Está repartida en varios grupos de gasto: aún no sale por la API.' }); continue }
    // REV2 y REV3 · El I.V.A. que no se deduce va en Cegid al grupo 19, aparte de la base; sale solo si el despacho lo tiene encendido.
    const alGasto = ivaAlGasto(f)
    if (alGasto && !alGastoSube) { noSalen.push({ id: String(f.id), numero, porque: AL_GASTO_NO_SALE }); continue }
    // RET2b · Una retención que ERP10 aún no tiene medida (alquiler 19 %, 7 %…) se aparta aquí con su motivo: no frena a las demás.
    const retPct = c(f.withholding_amount) ? Math.round(Math.abs(c(f.withholding_amount) / (c(f.withholding_base ?? f.tax_base_total) || 1)) * 10000) / 100 : 0
    if (c(f.withholding_amount) && tipoRetencionErp10(retPct) == null) { noSalen.push({ id: String(f.id), numero, porque: `Lleva una retención del ${retPct} % que aún no está medida en ERP10: sale con el Excel, no por la API.` }); continue }
    const { signo, menos } = signoDe(f)
    const ts = tramos.filter((t) => String(t.supplier_invoice_id) === String(f.id))
    const p = prov.get(String(f.supplier_id))
    const nif = nifDe(f)
    const auto = esAutoliquidada(f)
    const ret = Math.abs(c(f.withholding_amount))
    const baseRet = Math.abs(c(f.withholding_base ?? f.tax_base_total))
    const sale: RecibidaPorSalir = {
      id: String(f.id), numeroLibro: Number(g.numero ?? 0), fecha: String(f.invoice_date), numeroFactura: numero, grupo: String(g.grupo ?? ''),
      proveedor: { nombre: txt(p?.legal_name) ?? txt(p?.name) ?? txt(f.issuer_name) ?? '', nif: nif ?? '' },
      concepto: txt(ls[0]?.concepto) ?? txt(p?.name) ?? txt(f.issuer_name) ?? '',
      tramos: ts.map((t) => ({ pct: Number(t.vat_pct ?? 0), base: signo * c(t.base), cuota: signo * c(t.vat_amount) })),
      retencion: ret ? { base: menos * baseRet, pct: baseRet ? Math.round((ret / baseRet) * 10000) / 100 : 0, cuota: menos * ret } : null,
      tipo: tipoDe(auto, nif, nif ? tipoNif.get(nif) : null),
      pais: auto ? paisDelNif(nif) : null,
      ...(f.vat_prorrata === true ? { prorrata: true } : {}),
      ...(alGasto ? { ivaGasto: signo * c(f.tax_total) } : {}),   // El recargo, no: con recargo no sale por la API (noSuma).
      actividadErp10: g.actividad_id ? act.get(String(g.actividad_id)) ?? null : null,
      pdfRuta: txt(f.raw_document_url),
    }
    // REV3 · Marcada como que no se deduce y, aun así, con una cuota que Cegid deduciría (sin motivo, o con la cabecera sin I.V.A.): no sale.
    const deduciria = f.vat_non_deductible === true && !alGasto && !auto && String(f.invoice_date) >= DESDE_AL_GASTO && sale.tramos.some((t) => t.cuota !== 0)
    const porque = (deduciria ? 'Está marcada como que su I.V.A. no se deduce, pero así Cegid lo deduciría: mira su motivo y sus importes en Sumied.' : null)
      ?? noSuma(sale, f, ts) ?? (alGasto ? porQueNoVaRecibida(sale) : null)
    if (porque) noSalen.push({ id: sale.id, numero, porque })
    else lista.push(sale)
  }
  return { lista, noSalen, conocidas }
}
