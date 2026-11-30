// supabase/functions/conta-recobro-avisar/index.ts
//
// R24 · paso 3 · Manda UN aviso de recobro (correo con el enlace de pago) a un cliente con un recibo devuelto, ya
// confirmado por una persona en la pantalla: «Enviar los N avisos» (la pantalla llama una vez por aviso, para ir diciendo
// cómo va) o «Reclamar» para uno. Con la sesión de quien confirma.
//
//   · LA PUERTA ES LA BASE: conta_recobro_aviso_empezar se llama CON EL JWT DE QUIEN CONFIRMA. Con «Reclamar solo»
//     apagado (así nace), sin el TPV de la empresa, sin correo en la ficha, parado, con los avisos ya agotados o con otro
//     hoy, dice que no, no apunta nada y aquí no se toca el proveedor. El correo de destino lo pone la base.
//   · Después, como el envío de facturas del R23i (#889): la puerta de las demos, el freno «recobro_aviso» de
//     CORREO_MARCA_ABIERTOS (cerrado hasta que Julio lo abra), el remitente de Sumied y Resend (RESEND_API_KEY).
//   · El enlace es la página de pago de Sumied (pagar.html?r=<token>), con el origen comprobado; el pago va por el TPV
//     del banco (conta-pago). Aquí no se habla con el banco.
//   · Todo queda en el registro del aviso (conta_recobro_aviso) y en el historial del recibo.
//
// Contesta siempre 200 con { enviado, texto } en palabras (regla 8), salvo sesión (401) o datos que faltan (400).
// verify_jwt = true (config.toml). WhatsApp: no existe en Sumied; solo correo.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { MARCAS } from "../_shared/marcas.ts";
import { cerrojoMarca } from "../send-email/marca.ts";
import { remitenteFactura } from "../_shared/facturaVentaCorreo.ts";
import { origenFirma } from "../_shared/cobroCorreos.ts";
import { enviarAvisoRecobro, PLANTILLA_RECOBRO, type CorreoAlProveedor, type Empezado } from "../_shared/cobros/recobroEnviar.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DOMINIOS = Object.values(MARCAS).flatMap((m) => m.dominios);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function aResend(clave: string, c: CorreoAlProveedor, idempotencia: string): Promise<{ ok: true; id: string } | { ok: false; porque: string }> {
  for (let intento = 0; intento < 2; intento++) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json", "Idempotency-Key": idempotencia },
      body: JSON.stringify(c),
    });
    const cuerpo = await res.json().catch(() => null) as { id?: string; message?: string } | null;
    if (res.ok && cuerpo?.id) return { ok: true, id: cuerpo.id };
    if (res.status === 429 && intento === 0) { await espera(1200); continue; }
    console.error(`conta-recobro-avisar · Resend ${res.status}`);
    return { ok: false, porque: res.status === 429 ? "demasiados envíos seguidos; inténtalo en un momento" : (cuerpo?.message ?? `HTTP ${res.status}`) };
  }
  return { ok: false, porque: "demasiados envíos seguidos; inténtalo en un momento" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);

  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let recibo = "", aMano = false, quien: string | null = null, origen: unknown = null;
  try {
    const b = await req.json() as { recibo?: unknown; a_mano?: unknown; quien?: unknown; origen?: unknown };
    recibo = typeof b.recibo === "string" ? b.recibo : "";
    aMano = b.a_mano === true;
    quien = typeof b.quien === "string" ? b.quien.slice(0, 120) : null;
    origen = b.origen;
  } catch { /* vacío */ }
  if (!/^[0-9a-f-]{36}$/i.test(recibo)) return json({ enviado: false, texto: "No se ha enviado: falta el recibo." }, 400);

  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const clave = Deno.env.get("RESEND_API_KEY");
  const base = origenFirma(origen, DOMINIOS);
  const r = await enviarAvisoRecobro({
    empezar: async (id, mano, q) => {
      const { data, error } = await sb.rpc("conta_recobro_aviso_empezar", { p_recibo: id, p_a_mano: mano, p_quien_nombre: q });
      if (error) return { ok: false, porque: error.message };
      return { ok: true, e: data as Empezado };
    },
    apuntar: async (aviso, ok, proveedorId, motivo, remitente, asunto) => {
      const { error } = await srv.rpc("conta_recobro_aviso_resultado", { p_aviso: aviso, p_ok: ok, p_proveedor_id: proveedorId, p_motivo: motivo, p_remitente: remitente, p_asunto: asunto });
      if (error) console.error(`conta-recobro-avisar · apuntar ${aviso} · ${error.code ?? ""} ${error.message}`);
    },
    esDeVerdad: (accountId) => cuentaPuedeSalir(srv, accountId),
    frenoAbierto: (para) => cerrojoMarca(MARCAS.sumied, PLANTILLA_RECOBRO, para, Deno.env.get("CORREO_MARCA_ABIERTOS")).abierto,
    enlace: (token) => `${base}/pagar.html?r=${token}`,
    remitente: (empresa) => remitenteFactura(empresa),
    mandar: async (c, aviso) => clave ? await aResend(clave, c, `r24c-${aviso}`) : { ok: false, porque: "el servicio de correo no está configurado" },
    buzonDePruebas: Deno.env.get("CORREO_BUZON_PRUEBAS") ?? null,
  }, recibo, aMano, quien);
  return json(r);
});
