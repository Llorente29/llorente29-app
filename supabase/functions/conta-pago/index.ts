// supabase/functions/conta-pago/index.ts
//
// PC01 · Entrega 4 · EL ENLACE DE PAGO: de la página pagar.html?t=… (sin
// cuenta) a la página de pago de Stripe, con tarjeta y Bizum.
//
// S01 · PR 1 · O a la del TPV del banco (Redsys), si la empresa cobra por ahí
// (conta_enlace_pago_datos dice el proveedor): se pide un número de pedido
// nuevo, se firman los parámetros con la clave del comercio (que se lee de la
// caja fuerte y no sale de aquí) y la página manda al cliente con un
// formulario. El cobro lo apunta el aviso del banco (conta-redsys-aviso).
// En pruebas, contra sis-t; de verdad, solo las empresas que Julio pase a real
// (REDSYS_COBRO_REAL). Sin eso, y fuera de un entorno de pruebas
// (REDSYS_PRUEBAS=si), no se cobra.
//
//   · con el token del enlace y nada más (verify_jwt = false): lee la factura,
//     lo pendiente y la cuenta de Stripe de la empresa (conta_enlace_pago_datos);
//   · crea la sesión de pago en la cuenta del restaurante (cargo directo,
//     cabecera Stripe-Account) pidiendo los métodos DE FORMA EXPLÍCITA:
//     tarjeta y, si está activo, Bizum (nunca los automáticos: Bizum no sale
//     en ellos, lo dijo la sonda);
//   · guarda la sesión; el cobro lo apunta el aviso de Stripe
//     (conta-stripe-webhook) cuando Stripe lo confirma, no la vuelta del cliente.
//   · En producción, con la clave real, solo cobra una empresa que Julio haya
//     pasado a real (STRIPE_COBRO_REAL).
//
// R24 · paso 3 · Y el enlace de RECOBRO de un recibo devuelto ({ recobro: token }, pagar.html?r=…): siempre por el TPV
// del banco (Redsys), por lo devuelto más el recargo 0018 (2,00 €), con las mismas puertas (demo, REDSYS_COBRO_REAL o
// REDSYS_PRUEBAS). El aviso del banco solo deja el enlace en «el banco dice que ha pagado»: pagado, con el dinero.
//
// Contesta 200 con { url } o { ok: false, texto } en palabras.

