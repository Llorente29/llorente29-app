// supabase/functions/conta-erp10-empresas/index.ts
//
// E7b · LA LISTA DE EMPRESAS DEL DESPACHO EN ERP10 (API DiezERP, _shared/erp10Empresas.ts), SOLO LEYENDO DE ERP10. Las
// llamadas a la API salen solo de aquí (el servidor): las claves nunca llegan al navegador.
//   · { despacho, accion: 'probar' }: entra con las claves de la conexión «ERP10 del despacho» y dice el código del
//     despacho y cuántas empresas tiene la lista. No escribe nada ni en ERP10 ni en Sumied.
//   · { despacho, accion: 'leer' }: «Leer la lista de ERP10 ahora». Lee la lista entera y la casa con la del despacho
//     (conta_despacho_erp10_casar, la 0900: por NIF, crea las que faltan como «Solo en ERP10», actualiza código, datos y
//     servicios, marca las que ya no están; nunca borra). Devuelve lo que ha pasado, en palabras.
// Solo el administrador del despacho. En una cuenta de demostración, no se entra (puerta.ts).
// Contesta 200 con el resultado o { error } en palabras (regla 8): 401 sin sesión, 403 sin permiso, 404 sin conexión,
// 409 si faltan las claves o es la demo, 502 si ERP10 falla. En el registro, nada de lo leído ni las claves.
//
// verify_jwt = true (config.toml).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { ClienteDiezErp, FalloDiezErp, fraseLeida, fraseProbado } from "../_shared/erp10Empresas.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CONECTOR = "erp10_empresas";
const EN_LA_DEMO = "En la demo no se entra en ERP10.";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any;
type Fila = Record<string, unknown>;

/** Las claves de la conexión del despacho. */
async function cliente(srv: Srv, despacho: string): Promise<ClienteDiezErp | { error: string; status: number }> {
  const { data: ac, error } = await srv.from("account_connector").select("id, connector!inner(code)")
    .eq("account_id", despacho).eq("scope", "account").eq("connector.code", CONECTOR).maybeSingle();
  if (error) return { error: `no se ha podido leer la conexión con ERP10: ${error.message}`, status: 500 };
  if (!ac) return { error: "El despacho aún no está conectado con ERP10: pon las claves en «Conexión con ERP10».", status: 404 };
  const { data: s, error: e2 } = await srv.rpc("connector_secret_read", { p_account_connector_id: ac.id });
  const sec = ((s as { secrets?: Record<string, string> } | null)?.secrets ?? {}) as Record<string, string>;
  if (e2 || !sec.client_id || !sec.client_secret || !sec.username || !sec.password) {
    return { error: "Faltan las claves de ERP10: escríbelas en «Conexión con ERP10».", status: 409 };
  }
  return new ClienteDiezErp({ claves: { client_id: sec.client_id, client_secret: sec.client_secret, username: sec.username, password: sec.password },
    fetch: (url, init) => fetch(url, init) });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let b: Fila = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const despacho = typeof b.despacho === "string" && /^[0-9a-f-]{36}$/i.test(b.despacho) ? b.despacho : "";
  const accion = b.accion === "probar" || b.accion === "leer" ? b.accion : "";
  if (!despacho || !accion) return json({ error: "faltan despacho o accion (probar o leer)" }, 400);

  // El despacho, con los permisos de quien llama; y solo su administrador.
  const { data: admin } = await sb.rpc("current_user_es_admin_de", { p_account: despacho });
  if (admin !== true) return json({ error: "Solo el administrador del despacho lee la lista de ERP10." }, 403);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data: es } = await srv.from("accounts").select("id").eq("id", despacho).not("tax_advisor_since", "is", null).is("deleted_at", null).maybeSingle();
  if (!es) return json({ error: "Esa cuenta no es un despacho." }, 403);
  if (!(await cuentaPuedeSalir(srv, despacho))) return json({ error: EN_LA_DEMO, demo: true }, 409);

  const api = await cliente(srv, despacho);
  if (!(api instanceof ClienteDiezErp)) return json({ error: api.error }, api.status);

  try {
    if (accion === "probar") {
      const p = await api.probar();
      return json({ ok: true, ...p, frase: fraseProbado(p) });
    }
    const t0 = Date.now();
    const l = await api.lista();
    if (!l.empresas.length) return json({ error: "ERP10 no ha dado ninguna empresa: no se ha cambiado nada." }, 502);
    const { data: r, error } = await srv.rpc("conta_despacho_erp10_casar", { p_despacho: despacho, p_empresas: l.empresas.map((e) => ({
      codigo: e.codigo, nif: e.nif, nombre: e.nombre, comercial: e.comercial, poblacion: e.poblacion, provincia: e.provincia, alta: e.alta, baja: e.baja,
      laboral: e.laboral, contabilidad: e.contabilidad, obligaciones: e.obligaciones, renta: e.renta, facturacion: e.facturacion,
      facturacion_servicios: e.facturacionServicios,
    })), p_quien: u.user.id });
    if (error) return json({ error: `No se ha podido guardar la lista en Sumied: ${error.message}` }, 500);
    const res = (r ?? {}) as Fila;
    console.log(`[conta-erp10-empresas] leída: ${l.empresas.length} empresas (${l.descartadas} sin código), total ERP10 ${l.total ?? "?"}, ${Date.now() - t0} ms`);
    return json({ ok: true, ...res, descartadas: l.descartadas, frase: fraseLeida(res) });
  } catch (x) {
    const m = x instanceof FalloDiezErp ? x.message : `ERP10 no ha contestado: ${x instanceof Error ? x.message : String(x)}`;
    return json({ error: m }, 502);
  }
});
