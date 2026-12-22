// supabase/functions/conta-erp10-pdf/index.ts
//
// ALT4b · Lo traído de ERP10 entra con su PDF (Julio, 19/12). La despierta, cada minuto y solo si hay algo,
// conta_estimacion_erp10_pdf_despertar (cron conta-erp10-pdf-despertar, con el cron_secret del Vault). Baja por tandas el PDF de cada
// emitida y recibida de estimación traída de ERP10 (getfile, SOLO LECTURA) y lo guarda en conta-documentos; ERP10 sin PDF = «sin_pdf»;
// un fallo se reintenta con espera. Nunca se sube nada a ERP10 (escribir: false).
//
// Sin sesión: verify_jwt = false (config.toml) y la cabecera x-cron-secret tiene que ser CRON_SECRET, como conta-recibida-pdf.
// Contesta recuentos; en el registro, solo recuentos.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { clienteErp10 } from "../_shared/erp10Despacho.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { pasadaPdfErp10, type DocPdf, type PuertoPdfErp10 } from "../_shared/erp10PdfCola.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DOCUMENTOS = "conta-documentos";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  if (!esperado || (req.headers.get("x-cron-secret") ?? "") !== esperado) return json({ error: "no autorizado" }, 401);

  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  // Un cliente de ERP10 por empresa y pasada (entra una vez y reutiliza el token).
  const clientes = new Map<string, Awaited<ReturnType<typeof clienteErp10>> | "no">();
  const clienteDe = async (d: DocPdf) => {
    const k = d.companyId;
    if (!clientes.has(k)) {
      try {
        const sale = await cuentaPuedeSalir(srv, d.accountId);
        clientes.set(k, sale ? ((await clienteErp10(srv, d.accountId, d.companyId, { escribir: false })) ?? "no") : "no");
      } catch (e) { console.error(`conta-erp10-pdf · empresa sin cliente de ERP10 (${String((e as Error).message).slice(0, 80)})`); clientes.set(k, "no"); }
    }
    const c = clientes.get(k);
    return c && c !== "no" ? c : null;
  };

  const puerto: PuertoPdfErp10 = {
    async reclamar(limite) {
      const { data, error } = await srv.rpc("conta_estimacion_erp10_pdf_reclamar", { p_limite: limite });
      if (error) throw new Error(error.message);
      return ((data ?? []) as { company_id: string; account_id: string; libro: "emitida" | "recibida"; ejercicio: number; actividad: number; numero: number }[])
        .map((f): DocPdf => ({ companyId: f.company_id, accountId: f.account_id, libro: f.libro, ejercicio: f.ejercicio, actividad: f.actividad, numero: f.numero }));
    },
    async bajar(d) {
      const c = await clienteDe(d);
      if (!c) return null;
      const empresa = Number(String(c.conexion.codEmpresa).replace(/\D/g, ""));
      if (d.libro === "recibida" && !(empresa > 0)) return null;
      return await c.cliente.bajarPdfEstimacion(d.libro, { ejercicio: d.ejercicio, actividad: d.actividad, numero: d.numero, empresa });
    },
    async subir(ruta, pdf) {
      const { error } = await srv.storage.from(DOCUMENTOS).upload(ruta, new Blob([pdf], { type: "application/pdf" }), { contentType: "application/pdf", upsert: true });
      if (error) throw new Error(`no se ha podido guardar el PDF (${error.message})`);
    },
    async sha256(b) {
      const h = new Uint8Array(await crypto.subtle.digest("SHA-256", b));
      return Array.from(h).map((x) => x.toString(16).padStart(2, "0")).join("");
    },
    async apuntar(d, estado, x) {
      const { error } = await srv.rpc("conta_estimacion_erp10_pdf_apuntar", {
        p_company: d.companyId, p_libro: d.libro, p_ejercicio: d.ejercicio, p_actividad: d.actividad, p_numero: d.numero,
        p_estado: estado, p_ruta: x.ruta ?? null, p_sha256: x.sha256 ?? null, p_bytes: x.bytes ?? null, p_motivo: x.motivo ?? null,
      });
      if (error) throw new Error(error.message);
    },
    ahora: () => Date.now(),
  };

  try {
    const r = await pasadaPdfErp10(puerto);
    console.log(`conta-erp10-pdf · reclamados ${r.reclamados}, guardados ${r.guardados}, sin PDF ${r.sin_pdf}, fallos ${r.fallos}${r.cortado ? ", cortada por tiempo" : ""}`);
    return json(r);
  } catch (e) {
    console.error(`conta-erp10-pdf · ${String((e as Error).message).slice(0, 120)}`);
    return json({ error: "la pasada no ha podido empezar" }, 500);
  }
});
