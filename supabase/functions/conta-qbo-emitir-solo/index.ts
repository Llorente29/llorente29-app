// supabase/functions/conta-qbo-emitir-solo/index.ts
//
// QF2b (19/12) · LA VUELTA DIARIA EN SECO de la emisión sola de QBO (qbo_enero/QF2_diseno.md). NO EMITE NI ENVÍA NADA, ni siquiera con las
// llaves de conta_qbo_solo encendidas (eso es QF2c). Cada día a las 9:00 de Madrid (conta_qbo_solo_despertar):
//   1. lee las llaves (conta_qbo_solo, apagadas de serie);
//   2. si hay una emisión del mes en marcha (alguien en pantalla), no hace nada y lo dice;
//   3. arma el lote con lo YA apuntado, con el MISMO armado que la pantalla (_shared/factura/loteQbo.ts: armarYLoteDelMes);
//   4. cruza con el control de QF1 (conta-qbo-listo-facturar) y deja UN aviso interno a Julio: «Habría emitido N, X €; quedan M con su motivo».
// Nunca escribe en tablas de cobro ni de facturas; no apunta el mes (apuntarMesF3 escribe). Un aviso interno, nunca a clientes.
//   · { company_id, mes?, noche?: true } con x-cron-secret: lo de la noche (con aviso).
//   · { company_id, mes? } con la sesión de un administrador o encargado: lo mismo SIN aviso, devuelve el parte (para mirarlo a mano).
// verify_jwt = false (el secreto del cron o la sesión se comprueban aquí).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cargarBanco } from "../_shared/f3/cargarBanco.ts";
import type { ItemListo, ResumenListo } from "../_shared/f3/listoFacturar.ts";
import { leerElLote, loteDelMes, type LoteDelMes } from "../_shared/factura/loteQbo.ts";
import { parteDelLote } from "../_shared/factura/parteSolo.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
type Fila = Record<string, unknown>;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  let b: Fila = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const companyId = typeof b.company_id === "string" && /^[0-9a-f-]{36}$/i.test(b.company_id) ? b.company_id : "";
  if (!companyId) return json({ error: "falta company_id" }, 400);
  const mesPedido = typeof b.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.mes) ? b.mes : "";
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const secreto = Deno.env.get("CRON_SECRET") ?? "";
  const deCron = !!secreto && (req.headers.get("x-cron-secret") ?? "") === secreto;
  if (!deCron) {
    const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return json({ error: "no autenticado" }, 401);
    const { data: suya } = await sb.from("company").select("id, account_id").eq("id", companyId).maybeSingle();
    if (!suya) return json({ error: "Esa sociedad no es de tu cuenta." }, 403);
    const { data: puede } = await sb.rpc("current_user_is_admin_or_manager_of", { p_account_id: suya.account_id });
    if (puede !== true) return json({ error: "Solo un administrador o un encargado de la cuenta ve este parte." }, 403);
  }
  const { data: co } = await srv.from("company").select("id, account_id, trade_name, legal_name").eq("id", companyId).maybeSingle();
  if (!co) return json({ error: "Esa sociedad no existe." }, 404);
  const noche = Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
  // Antes del 1/01 el mes que se prepara es enero de 2027; después, el mes en curso.
  const mes = mesPedido || (noche < "2027-01-01" ? "2027-01" : noche.slice(0, 7));
  const nombre = String(co.trade_name ?? co.legal_name ?? "la empresa");
  const fallos: string[] = [];
  try {
    const { data: llaves, error: el } = await srv.from("conta_qbo_solo").select("emitir, enviar").eq("company_id", companyId).maybeSingle();
    if (el) throw new Error(`no se han podido leer las llaves: ${el.message}`);
    const emitir = llaves?.emitir === true, enviar = llaves?.enviar === true;

    const { data: enMarcha, error: em } = await srv.from("conta_qbo_emision").select("id").eq("company_id", companyId).eq("mes", mes).eq("estado", "pedido").limit(1);
    if (em) throw new Error(`no se ha podido mirar si hay una emisión en marcha: ${em.message}`);
    const trabajoEnMarcha = (enMarcha ?? []).length > 0;

    let lote: LoteDelMes | null = null;
    if (!trabajoEnMarcha) {
      try {
        const l = await leerElLote(srv, (m) => cargarBanco(srv, companyId, co.account_id, m), { cuenta: co.account_id, empresa: companyId, mes, deServidor: true });
        if (l.bancoFallo) fallos.push(`no he podido leer el banco del mes (${l.bancoFallo})`);
        lote = loteDelMes(l, { empresa: companyId, mes });
        if (!lote) fallos.push("faltaba algo por leer para armar el lote");
      } catch (e) { fallos.push(`no he podido armar el lote: ${e instanceof Error ? e.message : String(e)}`); }
    }

    let control: ResumenListo | null = null;
    let items: ItemListo[] = [];
    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/conta-qbo-listo-facturar`, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-secret": secreto }, body: JSON.stringify({ company_id: companyId, mes }) });
      const j = await r.json();
      if (!r.ok || !j?.resumen) throw new Error(String(j?.error ?? r.status));
      control = j.resumen as ResumenListo;
      items = (j.items ?? []) as ItemListo[];
    } catch (e) { fallos.push(`no he podido leer el control de QF1: ${e instanceof Error ? e.message : String(e)}`); }

    const parte = parteDelLote({ empresa: nombre, mes, emitir, enviar, lote, control, items, trabajoEnMarcha, fallos });
    if (deCron && b.noche === true) {
      await srv.rpc("encolar_alerta", { p_kind: "qbo_emitir_solo_parte", p_subject: parte.asunto, p_message: parte.mensaje, p_debounce_kind: `qbo_emitir_solo_parte-${companyId}-${noche}`,
        p_debounce_window: "20 hours", p_account_id: null, p_location_id: null, p_brand_id: null, p_severity: fallos.length ? "critico" : "aviso" });
    }
    return json({ ok: true, mes, emitir, enviar, parte });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // De noche nadie mira la respuesta (net.http_post no espera): un fallo deja su aviso interno.
    if (deCron && b.noche === true) {
      await srv.rpc("encolar_alerta", { p_kind: "qbo_emitir_solo_parte", p_subject: `Parte de la emisión sola de ${nombre} (${mes}): ha fallado la vuelta`, p_message: `La vuelta en seco de hoy ha fallado: ${msg}\n\nNo ha salido ni se ha emitido nada.`,
        p_debounce_kind: `qbo_emitir_solo_fallo-${companyId}-${noche}`, p_debounce_window: "20 hours", p_account_id: null, p_location_id: null, p_brand_id: null, p_severity: "critico" }).catch(() => undefined);
    }
    return json({ error: msg }, 500);
  }
});