import { cuentaPuedeSalir, EN_LA_DEMO } from "../_shared/puerta.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { MARCAS } from "../_shared/marcas.ts";
import { origenFirma } from "../_shared/cobroCorreos.ts";
import { centimos, clavePrueba, errorStripe, v1 } from "../_shared/stripeSumied.ts";
import { empresaEnReal, formularioPago } from "../_shared/redsysSumied.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DOMINIOS = Object.values(MARCAS).flatMap((m) => m.dominios);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  let token = "", origen: unknown = null, recobro = "";
  try {
    const b = await req.json() as Record<string, unknown>;
    token = typeof b.token === "string" ? b.token : "";
    recobro = typeof b.recobro === "string" ? b.recobro : "";
    origen = b.origen;
  } catch { /* vacío */ }
  if (recobro) return json(await pagarRecobro(recobro, origen));
  if (!/^[0-9a-f]{64}$/.test(token)) return json({ ok: false, texto: "Este enlace no está completo. Ábrelo otra vez desde el correo." }, 400);

  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data } = await srv.rpc("conta_enlace_pago_datos", { p_token: token });
  const d = data as Record<string, unknown> | null;
  if (!d) return json({ ok: false, texto: "Este enlace no existe. Ábrelo otra vez desde el correo." });
  if (d.estado === "pagado") return json({ ok: false, texto: "Esta factura ya está pagada. Gracias." });
  if (d.estado !== "abierto") return json({ ok: false, texto: "Este enlace ya no vale. Pide otro a quien te lo mandó." });
  const pendiente = Number(d.pendiente ?? 0);
  if (!(pendiente >= 0.5)) return json({ ok: false, texto: "Esta factura no tiene nada pendiente de pagar." });

  // DM1 · PR 2a · La puerta: la factura de una empresa de demo no se cobra de verdad (ni Stripe ni el banco).
  {
    const { data: co } = await srv.from("company").select("account_id").eq("id", String(d.empresa_id ?? "")).maybeSingle();
    if (!(await cuentaPuedeSalir(srv, (co as { account_id?: string } | null)?.account_id ?? null))) {
      return json({ ok: false, demo: true, texto: `${EN_LA_DEMO} ${d.empresa} es una empresa de demostración: aquí no se cobra nada.` });
    }
  }

  // S01 · Con el TPV del banco (Redsys).
  if (d.proveedor === "redsys") {
    const empresaId = String(d.empresa_id ?? "");
    const real = empresaEnReal(Deno.env.get("REDSYS_COBRO_REAL"), empresaId);
    const pruebas = (Deno.env.get("REDSYS_PRUEBAS") ?? "").trim().toLowerCase() === "si";
    if (!real && !pruebas) return json({ ok: false, texto: `${d.empresa} aún no cobra con tarjeta por aquí. Pregúntale cómo pagar.` });
    const { data: tpv } = await srv.rpc("conta_cobro_redsys_datos", { p_company: empresaId });
    const t = tpv as { comercio?: string; terminal?: string; clave?: string | null; bizum?: boolean } | null;
    if (!t?.comercio || !t.clave) return json({ ok: false, texto: `${d.empresa} aún no puede cobrar con tarjeta. Pregúntale cómo pagar.` });
    const { data: pedido, error: ep } = await srv.rpc("conta_enlace_pago_pedido", { p_token: token, p_importe: pendiente });
    if (ep || typeof pedido !== "string") {
      console.error(`conta-pago · ${d.enlace} · pedido: ${ep?.message ?? "sin número"}`);
      return json({ ok: false, texto: "No se ha podido abrir el pago. Inténtalo de nuevo en un momento." });
    }
    const vuelta = `${origenFirma(origen, DOMINIOS)}/pagar.html?t=${token}`;
    const f = await formularioPago(t.clave, {
      comercio: t.comercio, terminal: String(t.terminal ?? "1"), pedido, euros: pendiente,
      descripcion: `Factura ${d.factura} de ${d.empresa}`, titular: String(d.empresa ?? ""),
      aviso: `${SUPABASE_URL}/functions/v1/conta-redsys-aviso`, vuelta: `${vuelta}&vuelta=ok`, otraVez: `${vuelta}&vuelta=no`, bizum: t.bizum === true,
    }, real);
    return json({ ok: true, redsys: f });
  }

  if (d.proveedor !== "stripe" || !d.stripe || d.tarjeta !== "activo") return json({ ok: false, texto: `${d.empresa} aún no puede cobrar con tarjeta. Pregúntale cómo pagar.` });

  const clave = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
  if (!clave) return json({ ok: false, texto: "El pago con tarjeta no está disponible ahora mismo." });
  const reales = (Deno.env.get("STRIPE_COBRO_REAL") ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  const empresaId = String(d.empresa_id ?? "");
  if (!clavePrueba(clave) && (d.modo !== "real" && !reales.includes(empresaId.toLowerCase()))) {
    return json({ ok: false, texto: `${d.empresa} aún no cobra con tarjeta por aquí. Pregúntale cómo pagar.` });
  }

  const base = `${origenFirma(origen, DOMINIOS)}/pagar.html?t=${token}`;
  const campos: Record<string, string> = {
    mode: "payment",
    locale: "es",
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": String(centimos(pendiente)),
    "line_items[0][price_data][product_data][name]": `Factura ${d.factura} de ${d.empresa}`.slice(0, 250),
    "line_items[0][quantity]": "1",
    "payment_method_types[0]": "card",
    success_url: `${base}&vuelta=ok`,
    cancel_url: `${base}&vuelta=no`,
    "metadata[enlace]": String(d.enlace),
    "metadata[factura]": String(d.factura_id),
    "payment_intent_data[metadata][enlace]": String(d.enlace),
    "payment_intent_data[metadata][factura]": String(d.factura_id),
  };
  if (d.bizum === "activo") campos["payment_method_types[1]"] = "bizum";
  if (typeof d.correo === "string" && d.correo) campos.customer_email = d.correo;
  const s = await v1(clave, "POST", "/v1/checkout/sessions", campos, String(d.stripe));
  if (!s.ok || !s.datos?.url) {
    console.error(`conta-pago · ${d.enlace} · Stripe ${s.status}`);
    return json({ ok: false, texto: `No se ha podido abrir el pago: ${errorStripe(s)}` });
  }
  await srv.rpc("conta_enlace_pago_sesion", { p_token: token, p_sesion: String(s.datos.id) });
  return json({ ok: true, url: String(s.datos.url) });
});

