// supabase/functions/conta-f3-apuntar/index.ts
//
// F3b-1 (Julio, 12/12) · LO DECIDIDO ENTRA SOLO EN LO QUE SE EMITE, sin «Añadir N cobros a las facturas». El ÚNICO sitio donde
// corre la regla de lo que se factura (planMandar y planCobro de _shared, sin copiar: _shared/f3/apuntar.ts). Lo que calcula lo
// guarda la base en una transacción (20261212T2140): las líneas de factura (conta_cegid_incidencia, solo en Sumied) y, por cada
// cobro, si entra o no y por qué (conta_cobro_emision). Desde diciembre de 2026 (mesSinCegid); hasta noviembre, como siempre.
//   · { company_id, accion: 'decidir', clave, decision, concepto, cliente, texto, factura }: decide un cobro del banco o con
//     tarjeta Y, desde diciembre, crea su línea, juntas (conta_f3_decidir). Hasta noviembre, solo la decisión (después, «Añadir»).
//   · { company_id, accion: 'al_dia', mes }: lo de un mes entero (lo listo de GoCardless y cada cobro del banco y la tarjeta ya
//     decidido): numera las fichas que aún no tienen número (regla de la 2130, con su registro) y guarda lo que falta; lo que ya
//     está se queda (conta_f3_apuntar). Solo desde diciembre.
// Sin Cegid en directo: el cliente es el número de la ficha de Sumied; la ficha (NIF y dirección) la comprueba la base; los meses ya
// facturados de un cliente salen de la copia de Cegid y de lo emitido en Sumied. Lee con la clave de servicio después de comprobar
// quién llama; escribe con la sesión de quien pulsa (las funciones de la base comprueban otra vez que puede).
// Solo un administrador o un encargado de la cuenta. QF2c · O la vuelta sola de QBO con x-cron-secret: solo «al_dia», escribiendo por
// conta_qbo_solo_como (llave de emitir encendida). verify_jwt = true (config.toml): la vuelta llama con la clave anónima y el secreto.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { mesSinCegid, tablaDeEmpresa } from "../_shared/cegidMandar.ts";
import { esCobroDeCliente, type CobroBanco } from "../_shared/cegidBanco.ts";
import { apunteBanco, apuntesGc, type Apunte } from "../_shared/f3/apuntar.ts";
import { cargarBanco } from "../_shared/f3/cargarBanco.ts";
import { cargarGc, mesesFacturadosSinCegid } from "../_shared/f3/cargarGc.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any;
type Fila = Record<string, unknown>;
const fechaMadrid = (t: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const DECISIONES = ["facturar", "paga_factura", "no_es_cobro"];

/** Numera las fichas que aún no tienen número (con su registro) y devuelve, de las que se quedan sin él, por qué. */
async function numerar(sb: Srv, companyId: string, partes: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(partes.filter(Boolean))];
  if (!ids.length) return new Map();
  const { data, error } = await sb.rpc("conta_f3_numerar_fichas", { p_company: companyId, p_parties: ids });
  if (error) throw new Error(`no se han podido numerar las fichas: ${error.message}`);
  return new Map(Object.entries(((data as Fila | null)?.sin_numero ?? {}) as Record<string, string>));
}

/** Las fichas de los cobros del banco y la tarjeta de un mes (para numerarlas antes de calcular). */
async function fichasDelBanco(srv: Srv, companyId: string, mes: string): Promise<string[]> {
  const { data: b, error } = await srv.from("conta_banco_cobro").select("party_id").eq("company_id", companyId).eq("mes", `${mes}-01`).not("party_id", "is", null);
  if (error) throw new Error(`no se han podido leer las fichas de los cobros del banco: ${error.message}`);
  const t = await srv.from("conta_banco_cobro_tarjeta").select("party_id, pagado_en").eq("company_id", companyId).not("party_id", "is", null);
  return [...((b ?? []) as Fila[]).map((x) => String(x.party_id)),
    ...(t.error ? [] : ((t.data ?? []) as Fila[]).filter((x) => fechaMadrid(String(x.pagado_en)).slice(0, 7) === mes).map((x) => String(x.party_id)))];
}

