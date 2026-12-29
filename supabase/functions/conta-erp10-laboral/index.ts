// supabase/functions/conta-erp10-laboral/index.ts
//
// LCN1 · LA CONEXIÓN CON EL LABORAL DE CEGID (API DiezNOM, _shared/erp10Laboral.ts), SOLO LEYENDO. Las llamadas salen
// solo de aquí (el servidor): las claves nunca llegan al navegador. Tres acciones:
//   · { despacho, empresa, accion: 'probar' }: «empresa» es la fila del despacho (conta_despacho_empresa.id); su código
//     de ERP10 sale de la base, nunca del navegador. Entra UNA vez con las claves de «ERP10 del despacho · laboral», pide
//     la lista corta de trabajadores y dice cuántos son. No guarda nada de lo leído, tampoco en el registro. Si la ENTRADA falla, apunta lo que
//     contestó Cegid, sin claves.
//   · { despacho, empresa, accion: 'campos' }: para saber qué da la conexión sin que nadie pulse. Solo con la cabecera
//     x-cron-secret (CRON_SECRET). Lee hasta 10 trabajadores, su última nómina y un PDF, y devuelve SOLO nombres de campo
//     y en cuántas filas vienen rellenos: ningún valor, nada se guarda.
//   · { despacho, empresa, accion: 'traer', bajas, desde }: LAB3f. Los trabajadores de una empresa abierta en Sumied, en las
//     columnas de un listado y con sus contratos anteriores (_shared/erp10LaboralTraer.ts), para que la pantalla «Traer de Cegid» los ensaye. Mismo permiso
//     que lab_listado_*: administrador sin límites, en la cuenta que tiene abierta. No guarda nada ni apunta datos en el
//     registro. Por tandas: si «sigue» no es null, se vuelve a llamar con ese código en «desde».
// Nada la llama sola: ni cron ni otra función. Sin claves guardadas no sale nada hacia Cegid.
// Solo el administrador del despacho. En una cuenta de demostración, no se entra (puerta.ts).
// Contesta 200 con el resultado o { error } en palabras (regla 8): 401 sin sesión, 403 sin permiso, 404 sin conexión,
// 409 si faltan las claves, el código o es la demo, 502 si Cegid falla.
//
// verify_jwt = false (config.toml) por «campos», que entra sin sesión; «probar» sigue exigiéndola aquí dentro.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { ClienteDiezNom, codigoDiezNom, FalloDiezNom, fraseProbadoLaboral, inventarioLaboral } from "../_shared/erp10Laboral.ts";
import { COLUMNAS_CONEXION, COLUMNAS_CONTRATOS, leerTrabajadores } from "../_shared/erp10LaboralTraer.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CONECTOR = "erp10_laboral";
const EN_LA_DEMO = "En la demo no se entra en ERP10.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
type Fila = Record<string, unknown>;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  let b: Fila = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const despacho = typeof b.despacho === "string" && UUID.test(b.despacho) ? b.despacho : "";
  const empresa = typeof b.empresa === "string" && UUID.test(b.empresa) ? b.empresa : "";
  const campos = b.accion === "campos";
  const traer = b.accion === "traer";

  // «campos» entra con el secreto de los crons; «probar», con la sesión del administrador del despacho.
  let sb: ReturnType<typeof createClient> | null = null;
  if (campos) {
    const esperado = Deno.env.get("CRON_SECRET") ?? "";
    if (!esperado || (req.headers.get("x-cron-secret") ?? "") !== esperado) return json({ error: "no autorizado" }, 401);
  } else {
    sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return json({ error: "no autenticado" }, 401);
  }
  if (!despacho || !empresa || (b.accion !== "probar" && !campos && !traer)) return json({ error: "faltan despacho, empresa o accion (probar o traer)" }, 400);

  // El despacho, con los permisos de quien llama; y solo su administrador.
  if (sb) {
    const { data: admin } = await sb.rpc("current_user_es_admin_de", { p_account: despacho });
    if (admin !== true) return json({ error: "Solo el administrador del despacho prueba la conexión con el laboral." }, 403);
    // «traer» devuelve datos personales: lo mismo que pide la base a lab_listado_* (_lab_listado_cuenta).
    if (traer) {
      const [{ data: libre }, { data: activa }] = await Promise.all([sb.rpc("_acc_libre"), sb.rpc("_cuenta_activa")]);
      if (libre !== true || activa !== despacho) return json({ error: "Solo el administrador del despacho, sin límites, trae trabajadores." }, 403);
    }
  }
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data: es } = await srv.from("accounts").select("id").eq("id", despacho).not("tax_advisor_since", "is", null).is("deleted_at", null).maybeSingle();
  if (!es) return json({ error: "Esa cuenta no es un despacho." }, 403);
  if (!(await cuentaPuedeSalir(srv, despacho))) return json({ error: EN_LA_DEMO, demo: true }, 409);

  // Las claves de la conexión del despacho.
  const { data: ac, error: e1 } = await srv.from("account_connector").select("id, connector!inner(code)")
    .eq("account_id", despacho).eq("scope", "account").eq("connector.code", CONECTOR).maybeSingle();
  if (e1) return json({ error: `no se ha podido leer la conexión con el laboral de Cegid: ${e1.message}` }, 500);
  if (!ac) return json({ error: "El despacho aún no está conectado con el laboral de Cegid: pon sus claves." }, 404);
  const { data: s, error: e2 } = await srv.rpc("connector_secret_read", { p_account_connector_id: ac.id });
  const sec = ((s as { secrets?: Record<string, string> } | null)?.secrets ?? {}) as Record<string, string>;
  if (e2 || !sec.client_id || !sec.client_secret || !sec.username || !sec.password) {
    return json({ error: "Faltan las claves del laboral de Cegid." }, 409);
  }

  // La empresa: su código y su nombre, de la lista del despacho.
  const { data: fila, error: e3 } = await srv.from("conta_despacho_empresa").select("codigo, erp10, company_id")
    .eq("account_id", despacho).eq("id", empresa).maybeSingle();
  if (e3) return json({ error: `no se ha podido leer la empresa: ${e3.message}` }, 500);
  if (!fila) return json({ error: "Esa empresa no está en la lista del despacho." }, 404);
  const codigo = codigoDiezNom((fila as Fila).codigo);
  if (codigo === null) return json({ error: "Esa empresa no tiene un código numérico de ERP10: lee la lista de ERP10 antes." }, 409);
  if (traer && !(fila as Fila).company_id) return json({ error: "Esa empresa aún no está abierta en Sumied: ábrela antes de traer a sus trabajadores." }, 409);
  let nombre = ((fila as { erp10?: { nombre?: string } | null }).erp10?.nombre) ?? null;
  const companyId = (fila as Fila).company_id;
  if (!nombre && typeof companyId === "string") {
    const { data: c } = await srv.from("company").select("legal_name, trade_name").eq("id", companyId).maybeSingle();
    nombre = (c as { legal_name?: string; trade_name?: string } | null)?.legal_name || (c as { trade_name?: string } | null)?.trade_name || null;
  }

  if (traer) {
    // Con varias lecturas a la vez, Cegid falla: si ya hay otra, se dice.
    const { data: ocupado } = await srv.rpc("_lab_cegid_ocupado");
    if (typeof ocupado === "string") return json({ error: ocupado }, 409);
  }

  const api = new ClienteDiezNom({
    claves: { client_id: sec.client_id, client_secret: sec.client_secret, username: sec.username, password: sec.password },
    codigoEmpresa: codigo,
    // Sin seguir redirecciones (saldrían de la lista blanca, con las claves) y sin esperar sin fin.
    fetch: (url, init) => fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(20_000) }),
  });
  try {
    if (campos) return json({ ok: true, inventario: await inventarioLaboral(api, codigo, new Date()) });
    if (traer) {
      const limite = Date.now() + 40_000;
      const desde = typeof b.desde === "number" && Number.isInteger(b.desde) && b.desde > 0 ? b.desde : 0;
      const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
      const t = await leerTrabajadores(api, { empresa: codigo, nombre, conBajas: b.bajas === true, desde, hoy, queda: () => Date.now() < limite });
      return json({ ok: true, columnas: COLUMNAS_CONEXION, columnasContratos: COLUMNAS_CONTRATOS, ...t });
    }
    const p = await api.probar();
    return json({ ok: true, frase: fraseProbadoLaboral(codigo, nombre, p.trabajadores) });
  } catch (x) {
    if (api.entradaFallida) console.log(`[conta-erp10-laboral] entrada fallida (empresa ${codigo}): ${api.entradaFallida}`);
    const m = x instanceof FalloDiezNom ? x.message : `Cegid no ha contestado: ${x instanceof Error ? x.message : String(x)}`;
    return json({ error: m }, 502);
  }
});
