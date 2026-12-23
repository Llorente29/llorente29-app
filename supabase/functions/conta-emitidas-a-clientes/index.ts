// supabase/functions/conta-emitidas-a-clientes/index.ts
//
// EMC1 · Las facturas que emite el despacho, a los gastos de cada cliente, con su PDF. La despierta la base cada diez minutos y solo si falta alguna
// (conta_emitidas_a_clientes_despertar). Copia el PDF de conta-documentos a receipt-uploads y lo apunta (conta_emitida_a_cliente_apuntar): queda en
// Compras, «Por revisar». NO manda correos, no hace asientos y no escribe en ERP10.
// Sin sesión: verify_jwt = false (config.toml) y la cabecera x-cron-secret tiene que ser CRON_SECRET, como los demás vigías.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { pasadaEmitidas, type EmitidaPorPasar } from "../_shared/emitidasAClientes.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const secreto = Deno.env.get("CRON_SECRET") ?? "";
  if (!secreto || (req.headers.get("x-cron-secret") ?? "") !== secreto) return json({ error: "no autorizado" }, 401);
  const srv = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    const r = await pasadaEmitidas({
      pendientes: async (limite) => {
        const { data, error } = await srv.rpc("conta_emitidas_a_clientes_pendientes", { p_limite: limite });
        if (error) throw new Error(`no se han podido leer las que faltan: ${error.message}`);
        return (data ?? []) as EmitidaPorPasar[];
      },
      leer: async (ruta) => {
        const { data, error } = await srv.storage.from("conta-documentos").download(ruta);
        if (error || !data) throw new Error("no se ha podido leer el PDF de la factura");
        return new Uint8Array(await data.arrayBuffer());
      },
      copiar: async (ruta, pdf) => {
        const { error } = await srv.storage.from("receipt-uploads").upload(ruta, new Blob([pdf as BlobPart], { type: "application/pdf" }), { contentType: "application/pdf", upsert: true });
        if (error) throw new Error(`no se ha podido copiar el PDF (${error.message})`);
      },
      sha256: async (b) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource))].map((x) => x.toString(16).padStart(2, "0")).join(""),
      apuntar: async (f, x) => {
        const { data, error } = await srv.rpc("conta_emitida_a_cliente_apuntar", {
          p_emitida: f.emitida_id, p_company: f.company_id, p_ruta: f.destino, p_bytes: "bytes" in x ? x.bytes : null, p_fallo: "fallo" in x ? x.fallo : null,
        });
        if (error) throw new Error(error.message);
        return String(data);
      },
      ahora: () => Date.now(),
    });
    console.log(`conta-emitidas-a-clientes · ${JSON.stringify(r)}`);
    return json(r);
  } catch (e) {
    console.error(`conta-emitidas-a-clientes · ${e instanceof Error ? e.message : String(e)}`);
    return json({ error: "no se han podido pasar las facturas a sus clientes" }, 500);
  }
});
