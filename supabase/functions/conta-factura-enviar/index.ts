// supabase/functions/conta-factura-enviar/index.ts
//
// R23i · «Enviar las facturas»: manda UNA factura emitida a su cliente, con el PDF guardado al emitir. La llama la pantalla
// «Enviar las facturas» (una vez por factura, para ir diciendo cómo va), con la sesión de quien pulsa.
//
//   · LA PUERTA ES LA BASE: conta_envio_factura_empezar se llama CON EL JWT DE QUIEN PULSA. Con «Envío de facturas a
//     clientes» apagado en la empresa (así nace), sin permiso, sin PDF, sin correo en la ficha o ya enviada (sin
//     «Reenviar»), dice que no, no apunta nada y aquí no se toca el proveedor. El correo de destino lo pone la base (el de
//     la ficha del cliente): lo que mande la pantalla no cuenta.
//   · Después, lo de siempre de las facturas de venta (_shared/facturaQboEnviar.ts): la puerta de las demos (solo al
//     buzón de pruebas), el freno «factura_venta» de CORREO_MARCA_ABIERTOS (cerrado hasta que Julio lo abra), el remitente
//     (el de Sumied o uno de un dominio de CORREO_DOMINIOS_VERIFICADOS) y el correo por Resend (RESEND_API_KEY).
//   · R23s · Por dónde sale lo dice la base (`via`): el Gmail de la empresa (users.messages.send, con el permiso de
//     Google del Vault; si Google ya no lo acepta, la conexión queda «volver a conectar») o el servicio de correo de Sumied.
//   · Todo queda en el registro del envío (conta_factura_envio) y en el historial de la factura.
//
// Contesta siempre 200 con { enviado, texto } en palabras (regla 8), salvo sesión (401) o datos que faltan (400).
// verify_jwt = true (config.toml).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { enviarFacturaQbo, type Empezado } from "../_shared/facturaQboEnviar.ts";
import { piezasDeEnvio } from "../_shared/facturaEnvioPiezas.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);

  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let factura = "", reenvio = false, quien: string | null = null;
  try {
    const b = await req.json() as { factura?: unknown; reenvio?: unknown; quien?: unknown };
    factura = typeof b.factura === "string" ? b.factura : "";
    reenvio = b.reenvio === true;
    quien = typeof b.quien === "string" ? b.quien.slice(0, 120) : null;
  } catch { /* vacío */ }
  if (!/^[0-9a-f-]{36}$/i.test(factura)) return json({ enviado: false, texto: "No se ha enviado: falta la factura." }, 400);

  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  // Las piezas de siempre (_shared/facturaEnvioPiezas.ts); el envío lo empieza la base CON LA SESIÓN DE QUIEN PULSA.
  const r = await enviarFacturaQbo(piezasDeEnvio(srv, async (id, re, q) => {
    const { data, error } = await sb.rpc("conta_envio_factura_empezar", { p_invoice: id, p_reenvio: re, p_quien_nombre: q });
    if (error) return { ok: false, porque: error.message };
    return { ok: true, e: data as Empezado };
  }), factura, reenvio, quien);
  return json(r);
});
