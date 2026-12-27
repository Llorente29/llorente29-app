// supabase/functions/conta-nomina-calcular/index.ts
//
// NOM2c · Calcula las nóminas de una empresa en un mes y las guarda en borrador (nom_mes, nom_recibo…, 20261227T1700).
//   · { empresa, anio, mes, personas? }: «empresa» es company.id; «personas», employees.id, si solo son unas.
//   · Contesta lo mismo que nom_mes_ver, sin las filas, y quién se ha quedado sin calcular y por qué.
// Son de prueba: las hace Cegid. De aquí no sale nada hacia la contabilidad, el portal, los modelos ni las cuotas. No manda nada a nadie.
//
// El cálculo es _shared/nomina, sin IA. Quien llama solo dice qué mes: ni un importe ni un porcentaje entran por aquí.
// Permiso: Laboral, modificar, en esa empresa (nom_puedo_calcular, con su sesión). Leer y guardar, con el servicio.
// Errores en palabras (regla 8): 400 datos, 401 sin sesión, 403 sin permiso, 409 si el mes ya no está en borrador, 500 si falla la base.
// En el registro, nunca un nombre ni un importe.
//
// verify_jwt = true (config.toml).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { calcularMes, type EntradaMes, VERSION_MOTOR } from "../_shared/nomina/mes.ts";
import { leerPeticion, tandas } from "../_shared/nomina/peticion.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const YA_REVISADO = "Las nóminas de ese mes ya están revisadas o aprobadas. Para recalcular, hay que volverlas a borrador.";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const fallo = (donde: string, e: { code?: string; message?: string }) => {
  if (e.message?.includes("NOMINA_NO_BORRADOR")) return json({ error: YA_REVISADO }, 409);
  // El mensaje de la base puede llevar datos de una persona: al registro, solo el código y dónde.
  console.error(JSON.stringify({ funcion: "conta-nomina-calcular", donde, codigo: e.code ?? null }));
  return json({ error: "No se han podido calcular las nóminas. No se ha dado nada por bueno: vuelve a intentarlo." }, 500);
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "Tu sesión ha caducado: vuelve a entrar." }, 401);

  const p = leerPeticion(await req.json().catch(() => null), new Date());
  if ("error" in p) return json({ error: p.error }, 400);
  const { empresa, anio, mes, personas } = p;

  const { data: cuenta, error: e1 } = await sb.rpc("nom_puedo_calcular", { p_company: empresa });
  if (e1) return fallo("permiso", e1);
  if (!cuenta) return json({ error: "No puedes calcular las nóminas de esa empresa." }, 403);

  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const delMes = { p_account: cuenta, p_company: empresa, p_anio: anio, p_mes: mes };
  const { data: entrada, error: e2 } = await srv.rpc("_nom_entrada", { ...delMes, p_personas: personas });
  if (e2) return fallo("leer", e2);
  const m = entrada as EntradaMes;
  if (m.estado !== null && m.estado !== "borrador") return json({ error: YA_REVISADO }, 409);
  if (!m.cubre.length) return json({ error: personas ? "Esas personas no tienen contrato en ese mes." : "Esa empresa no tiene a nadie de alta en ese mes." }, 400);

  let recibos;
  try { recibos = calcularMes(m, anio, mes); } catch (e) { return fallo("calcular", { code: e instanceof Error ? e.name : undefined }); }
  // Cada tanda se guarda entera o no se guarda. Si falla una a medias, el mes sigue en borrador y nom_mes_ver dice a quién le falta.
  for (const t of tandas(m.cubre, recibos)) {
    const { error } = await srv.rpc("_nom_guardar", { ...delMes, p_quien: u.user.id, p_motor: VERSION_MOTOR, p_personas: t.personas, p_recibos: t.recibos });
    if (error) return fallo("guardar", error);
  }

  const { data: visto, error: e3 } = await sb.rpc("nom_mes_ver", { p_company: empresa, p_anio: anio, p_mes: mes });
  if (e3) return fallo("ver", e3);
  const { filas, ...resumen } = visto as { filas: { employee_id: string; nombre: string; calculado: boolean | null; motivos: string[] | null }[] } & Record<string, unknown>;
  return json({ ...resumen, no_calculadas: filas.filter((f) => f.calculado === false).map((f) => ({ employee_id: f.employee_id, nombre: f.nombre, motivos: f.motivos })) });
});
