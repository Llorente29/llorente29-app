// supabase/functions/conta-qbo-listo-facturar/index.ts
//
// QF1 (19/12) · EL CONTROL «LISTO PARA FACTURAR» de QBO (qbo_enero/QF_especificacion.md). SOLO LEE: no escribe ninguna tabla de cobro ni
// de facturas; lo único que hace fuera de leer es, de noche, dejar UN aviso interno a Julio en la cola de avisos (nunca a clientes).
// La regla es la de siempre (planMandar, _shared/cegidMandar.ts, y la ficha de la base _conta_f3_ficha): _shared/f3/listoFacturar.ts.
//   · { company_id, mes }  con la sesión de quien pulsa (administrador o encargado): la bandeja de Facturar el mes.
//   · { company_id, mes, noche: true } con x-cron-secret (conta_qbo_listo_despertar): lo mismo y, además, el aviso de la noche.
// verify_jwt = false (el secreto del cron o la sesión se comprueban aquí).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { tablaDeEmpresa } from "../_shared/cegidMandar.ts";
import { cargarGc } from "../_shared/f3/cargarGc.ts";
import { listoParaFacturar, resumenListo, type ItemListo } from "../_shared/f3/listoFacturar.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any;
type Fila = Record<string, unknown>;
const finDeMes = (mes: string) => { const [a, m] = mes.split("-").map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };
const eur = (c: number) => new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100) + " €";

async function porTrozos(que: string, ids: readonly string[], q: (t: string[]) => Srv): Promise<Fila[]> {
  const r: Fila[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await q(ids.slice(i, i + 200));
    if (error) throw new Error(`no se han podido leer ${que}: ${error.message}`);
    r.push(...((data ?? []) as Fila[]));
  }
  return r;
}