async function facturadoDe(srv: Srv, companyId: string, cobros: readonly CobroBanco[]): Promise<(cliente: number, mes: string) => boolean> {
  const clientes = cobros.flatMap((c) => [c.codigo, c.decision?.cliente ?? null]).filter((x): x is number => x != null);
  const meses = await mesesFacturadosSinCegid(srv, companyId, clientes);
  return (cliente, m) => meses.has(`${cliente}|${m}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const secreto = Deno.env.get("CRON_SECRET") ?? "";
  const deVuelta = !!secreto && (req.headers.get("x-cron-secret") ?? "") === secreto;
  let sb: Srv = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  if (!deVuelta) {
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return json({ error: "no autenticado" }, 401);
  }
  let b: Fila = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const companyId = typeof b.company_id === "string" && /^[0-9a-f-]{36}$/i.test(b.company_id) ? b.company_id : "";
  const accion = ["decidir", "al_dia"].includes(String(b.accion)) ? String(b.accion) : "";
  if (!companyId || !accion) return json({ error: "faltan company_id o accion (decidir o al_dia)" }, 400);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  let co: { id: string; account_id: string } | null = null;
  if (deVuelta) {
    // QF2c · La vuelta sola de QBO (conta-qbo-emitir-solo) apunta el mes antes de emitir, con x-cron-secret: SOLO «al_dia». Lee con la
    // clave de servicio y ESCRIBE por conta_qbo_solo_como (la llave de emitir encendida y quien la firma; las mismas funciones de la base).
    if (accion !== "al_dia") return json({ error: "La vuelta sola solo apunta el mes (al_dia)." }, 403);
    const { data: llave } = await srv.from("conta_qbo_solo").select("emitir").eq("company_id", companyId).maybeSingle();
    if (llave?.emitir !== true) return json({ error: "La llave de emitir de esta empresa está apagada: la vuelta sola no apunta." }, 403);
    co = (await srv.from("company").select("id, account_id").eq("id", companyId).maybeSingle()).data;
    if (!co) return json({ error: "Esa sociedad no existe." }, 404);
    sb = { rpc: (nombre: string, a: Fila) => srv.rpc("conta_qbo_solo_como", nombre === "conta_f3_numerar_fichas"
      ? { p_company: companyId, p_que: "numerar", p_args: { parties: a.p_parties } }
      : nombre === "conta_f3_apuntar" ? { p_company: companyId, p_que: "apuntar", p_args: { mes: a.p_mes, apuntes: a.p_apuntes } }
      : (() => { throw new Error(`la vuelta sola no llama a ${nombre}`); })()) };
  } else {
    co = (await sb.from("company").select("id, account_id").eq("id", companyId).maybeSingle()).data;
    if (!co) return json({ error: "Esa sociedad no es de tu cuenta." }, 403);
    const { data: puede } = await sb.rpc("current_user_is_admin_or_manager_of", { p_account_id: co.account_id });
    if (puede !== true) return json({ error: "Solo un administrador o un encargado de la cuenta decide lo que se factura." }, 403);
  }
  if (!co) return json({ error: "Esa sociedad no es de tu cuenta." }, 403);
  const tabla = tablaDeEmpresa(companyId);

  try {
    if (accion === "al_dia") {
      const mes = typeof b.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.mes) ? b.mes : "";
      if (!mes) return json({ error: "falta el mes (AAAA-MM)" }, 400);
      if (!mesSinCegid(mes)) return json({ ok: true, nada: true, frase: `Hasta noviembre de 2026 los cobros se añaden a las facturas como siempre: ${mes} no se apunta solo.` });
      // Las fichas sin número, numeradas antes de calcular (la regla de la 2130): así su línea ya lleva su número.
      let gc = await cargarGc(srv, companyId, mes, tabla.retiene);
      const motivoFicha = await numerar(sb, companyId, [...gc.cobros.filter((c) => c.partyId && c.codigoCegid == null).map((c) => c.partyId!), ...await fichasDelBanco(srv, companyId, mes)]);
      gc = await cargarGc(srv, companyId, mes, tabla.retiene);
      const apuntes: Apunte[] = apuntesGc(mes, gc.cobros, tabla, gc.retencionAntes, gc.aceptadas, motivoFicha, gc.textoFactura);
      const banco = (await cargarBanco(srv, companyId, co.account_id, mes)).filter((c) => esCobroDeCliente(c.via));
      const facturado = await facturadoDe(srv, companyId, banco);
      // Del banco y la tarjeta, lo decidido y lo que paga recibos (lo que entra solo); lo que falta decidir lo cuenta el paso 2.
      for (const c of banco) apuntes.push(apunteBanco(mes, c, facturado, tabla));
      const { data, error } = await sb.rpc("conta_f3_apuntar", { p_company: companyId, p_mes: mes, p_apuntes: apuntes });
      if (error) return json({ error: error.message }, error.code === "42501" ? 403 : 409);
      return json({ ok: true, ...(data as Fila) });
    }

    // decidir
    const clave = typeof b.clave === "string" ? b.clave : "";
    const decision = String(b.decision ?? "");
    if (!/^(mov|tpv):/.test(clave) || !DECISIONES.includes(decision)) return json({ error: "decidir necesita la clave del cobro (mov: o tpv:) y qué se decide (facturar, paga_factura o no_es_cobro)" }, 400);
    const concepto = b.concepto == null ? null : String(b.concepto), cliente = b.cliente == null || b.cliente === "" ? null : Number(b.cliente);
    const texto = b.texto == null ? null : String(b.texto), factura = b.factura == null ? null : String(b.factura);
    // El mes del cobro: el del banco (conta_banco_cobro.mes) o, con tarjeta, el día de Madrid en que se pagó.
    let mes = "";
    if (clave.startsWith("mov:")) {
      const { data: m } = await srv.from("conta_banco_cobro").select("mes").eq("company_id", companyId).eq("movement_id", clave.slice(4)).maybeSingle();
      mes = m?.mes ? String(m.mes).slice(0, 7) : "";
    } else {
      const en = clave.slice(4).split("|")[0];
      mes = Number.isFinite(Date.parse(en)) ? fechaMadrid(en).slice(0, 7) : "";
    }
    if (!mes) return json({ error: "Ese cobro no es de esta empresa." }, 404);
    const args = { p_company: companyId, p_clave: clave, p_decision: decision, p_concepto: concepto, p_cliente: cliente, p_texto: texto, p_factura: factura, p_mes: mes };
    if (!mesSinCegid(mes)) {
      const { data, error } = await sb.rpc("conta_f3_decidir", { ...args, p_apunte: null });
      if (error) return json({ error: error.message }, error.code === "42501" ? 403 : 409);
      return json({ ok: true, ...(data as Fila) });
    }
    const banco = await cargarBanco(srv, companyId, co.account_id, mes);
    const c = banco.find((x) => x.clave === clave);
    if (!c) return json({ error: "Ese cobro no es de este mes ni de esta empresa." }, 404);
    // El plan con la decisión que se va a guardar (sus repartos y sus líneas de antes, si los tiene, siguen).
    const conDecision: CobroBanco = { ...c, decision: { ...(c.decision ?? {}), decision: decision as "facturar", concepto: decision === "facturar" ? concepto?.trim().toUpperCase() ?? null : null,
      cliente: decision === "facturar" ? cliente : null, texto: decision === "facturar" ? texto?.trim() || null : null, factura: decision === "paga_factura" ? factura : null,
      quien: null, at: null, partes: c.decision?.partes ?? null, lineas: decision === "facturar" ? c.decision?.lineas ?? null : null } };
    const facturado = await facturadoDe(srv, companyId, [conDecision]);
    const apunte = apunteBanco(mes, conDecision, facturado, tabla);
    const { data, error } = await sb.rpc("conta_f3_decidir", { ...args, p_apunte: apunte });
    if (error) return json({ error: error.message }, error.code === "42501" ? 403 : 409);
    return json({ ok: true, ...(data as Fila) });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
