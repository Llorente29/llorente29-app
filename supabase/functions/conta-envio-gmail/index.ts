// supabase/functions/conta-envio-gmail/index.ts
//
// R23s · «CONECTAR CON GOOGLE» para enviar las facturas desde el Gmail de la empresa (Ajustes › Ejercicio › «Envío de
// facturas a clientes»). Con la sesión de la persona (verify_jwt = true): solo un administrador o un encargado de la
// cuenta de la empresa. Lo que hace está en _shared/gmail/conexion.ts (probado con un Google simulado).
//
// POST { accion, empresa, … }:
//   · estado: si Sumied ya está dado de alta en Google (sus credenciales, GOOGLE_GMAIL_CLIENT_ID y
//     GOOGLE_GMAIL_CLIENT_SECRET, en los secretos del servidor). Lo demás lo lee la pantalla de la base.
//   · conectar { origen }: la página de Google, con un único permiso (enviar correo), y la dirección de vuelta (la de la
//     marca por la que se entra: https://app.sumied.com/correo/google/vuelta).
//   · vuelta { code, state }: Google vuelve aquí. El permiso que dura, al Vault; la conexión, «conectada».
//   · desde { desde }: la dirección desde la que sale y el correo de prueba, desde ella, al correo de quien lo pide.
//   · desconectar: el permiso, revocado en Google y fuera del Vault.
//
// Una cuenta de demostración no se conecta (la puerta de las demos, DM1).
// Contesta siempre { ok, texto } en palabras (regla 8). En ningún registro va un token, el id de Sumied en Google ni su clave.

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { MARCAS } from "../_shared/marcas.ts";
import { cuentaPuedeSalir, EN_LA_DEMO } from "../_shared/puerta.ts";
import { credencialesGoogle } from "../_shared/gmail/gmail.ts";
import { desconectar, empezarConexion, mandarPrueba, terminarConexion, type FilaGmail, type Piezas } from "../_shared/gmail/conexion.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
/** Los dominios por los que se entra (los de las marcas y, en staging, los de GOOGLE_DOMINIOS). */
const DOMINIOS = new Set([...Object.values(MARCAS).flatMap((m) => m.dominios), ...(Deno.env.get("GOOGLE_DOMINIOS") ?? "").split(",").map((x) => x.trim()).filter(Boolean)]);
const COLUMNAS = "company_id, account_id, estado, desde, estado_oauth_at, vuelta, nombre_remitente";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const mal = (texto: string, status = 200) => json({ ok: false, texto }, status);

async function sha256(s: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function aleatorio(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function vueltaDe(origen: unknown): string | null {
  try {
    const u = new URL(String(origen));
    return u.protocol === "https:" && DOMINIOS.has(u.host) ? `https://${u.host}/correo/google/vuelta` : null;
  } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  let b: Record<string, unknown> = {};
  try { b = await req.json() as Record<string, unknown>; } catch { /* vacío */ }
  const accion = String(b.accion ?? "");

  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return mal("Tu sesión ha caducado. Vuelve a entrar.", 401);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data: perfil } = await sb.rpc("conta_nombre_actor");
  const quien = typeof perfil === "string" && perfil ? perfil : (u.user.email ?? "alguien");
  const cred = credencialesGoogle(Deno.env.get("GOOGLE_GMAIL_CLIENT_ID"), Deno.env.get("GOOGLE_GMAIL_CLIENT_SECRET"));

  const puedeEn = async (cuenta: string) => {
    const { data } = await sb.rpc("current_user_is_admin_or_manager_of", { p_account_id: cuenta });
    return data === true;
  };
  const p: Piezas = {
    f: fetch, cred, ahora: () => new Date(), aleatorio, sha256,
    leer: async (empresa) => (await srv.from("conta_envio_gmail").select(COLUMNAS).eq("company_id", empresa).maybeSingle()).data as FilaGmail | null,
    porHuella: async (huella) => (await srv.from("conta_envio_gmail").select(COLUMNAS).eq("estado_oauth_huella", huella).maybeSingle()).data as FilaGmail | null,
    guardar: async (empresa, cuenta, cambios) => {
      const { error } = await srv.from("conta_envio_gmail").upsert({ company_id: empresa, account_id: cuenta, ...cambios, cambiado_at: new Date().toISOString() }, { onConflict: "company_id" });
      if (error) throw new Error(`No se ha podido guardar la conexión con Gmail: ${error.message}`);
    },
    secreto: async (empresa) => {
      const { data, error } = await srv.rpc("conta_envio_gmail_secreto", { p_company: empresa });
      if (error) throw new Error(`No se ha podido leer el permiso de Google: ${error.message}`);
      return typeof data === "string" && data ? data : null;
    },
    ponerSecreto: async (empresa, valor) => {
      const { error } = await srv.rpc("conta_envio_gmail_secreto_poner", { p_company: empresa, p_valor: valor });
      if (error) throw new Error(`No se ha podido guardar el permiso de Google: ${error.message}`);
    },
    quitar: async (empresa, estado, motivo, q) => {
      const { error } = await srv.rpc("conta_envio_gmail_quitar", { p_company: empresa, p_estado: estado, p_motivo: motivo, p_quien_nombre: q });
      if (error) throw new Error(`No se ha podido quitar el permiso de Google: ${error.message}`);
    },
  };

  try {
    if (accion === "estado") return json({ ok: true, alta: cred !== null, texto: "" });
    // La vuelta de Google trae el «state», no la empresa: se busca por su huella.
    if (accion === "vuelta") {
      return json(await terminarConexion(p, String(b.state ?? ""), String(b.code ?? ""), quien, (fila) => puedeEn(fila.account_id)));
    }
    const empresa = typeof b.empresa === "string" ? b.empresa : "";
    if (!/^[0-9a-f-]{36}$/.test(empresa)) return mal("Falta la empresa.", 400);
    const { data: co } = await srv.from("company").select("id, account_id, legal_name, trade_name").eq("id", empresa).maybeSingle();
    if (!co) return mal("Esa empresa no existe.", 404);
    if (!(await puedeEn(co.account_id))) return mal("Solo un administrador o un encargado de la empresa conecta su correo.", 403);
    // DM1: una cuenta de demostración no se conecta a Gmail ni manda la prueba. Desconectar, sí (no sale nada).
    if (accion !== "desconectar" && !(await cuentaPuedeSalir(srv, co.account_id))) return json({ ok: false, demo: true, texto: `${EN_LA_DEMO} Una cuenta de demostración no se conecta a Gmail.` });
    const nombre = String(co.trade_name || co.legal_name || "");
    switch (accion) {
      case "conectar": return json(await empezarConexion(p, empresa, co.account_id, vueltaDe(b.origen)));
      case "desde": return json(await mandarPrueba(p, empresa, co.account_id, String(b.desde ?? ""), u.user.email ?? null, nombre));
      case "desconectar": return json(await desconectar(p, empresa, quien));
      default: return mal("No sé hacer eso.", 400);
    }
  } catch (e) {
    console.error(`conta-envio-gmail · ${accion} · ${e instanceof Error ? e.message : String(e)}`);
    return mal(e instanceof Error ? e.message : String(e), 500);
  }
});