async function calcular(srv: Srv, companyId: string, mes: string): Promise<ItemListo[]> {
  const tabla = tablaDeEmpresa(companyId);
  // Suscripciones activas con cobro previsto en el mes y todavía sin cobro leído (suscripcion + mes).
  const { data: sub, error: es } = await srv.from("conta_gc_suscripcion").select("gc_id, mandato_gc_id, gc_cliente_id, nombre, proximo_cobro_fecha, proximo_cobro_importe")
    .eq("company_id", companyId).eq("estado", "active").gte("proximo_cobro_fecha", `${mes}-01`).lte("proximo_cobro_fecha", finDeMes(mes));
  if (es) throw new Error(`no se han podido leer las suscripciones: ${es.message}`);
  const subs = (sub ?? []) as Fila[];
  const ya = await porTrozos("los cobros del mes de las suscripciones", subs.map((s) => String(s.gc_id)), (t) => srv.from("conta_gc_cobro").select("suscripcion_gc_id")
    .eq("company_id", companyId).gte("fecha", `${mes}-01`).lte("fecha", finDeMes(mes)).in("suscripcion_gc_id", t));
  const conCobro = new Set(ya.map((x) => String(x.suscripcion_gc_id)));
  const previstas: Fila[] = subs.filter((s) => !conCobro.has(String(s.gc_id)) && Number(s.proximo_cobro_importe) > 0).map((s) => ({
    gc_id: `prev:${s.gc_id}`, estado: "confirmed", fecha: String(s.proximo_cobro_fecha), importe: Number(s.proximo_cobro_importe),
    suscripcion_gc_id: String(s.gc_id), mandato_gc_id: s.mandato_gc_id ?? null, descripcion: null, devuelto_el: null }));

  const gc = await cargarGc(srv, companyId, mes, tabla.retiene, previstas);
  const cobros = gc.cobros;
  // La ficha de la base (NIF, dirección) por ficha numerada: la misma función que usa conta_f3_apuntar al guardar.
  const porFicha = new Map<string, number>();
  for (const c of cobros) if (c.partyId && c.codigoCegid != null) porFicha.set(c.partyId, c.codigoCegid);
  const fichaMotivo = new Map<string, string | null>();
  const fichas = [...porFicha.entries()];
  for (let i = 0; i < fichas.length; i += 25) {
    await Promise.all(fichas.slice(i, i + 25).map(async ([party, codigo]) => {
      const { data, error } = await srv.rpc("_conta_f3_ficha", { p_company: companyId, p_cliente: codigo });
      if (error) throw new Error(`no se ha podido comprobar la ficha ${codigo}: ${error.message}`);
      fichaMotivo.set(party, (data as string | null) ?? null);
    }));
  }
  const correos = await porTrozos("el correo de las fichas", [...porFicha.keys()], (t) => srv.from("customer_fiscal").select("party_id, email").in("party_id", t));
  const conCorreo = new Set(correos.filter((x) => String(x.email ?? "").trim() !== "").map((x) => String(x.party_id)));
  // Los cobros sin ficha cuyo cliente de GoCardless está atado a más de una ficha.
  const sinFicha = cobros.filter((c) => !c.partyId && c.suscripcionId);
  const gcDeSub = new Map(subs.map((s) => [String(s.gc_id), String(s.gc_cliente_id ?? "")]));
  const faltan = sinFicha.map((c) => c.suscripcionId!).filter((id) => !gcDeSub.has(id));
  for (const x of await porTrozos("las suscripciones sin ficha", faltan, (t) => srv.from("conta_gc_suscripcion").select("gc_id, gc_cliente_id").eq("company_id", companyId).in("gc_id", t))) {
    gcDeSub.set(String(x.gc_id), String(x.gc_cliente_id ?? ""));
  }
  const gcClientes = [...new Set(sinFicha.map((c) => gcDeSub.get(c.suscripcionId!) ?? "").filter(Boolean))];
  const cc = await porTrozos("las fichas de «Clientes y cuotas»", gcClientes, (t) => srv.from("conta_cobro_cliente").select("party_id, gc_cliente_id").eq("company_id", companyId).in("gc_cliente_id", t));
  const partes = new Map<string, Set<string>>();
  for (const x of cc) { const k = String(x.gc_cliente_id); partes.set(k, (partes.get(k) ?? new Set()).add(String(x.party_id))); }
  const enDosFichas = new Set(sinFicha.filter((c) => (partes.get(gcDeSub.get(c.suscripcionId!) ?? "")?.size ?? 0) > 1).map((c) => c.gcId));

  return listoParaFacturar({ mes, cobros, tabla, retencionAntes: gc.retencionAntes, aceptadas: gc.aceptadas, fichaMotivo, conCorreo, enDosFichas });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  let b: Fila = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const companyId = typeof b.company_id === "string" && /^[0-9a-f-]{36}$/i.test(b.company_id) ? b.company_id : "";
  const mes = typeof b.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.mes) ? b.mes : "";
  if (!companyId || !mes) return json({ error: "faltan company_id o mes (AAAA-MM)" }, 400);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const secreto = Deno.env.get("CRON_SECRET") ?? "";
  const deCron = !!secreto && (req.headers.get("x-cron-secret") ?? "") === secreto;
  if (!deCron) {
    const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return json({ error: "no autenticado" }, 401);
    const { data: co } = await sb.from("company").select("id, account_id").eq("id", companyId).maybeSingle();
    if (!co) return json({ error: "Esa sociedad no es de tu cuenta." }, 403);
    const { data: puede } = await sb.rpc("current_user_is_admin_or_manager_of", { p_account_id: co.account_id });
    if (puede !== true) return json({ error: "Solo un administrador o un encargado de la cuenta ve este control." }, 403);
  }
  try {
    const items = await calcular(srv, companyId, mes);
    const resumen = resumenListo(items);
    if (deCron && b.noche === true) {
      const noche = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
      const { data: emp } = await srv.from("company").select("trade_name, legal_name").eq("id", companyId).maybeSingle();
      const nombre = String(emp?.trade_name ?? emp?.legal_name ?? "la empresa");
      const bloq = items.filter((i) => !i.entra);
      const cats = Object.entries(resumen.porCategoria).map(([k, n]) => `${k}: ${n}`).join(", ");
      const asunto = resumen.bloqueados > 0 ? `Listo para facturar ${nombre} (${mes}): ${resumen.bloqueados} bloqueos` : `Listo para facturar ${nombre} (${mes}): todo en orden`;
      const msg = `Control nocturno «listo para facturar» de ${nombre} para ${mes} (noche del ${noche}): ${resumen.total} cobros, ${resumen.entran} entrarían solos (${eur(resumen.totalCentEntran)}), ${resumen.bloqueados} no (${eur(resumen.totalCentBloqueados)}).`
        + (bloq.length ? `\n\nBLOQUEOS (${cats}):\n` + bloq.slice(0, 60).map((i) => `- ${i.nombre ?? "sin ficha"} · ${i.concepto ?? ""} · ${eur(i.totalCent)} · ${i.motivo}`).join("\n") + (bloq.length > 60 ? `\n… y ${bloq.length - 60} más` : "") : "")
        + "\n\nLos arreglos están en la bandeja «Listo para facturar» de Facturar el mes. Este correo es interno: no ha salido nada a clientes.";
      await srv.rpc("encolar_alerta", { p_kind: "qbo_listo_facturar", p_subject: asunto, p_message: msg, p_debounce_kind: `qbo_listo_facturar-${companyId}-${noche}`,
        p_debounce_window: "20 hours", p_account_id: null, p_location_id: null, p_brand_id: null, p_severity: "critico" });
    }
    return json({ ok: true, mes, resumen, items });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
