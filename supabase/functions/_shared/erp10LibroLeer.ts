// supabase/functions/_shared/erp10LibroLeer.ts
//
// SYN2 (17/12) · Lo que comparten la salida con botón (conta-erp10-libro-api) y la salida sola (conta-erp10-libro-cola):
// leer de la base las facturas de un mes con sus líneas, y apuntar el vínculo SYN1. Sacado tal cual de conta-erp10-libro-api.

import type { FacturaLibro } from "./erp10LibroIngresos.ts";
import type { VinculoEmitida } from "./erp10LibroApi.ts";

const PAGINA = 1000;
// deno-lint-ignore no-explicit-any
export type Fila = Record<string, any>;
export const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v));
export const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Todas las filas de una consulta, por páginas (la API corta en 1.000 sin avisar). */
// deno-lint-ignore no-explicit-any
export async function todas(consulta: (a: number, b: number) => PromiseLike<{ data: any; error: { message: string } | null }>, que: string): Promise<Fila[]> {
  const out: Fila[] = [];
  for (let a = 0; ; a += PAGINA) {
    const { data, error } = await consulta(a, a + PAGINA - 1);
    if (error) throw new Error(`no se han podido leer ${que}: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < PAGINA) return out;
  }
}

// deno-lint-ignore no-explicit-any
/** SYN1 · Apunta el vínculo de una factura con su clave de ERP10 y las dos huellas. Si falla no falla el envío: se registra y lo rellena el paso de «sin número». */
export async function apuntarVinculo(srv: any, companyId: string, v: VinculoEmitida | undefined): Promise<void> {
  if (!v) return;
  try {
    const { error } = await srv.rpc("conta_erp10_vinculo_apuntar", {
      p_company: companyId, p_modo: "estimacion", p_clase: "emitida", p_doc_tabla: "customer_invoice", p_doc_id: v.documentoId, p_origen: "sumied",
      p_ejercicio: v.ejercicio, p_serie: null, p_actividad: v.actividad, p_numero: v.numero, p_huella_sumied: v.huellaSumied, p_huella_erp10: v.huellaErp10,
    });
    if (error) console.log(JSON.stringify({ vinculo_sin_apuntar: error.message }));
  } catch (e) {
    console.log(JSON.stringify({ vinculo_sin_apuntar: e instanceof Error ? e.message : String(e) }));
  }
}

export async function facturasDelMes(srv: any, accountId: string, companyId: string, mes: string): Promise<FacturaLibro[]> {
  const desde = mes;
  const [a, m] = mes.split("-").map(Number);
  const hasta = `${mes.slice(0, 7)}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
  const fs = await todas((x, y) => srv.from("customer_invoice")
    .select("id, entry_id, status, doc_type, corrects_id, fiscal_year, series_code, number, number_text, issue_date, customer, base, tax, surcharge_amount, withholding_amount, suplidos, total, pdf_path, import_run_id")
    .eq("account_id", accountId).eq("company_id", companyId).neq("status", "borrador").gte("issue_date", desde).lte("issue_date", hasta)
    .order("issue_date").order("number").order("id").range(x, y), "las facturas del mes");
  if (!fs.length) return [];
  const ids = fs.map((f) => String(f.id));
  const lineas: Fila[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const trozo = ids.slice(i, i + 100);
    lineas.push(...await todas((x, y) => srv.from("customer_invoice_line").select("invoice_id, position, concept, amount, tax_pct, tax_amount, surcharge_pct, withholding_rate_id")
      .eq("account_id", accountId).in("invoice_id", trozo).order("invoice_id").order("position").order("id").range(x, y), "las líneas de las facturas"));
  }
  const tipos = [...new Set(lineas.map((l) => txt(l.withholding_rate_id)).filter((x): x is string => !!x))];
  const pct = new Map<string, number>();
  if (tipos.length) for (const w of await todas((x, y) => srv.from("withholding_rate").select("id, rate").in("id", tipos).order("id").range(x, y), "el % de la retención")) pct.set(String(w.id), num(w.rate));
  // RECT1 · La factura que corrige cada rectificativa (su serie y su número): su grupo de ingresos es el de esa serie.
  const corregidas = [...new Set(fs.map((f) => txt(f.corrects_id)).filter((x): x is string => !!x))];
  const corrige = new Map<string, { serie: string; numero: string | null }>();
  for (let i = 0; i < corregidas.length; i += 100) {
    const trozo = corregidas.slice(i, i + 100);
    for (const o of await todas((x, y) => srv.from("customer_invoice").select("id, series_code, number_text").eq("account_id", accountId).in("id", trozo).order("id").range(x, y), "las facturas que corrigen las rectificativas")) {
      corrige.set(String(o.id), { serie: String(o.series_code ?? "").trim(), numero: txt(o.number_text) });
    }
  }
  const porFactura = new Map<string, Fila[]>();
  for (const l of lineas) porFactura.set(String(l.invoice_id), [...(porFactura.get(String(l.invoice_id)) ?? []), l]);
  return fs.map((f) => {
    const c = (f.customer && typeof f.customer === "object" ? f.customer : {}) as Fila;
    return {
      id: String(f.id), entryId: txt(f.entry_id), estado: String(f.status ?? ""), tipo: String(f.doc_type ?? ""), rectifica: !!f.corrects_id,
      ejercicio: f.fiscal_year == null ? null : Number(f.fiscal_year), serie: String(f.series_code ?? "").trim(),
      numero: f.number == null ? null : Number(f.number), numeroTexto: txt(f.number_text), fecha: String(f.issue_date ?? ""),
      nif: txt(c.nif), nombre: txt(c.nombre),
      base: num(f.base), iva: num(f.tax), recargo: num(f.surcharge_amount), retencion: num(f.withholding_amount), suplidos: num(f.suplidos), total: num(f.total), pdf: txt(f.pdf_path),
      importada: !!f.import_run_id,
      corrige: f.corrects_id ? (corrige.get(String(f.corrects_id)) ?? null) : null,
      lineas: (porFactura.get(String(f.id)) ?? []).map((l) => {
        const w = txt(l.withholding_rate_id);
        return { concepto: String(l.concept ?? ""), base: num(l.amount), ivaPct: num(l.tax_pct), cuota: num(l.tax_amount), retencionPct: w ? (pct.get(w) ?? null) : null, recargoPct: num(l.surcharge_pct) || null };
      }),
    };
  });
}

