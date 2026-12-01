// supabase/functions/conta-factura-correo-aviso/index.ts
//
// R23i · Los avisos de Resend sobre los correos de las facturas enviadas: entregado (email.delivered), rebotado
// (email.bounced), queja (email.complained) y retrasado (email.delivery_delayed). Cada aviso se apunta en su envío
// (conta_factura_envio, por el id del correo) con conta_envio_factura_aviso: así la pantalla dice «rebotado: <motivo>».
// Un aviso de un correo que no es de una factura se contesta 200 y no hace nada.
//
// verify_jwt = false (config.toml): es un webhook externo; la seguridad la da la firma de svix con
// RESEND_ENVIOS_WEBHOOK_SECRET (otro que el de las nóminas y el de las facturas que llegan). Sin el secreto, 500 y nada.
// Para que funcione: Resend › Webhooks › un endpoint con esta URL y esos cuatro eventos (lo pone Julio).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
// La firma de svix, como en _shared/facturasEntrada.ts (copiada aquí para no arrastrar sus lectores de liquidaciones).
const deB64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
async function comprobarFirma(secreto: string, cab: { id: string | null; timestamp: string | null; firma: string | null }, cuerpo: string, ahoraS: number): Promise<string | null> {
  if (!cab.id || !cab.timestamp || !cab.firma) return "faltan las cabeceras de la firma";
  const t = Number(cab.timestamp);
  if (!Number.isFinite(t) || Math.abs(ahoraS - t) > 300) return "el sello de tiempo no es de ahora";
  const clave = await crypto.subtle.importKey("raw", deB64(secreto.replace(/^whsec_/, "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(`${cab.id}.${cab.timestamp}.${cuerpo}`)));
  let s = ""; for (const b of mac) s += String.fromCharCode(b);
  const esperada = btoa(s);
  const igual = (a: string, b: string) => a.length === b.length && [...a].reduce((d, ch, i) => d | (ch.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
  const dadas = cab.firma.split(" ").map((x) => x.split(",")).filter(([v]) => v === "v1").map(([, f]) => f);
  return dadas.some((f) => igual(f, esperada)) ? null : "la firma no es la de Resend";
}

const TIPOS = new Set(["email.delivered", "email.bounced", "email.complained", "email.delivery_delayed"]);

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const secreto = Deno.env.get("RESEND_ENVIOS_WEBHOOK_SECRET");
  if (!secreto) return json({ error: "falta configurar el secreto del webhook" }, 500);
  const cuerpo = await req.text();
  const mal = await comprobarFirma(secreto, { id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), firma: req.headers.get("svix-signature") },
    cuerpo, Math.floor(Date.now() / 1000));
  if (mal) return json({ error: mal }, 401);

  let ev: { type?: string; data?: { email_id?: string; bounce?: { message?: string; type?: string; subType?: string } } } = {};
  try { ev = JSON.parse(cuerpo); } catch { return json({ error: "no es JSON" }, 400); }
  const tipo = String(ev.type ?? "");
  const id = String(ev.data?.email_id ?? "");
  if (!TIPOS.has(tipo) || !id) return json({ ok: true, apuntado: false });
  const motivo = tipo === "email.bounced" ? [ev.data?.bounce?.message, ev.data?.bounce?.type].filter(Boolean).join(" · ").slice(0, 300) || "rebotado"
    : tipo === "email.complained" ? "el cliente lo ha marcado como correo no deseado" : null;
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data, error } = await srv.rpc("conta_envio_factura_aviso", { p_proveedor_id: id, p_tipo: tipo, p_detalle: { motivo } });
  if (error) { console.error(`conta-factura-correo-aviso · ${error.code ?? ""} ${error.message}`); return json({ error: "no se ha podido apuntar" }, 500); }
  return json({ ok: true, apuntado: data === true });
});
