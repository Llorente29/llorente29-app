// supabase/functions/conta-laboral-envio/index.ts
//
// A1 · LOS ENVÍOS LABORALES, desde un solo sitio. Recibe { accion: «enviar» | «consultar», envio } con la sesión de quien lo pide (la persona sale de su
// JWT, nunca del cuerpo). Hoy solo atiende envíos de PRUEBA, contra un doble que no sale de aquí: no hay ningún cartero de verdad
// (_shared/laboralEnvio/cartero.ts) y la puerta de la base está cerrada.
// En el registro: la acción y cómo acabó. Nunca un nombre, un NIF ni lo que se manda. verify_jwt = true (config.toml).

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { consultar, enviar } from "../_shared/laboralEnvio/enviar.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, mensaje: "Esto solo se pide con POST." }, 405);
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const persona = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false } });
  const { data: sesion } = await persona.auth.getUser(jwt);
  const usuario = sesion?.user?.id;
  if (!usuario) return json({ ok: false, mensaje: "Tienes que entrar con tu usuario." }, 401);

  const cuerpo = (await req.json().catch(() => null)) as { accion?: unknown; envio?: unknown } | null;
  const hacer = cuerpo?.accion === "enviar" ? enviar : cuerpo?.accion === "consultar" ? consultar : null;
  const envio = typeof cuerpo?.envio === "string" && /^[0-9a-f-]{36}$/i.test(cuerpo.envio) ? cuerpo.envio : null;
  if (!hacer || !envio) return json({ ok: false, mensaje: "No ha llegado qué hay que hacer." }, 400);

  const servidor = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    const { http, ...salida } = await hacer({ persona, servidor, usuario, puedeSalir: (cuenta) => cuentaPuedeSalir(servidor, cuenta) }, envio);
    console.log(JSON.stringify({ envio: cuerpo?.accion, ok: salida.ok, estado: salida.estado ?? null, http }));
    return json(salida, http);
  } catch {
    console.error(JSON.stringify({ envio: cuerpo?.accion, ok: false, error: "inesperado" }));
    return json({ ok: false, mensaje: "Algo ha fallado. Vuelve a abrir el envío y mira en qué ha quedado antes de repetir." }, 500);
  }
});
