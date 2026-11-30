// supabase/functions/conta-cp-buscar/index.ts
//
// R23h · El código postal que falta, en el callejero de CartoCiudad (IGN, www.cartociudad.es). Para los clientes de una
// empresa con calle y sin código postal en ninguna fuente (conta_clientes_datos), pregunta la calle a
// /geocoder/api/geocoder/find y guarda lo que contesta (conta_cliente_cp_buscado_guardar). Es una PROPUESTA: sale en
// «Datos de los clientes» para que una persona la confirme; no se escribe nunca sola en la ficha.
//   · POST { company_id }: busca, como mucho, MAXIMO clientes por llamada (la pantalla vuelve a llamar si quedan).
// Solo un administrador o un encargado de la cuenta. En una cuenta de demostración no sale (puerta.ts).
// Contesta 200 con { buscados, encontrados, quedan, frase } o { error } en palabras (regla 8): 401 sin sesión, 403 sin
// permiso, 502 si no se llega a CartoCiudad (lo dice, con lo que contestó la red).
// En el registro, nada de las calles.
//
// verify_jwt = true (config.toml).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { aBuscar, type Cliente, frase, leerRespuesta, urlDe } from "./cartociudad.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MAXIMO = 40;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const companyId = typeof b.company_id === "string" && /^[0-9a-f-]{36}$/i.test(b.company_id) ? b.company_id : "";
  if (!companyId) return json({ error: "falta company_id" }, 400);
  const { data: co } = await sb.from("company").select("id, account_id").eq("id", companyId).maybeSingle();
  if (!co) return json({ error: "Esa sociedad no es de tu cuenta." }, 403);
  const { data: puede } = await sb.rpc("current_user_is_admin_or_manager_of", { p_account_id: co.account_id });
  if (puede !== true) return json({ error: "Solo un administrador o un encargado de la cuenta busca los códigos postales." }, 403);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  if (!(await cuentaPuedeSalir(srv, co.account_id))) return json({ error: "En la demo no se pregunta a CartoCiudad.", demo: true }, 409);

  const { data: datos, error } = await sb.rpc("conta_clientes_datos", { p_company: companyId });
  if (error) return json({ error: `No se han podido leer los datos de los clientes: ${error.message}` }, 500);
  // Los que ya se preguntaron con la misma calle no se vuelven a preguntar.
  const { data: hechos } = await srv.from("conta_cliente_cp_buscado").select("party_id, consulta").eq("account_id", co.account_id);
  const ya = new Set(((hechos ?? []) as { party_id: string; consulta: string }[]).map((h) => `${h.party_id}|${h.consulta}`));
  const todos = aBuscar(((datos as { clientes?: Cliente[] } | null)?.clientes ?? [])).filter((x) => !ya.has(`${x.partyId}|${x.consulta}`));
  const tanda = todos.slice(0, MAXIMO);
  let encontrados = 0;
  for (const x of tanda) {
    let texto = "";
    try {
      const r = await fetch(urlDe(x.consulta), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
      texto = await r.text();
      if (r.status >= 500) return json({ error: `CartoCiudad contesta ${r.status}: inténtalo más tarde.`, buscados: tanda.indexOf(x), encontrados }, 502);
    } catch (e) {
      // Si la salida de red de Supabase no llega a CartoCiudad, se dice tal cual.
      return json({ error: `No se llega a CartoCiudad desde el servidor: ${e instanceof Error ? e.message : String(e)}`, buscados: tanda.indexOf(x), encontrados }, 502);
    }
    const f = leerRespuesta(texto);
    if (f.cp) encontrados++;
    const { error: e2 } = await srv.rpc("conta_cliente_cp_buscado_guardar", { p_account: co.account_id, p_party: x.partyId, p_consulta: x.consulta, p_cp: f.cp,
      p_municipio: f.municipio, p_provincia: f.provincia, p_tipo: f.tipo, p_respuesta: { codigo: f.cp, municipio: f.municipio, provincia: f.provincia, tipo: f.tipo } });
    if (e2) return json({ error: `No se ha podido guardar lo de CartoCiudad: ${e2.message}` }, 500);
  }
  console.log(JSON.stringify({ r23h: "cp_buscar", empresa: companyId, buscados: tanda.length, encontrados, quedan: todos.length - tanda.length }));
  return json({ ok: true, buscados: tanda.length, encontrados, quedan: todos.length - tanda.length, frase: frase(tanda.length, encontrados) });
});
