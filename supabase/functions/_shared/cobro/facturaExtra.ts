// supabase/functions/_shared/cobro/facturaExtra.ts
//
// TE3c (21/12/2026) · El PDF y el envío de la factura de una NOTA EXTRA (trabajo «ahora, aparte»), igual que rematarFacturasDeRecibos hace con las del mes
// pero leyendo conta_extra_nota (nunca conta_recibo). Mismo PDF «Sumied» (pdfDeFacturaDeRecibo, con el periodo «Trabajo extra · <concepto>»), mismo cerrojo
// FACTURA_NOTA_REAL (solo en una cuenta de verdad y si Julio ha abierto la empresa) y mismo camino de envío (conta_envio_factura_extra_empezar).
// Idempotente: lo ya hecho no se rehace.
// TE3e · También las pagadas por enlace: su PDF dice «Tarjeta» o «Bizum» (lo que diga el pago del enlace), nunca «Domiciliación SEPA».

import { pdfDeFacturaDeRecibo, TOPE_POR_PASADA, type Herramientas, type Rematadas } from "./facturaRecibo.ts";
import { cuentaPuedeSalir } from "../puerta.ts";
import { empresaEnLista } from "./frenos.ts";

// deno-lint-ignore no-explicit-any
type SupabaseClient = any;
type Fila = Record<string, unknown>;

async function leer(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<Fila[]> {
  const { data, error } = await q;
  if (error) throw new Error(`No se ha podido leer ${que}: ${error.message}`);
  return (data ?? []) as Fila[];
}

/** Lo que `pdfDeFacturaDeRecibo` espera de «el recibo», sacado de una nota extra: sus líneas (con la base de cada una) y el periodo del trabajo. */
export function reciboDeNotaExtra(nota: Fila, metodoEnlace?: string | null): Fila {
  const lineas = (Array.isArray(nota.lineas) ? (nota.lineas as Fila[]) : []).map((l) => ({
    ...l, baseCent: Math.round(Number(l.cantidad ?? 1) * Number(l.precioCent ?? 0)),
  }));
  const dia = String(nota.confirmado_el ?? nota.cargo_el ?? new Date().toISOString().slice(0, 10));
  const concepto = String(lineas[0]?.concepto ?? "").trim();
  return {
    party_id: nota.party_id, mes: dia.slice(0, 7), factura: { lineas }, confirmado_el: nota.confirmado_el, mandato_gc_id: nota.mandato_gc_id, numero: nota.numero,
    periodo: concepto ? `Trabajo extra · ${concepto}` : "Trabajo extra",
    formaPago: nota.medio === "enlace" ? (metodoEnlace === "bizum" ? "Bizum" : "Tarjeta") : null,
  };
}

export async function rematarFacturasDeExtras(db: SupabaseClient, empresa: string, h: Herramientas): Promise<Rematadas> {
  const out: Rematadas = { pdfs: 0, enviadas: 0, sinEnviar: [], fallos: [] };
  const notas = await leer(db.from("conta_extra_nota").select("id, party_id, medio, lineas, confirmado_el, cargo_el, mandato_gc_id, invoice_id, numero")
    .eq("company_id", empresa).not("invoice_id", "is", null).order("updated_at", { ascending: false }).limit(200), "las notas extra facturadas");
  if (!notas.length) return out;
  const facturas = await leer(db.from("customer_invoice").select("id, account_id, company_id, party_id, status, doc_type, number_text, issue_date, due_date, base, tax, withholding_amount, total, customer, email_to, pdf_path, sent_at")
    .in("id", notas.map((r) => String(r.invoice_id))), "sus facturas");
  const intentadas = new Set((await leer(db.from("customer_invoice_event").select("invoice_id").in("invoice_id", facturas.map((f) => String(f.id))).in("kind", ["enviada", "correo_no"]), "sus envíos"))
    .map((e) => String(e.invoice_id)));
  const porEnlace = notas.filter((x) => x.medio === "enlace").map((x) => String(x.id));
  const pagos = porEnlace.length
    ? await leer(db.from("conta_enlace_pago").select("extra_nota_id, metodo").eq("status", "pagado").in("extra_nota_id", porEnlace), "con qué se pagó cada enlace")
    : [];
  const porHacer = facturas.filter((f) => f.status === "emitida" && (!f.pdf_path || (!f.sent_at && !intentadas.has(String(f.id))))).slice(0, TOPE_POR_PASADA);
  for (const f of porHacer) {
    const nota = notas.find((x) => String(x.invoice_id) === String(f.id))!;
    try {
      if (!f.pdf_path) {
        f.pdf_path = await pdfDeFacturaDeRecibo(db, h, f, reciboDeNotaExtra(nota, pagos.find((p) => String(p.extra_nota_id) === String(nota.id))?.metodo as string | undefined));
        out.pdfs++;
      }
      if (!f.sent_at && !intentadas.has(String(f.id))) {
        const deVerdad = await cuentaPuedeSalir(db, String(f.account_id));
        if (deVerdad && !empresaEnLista(h.notas?.real, empresa)) {
          out.sinEnviar.push(`La ${f.number_text} (nota extra ${nota.numero}) no se ha mandado: las facturas de las notas de cargo de esta empresa aún no salen solas (las abre Julio). Se puede mandar desde «Enviar las facturas».`);
          continue;
        }
        if (!h.notas) { out.sinEnviar.push(`La ${f.number_text} (nota extra ${nota.numero}) no se ha mandado: falta el envío de las facturas de las notas.`); continue; }
        const e = await h.notas.enviar(String(f.id));
        if (e.enviado) out.enviadas++; else out.sinEnviar.push(e.texto);
      }
    } catch (e) {
      out.fallos.push(`${f.number_text}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return out;
}