// R24 · paso 3 · El enlace de recobro: solo por el TPV del banco.
async function pagarRecobro(token: string, origen: unknown): Promise<Record<string, unknown>> {
  if (!/^[0-9a-f]{64}$/.test(token)) return { ok: false, texto: "Este enlace no está completo. Ábrelo otra vez desde el correo." };
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data } = await srv.rpc("conta_recobro_enlace_datos", { p_token: token });
  const d = data as Record<string, unknown> | null;
  if (!d) return { ok: false, texto: "Este enlace no existe. Ábrelo otra vez desde el correo." };
  if (d.estado === "pagado" || d.estado === "banco_dice_pagado") return { ok: false, texto: "Este recibo ya está pagado. Gracias." };
  if (d.estado !== "abierto" || d.recibo_estado === "pagado" || d.recibo_estado === "incobrable") return { ok: false, texto: "Este enlace ya no vale. Pide otro a quien te lo mandó." };
  const total = Number(d.total ?? 0);
  if (!(total >= 0.5)) return { ok: false, texto: "Este recibo no tiene nada pendiente de pagar." };
  const empresaId = String(d.empresa_id ?? "");
  const { data: co } = await srv.from("company").select("account_id").eq("id", empresaId).maybeSingle();
  if (!(await cuentaPuedeSalir(srv, (co as { account_id?: string } | null)?.account_id ?? null))) {
    return { ok: false, demo: true, texto: `${EN_LA_DEMO} ${d.empresa} es una empresa de demostración: aquí no se cobra nada.` };
  }
  if (d.proveedor !== "redsys") return { ok: false, texto: `${d.empresa} aún no puede cobrar con tarjeta. Pregúntale cómo pagar.` };
  const real = empresaEnReal(Deno.env.get("REDSYS_COBRO_REAL"), empresaId);
  const pruebas = (Deno.env.get("REDSYS_PRUEBAS") ?? "").trim().toLowerCase() === "si";
  if (!real && !pruebas) return { ok: false, texto: `${d.empresa} aún no cobra con tarjeta por aquí. Pregúntale cómo pagar.` };
  const { data: tpv } = await srv.rpc("conta_cobro_redsys_datos", { p_company: empresaId });
  const t = tpv as { comercio?: string; terminal?: string; clave?: string | null; bizum?: boolean } | null;
  if (!t?.comercio || !t.clave) return { ok: false, texto: `${d.empresa} aún no puede cobrar con tarjeta. Pregúntale cómo pagar.` };
  const { data: pedido, error: ep } = await srv.rpc("conta_recobro_enlace_pedido", { p_token: token, p_importe_cent: Math.round(total * 100) });
  if (ep || typeof pedido !== "string") {
    console.error(`conta-pago · recobro ${d.enlace} · pedido: ${ep?.message ?? "sin número"}`);
    return { ok: false, texto: "No se ha podido abrir el pago. Inténtalo de nuevo en un momento." };
  }
  const vuelta = `${origenFirma(origen, DOMINIOS)}/pagar.html?r=${token}`;
  const f = await formularioPago(t.clave, {
    comercio: t.comercio, terminal: String(t.terminal ?? "1"), pedido, euros: total,
    descripcion: `Recibo de ${d.mes} de ${d.empresa}`, titular: String(d.empresa ?? ""),
    aviso: `${SUPABASE_URL}/functions/v1/conta-redsys-aviso`, vuelta: `${vuelta}&vuelta=ok`, otraVez: `${vuelta}&vuelta=no`, bizum: t.bizum === true,
  }, real);
  return { ok: true, redsys: f };
}
