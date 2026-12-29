// supabase/functions/conta-factura-pdf-falta/index.ts
//
// EL PDF QUE FALTA. La despierta la base cada diez minutos y solo si hay alguna (conta_facturas_sin_pdf_despertar): facturas emitidas en
// Sumied que esperan a su PDF para pasar a ERP10 y a las que nadie se lo ha hecho en 10 minutos (en dos horas, las de
// «Facturar el mes»). Hace el PDF con el modelo de la empresa, lo guarda con la factura, y la salida
// sola a ERP10 la coge en su pasada siguiente. NO envía nada a nadie.
// Sin sesión: verify_jwt = false (config.toml) y la cabecera x-cron-secret tiene que ser CRON_SECRET, como los demás vigías.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { jsPDF } from "npm:jspdf@4.2.1";
import { emisorQbo } from "../_shared/factura/emisorQbo.ts";
import { logoLigero } from "../_shared/factura/logoLigero.ts";
import { hacerLosQueFaltan, type EmitidaSinPdf, type FacturaSinPdf } from "../_shared/factura/pdfQueFalta.ts";
import { facturaQboPdf, type DatosFacturaQbo } from "../_shared/facturaQboPdf.ts";

/** Se leen de sobra: una que no se puede hacer no tapa a las demás. */
const SE_LEEN = 20;
/** Por pasada, hechos: la función tiene 2 s de CPU y cada PDF comprime el logo. Lo que quede, en la siguiente (a los diez minutos). */
const POR_PASADA = 3;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const secreto = Deno.env.get("CRON_SECRET") ?? "";
  if (!secreto || (req.headers.get("x-cron-secret") ?? "") !== secreto) return json({ error: "no autorizado" }, 401);
  const srv = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    const r = await hacerLosQueFaltan({
      pendientes: async () => {
        const { data, error } = await srv.rpc("conta_facturas_sin_pdf", { p_limite: SE_LEEN });
        if (error) throw new Error(`no se han podido leer las facturas sin PDF: ${error.message}`);
        return (data ?? []) as { id: string; account_id: string; company_id: string; factura: FacturaSinPdf | EmitidaSinPdf }[];
      },
      emisor: async (companyId) => {
        const { data, error } = await srv.from("company").select("legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, email, phone, logo_path")
          .eq("id", companyId).maybeSingle();
        if (error || !data) throw new Error("no se han podido leer los datos de la empresa");
        return emisorQbo(data, await logo(data.logo_path));
      },
      pintar: (d) => facturaQboPdf(jsPDF, d),
      guardar: async (accountId, id, pdf) => {
        const h = new Uint8Array(await crypto.subtle.digest("SHA-256", pdf as BufferSource));
        const sha = [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
        const ruta = `${accountId}/ventas/${id}/${sha.slice(0, 16)}.pdf`;
        const sub = await srv.storage.from("conta-documentos").upload(ruta, new Blob([pdf as BlobPart], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
        if (sub.error && !/exists|duplicate/i.test(sub.error.message)) throw new Error(`no se ha podido subir (${sub.error.message})`);
        const { error } = await srv.rpc("conta_venta_pdf_guardar", { p_id: id, p_ruta: ruta, p_sha256: sha, p_bytes: pdf.length });
        if (error) throw new Error(error.message);
      },
    }, POR_PASADA);
    // En el registro y en la respuesta, solo números: un motivo puede llevar el nombre del cliente. La que no entra la avisa la base.
    const x = { hechos: r.hechos, fallos: r.fallos.map((f) => f.numero) };
    console.log(`conta-factura-pdf-falta · ${JSON.stringify(x)}`);
    return json(x);
  } catch (e) {
    console.error(`conta-factura-pdf-falta · ${e instanceof Error ? e.message : String(e)}`);
    return json({ error: "no se han podido hacer los PDF que faltan" }, 500);
  }

  /** El logo de la empresa. Si tiene uno y no se puede leer, no hay PDF: saldría sin él. */
  async function logo(ruta: unknown): Promise<DatosFacturaQbo["emisor"]["logo"]> {
    if (typeof ruta !== "string" || !ruta) return null;
    const { data, error } = await srv.storage.from("company-logos").download(ruta);
    if (error || !data) throw new Error("no se ha podido leer el logo de la empresa");
    const b = new Uint8Array(await data.arrayBuffer());
    const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47, jpg = b[0] === 0xff && b[1] === 0xd8;
    if (!png && !jpg) throw new Error("el logo de la empresa no es PNG ni JPEG: su PDF se hace desde su ficha");
    let bin = "";
    for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return await logoLigero({ base64: btoa(bin), formato: png ? "PNG" as const : "JPEG" as const }, ruta);
  }
});
