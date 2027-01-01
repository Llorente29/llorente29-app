// supabase/functions/conta-banco-conectar/index.ts
//
// CNX1 · CONECTAR EL BANCO SIN AYUDA, desde Bancos › Cuentas. Cada empresa
// tiene su cuenta en open-banking.io (la contrata y la paga ella) y sube aquí
// el fichero que le da su web. Con la sesión de quien conecta: administrador o
// encargado de la cuenta, como Revolut. Acciones:
//   · probar   → {empresa, fichero}: abre la conexión y dice qué cuentas da y
//                con qué banco de la empresa va cada una. No guarda nada.
//   · conectar → {empresa, fichero, desde?}: lo mismo, lo guarda en el Vault y
//                hace la primera lectura. Después lee sola cada noche
//                (conta-banco-agregador).
//   · leer     → {empresa}: la lectura de la noche, ahora.
//   · quitar   → {empresa}: borra la credencial y deja de leer. Lo que entró se queda.
// El fichero no se registra, no se devuelve y no sale en ningún error.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { OpenBankingClient } from "npm:@open-banking-io/client@1.3.0";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir, EN_LA_DEMO } from "../_shared/puerta.ts";
import { DIAS_ATRAS, proveedorOpenBankingIo, RELEER_DIAS_OBI, sincronizarEmpresa } from "../_shared/bancoAgregador.ts";
import { baseDe, credencialDe, diaMadrid, type Conexion } from "../_shared/bancos/agregadorBd.ts";
import { credencialObi, cuentasConectadas, nombreDeLosBancos, textoDeLaLectura, textoDelFallo } from "../_shared/bancos/credencialObi.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PROVEEDOR = "open-banking-io";
/** Cada lectura a mano le pide datos al banco, que pone un tope al día: entre una y otra, esto. */
const MINUTOS_ENTRE_LECTURAS = 15;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const mal = (texto: string, status = 200) => json({ ok: false, texto }, status);

async function conexionDe(srv: SupabaseClient, empresa: string): Promise<(Conexion & { enabled: boolean; last_run_at: string | null }) | null> {
  const { data, error } = await srv.from("bank_aggregator_connection").select("*").eq("company_id", empresa).eq("provider", PROVEEDOR).maybeSingle();
  if (error) throw new Error(`No se ha podido leer la conexión: ${error.message}`);
  return data;
}

/** La misma lectura que la de la noche, para una empresa. Un fallo queda apuntado en la conexión, como por la noche. */
async function leer(srv: SupabaseClient, c: Conexion): Promise<{ bien: boolean; texto: string }> {
  const ahora = new Date(), hoy = diaMadrid(ahora), ayer = diaMadrid(new Date(ahora.getTime() - 24 * 3600 * 1000));
  let r: { bien: boolean; texto: string }, fallo: string | null = null;
  try {
    const proveedor = proveedorOpenBankingIo(OpenBankingClient.fromCredentials(await credencialDe(srv, c)), hoy);
    const partes = await sincronizarEmpresa(baseDe(srv), proveedor, { accountId: c.account_id, companyId: c.company_id, banco: c.bank_name, renovar: c.renew_url }, hoy, ayer,
      { releerDias: RELEER_DIAS_OBI, noAntesDe: c.read_from ?? null, desdeInicial: c.credencial_ref ? c.read_from ?? null : null });
    r = textoDeLaLectura(partes);
  } catch (e) {
    fallo = textoDelFallo(e);
    r = { bien: false, texto: fallo };
  }
  const { error } = await srv.rpc("bank_agregador_conexion_apuntar", { p_conexion: c.id, p_error: fallo });
  if (error) throw new Error(`No se ha podido apuntar la lectura: ${error.message}`);
  return r;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const accion = String(b.accion ?? ""), empresa = String(b.empresa ?? "");

  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return mal("Tu sesión ha caducado. Vuelve a entrar.", 401);
  if (!/^[0-9a-f-]{36}$/.test(empresa)) return mal("Falta la empresa.", 400);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data: co } = await srv.from("company").select("id, account_id").eq("id", empresa).maybeSingle();
  if (!co) return mal("Esa empresa no existe.", 404);
  const { data: puede } = await sb.rpc("current_user_is_admin_or_manager_of", { p_account_id: co.account_id });
  if (puede !== true) return mal("Solo un administrador o un encargado de la empresa conecta un banco.", 403);
  // DM1: una cuenta de demostración no habla con ningún banco. Quitar, sí (no sale fuera).
  if (accion !== "quitar" && !(await cuentaPuedeSalir(srv, co.account_id))) return json({ ok: false, demo: true, texto: `${EN_LA_DEMO} Una cuenta de demostración no se conecta a un banco.` });

  try {
    switch (accion) {
      case "probar":
      case "conectar": {
        const f = credencialObi(b.fichero);
        if (!f.ok) return mal(f.texto);
        const ahora = new Date(), hoy = diaMadrid(ahora);
        const desde = typeof b.desde === "string" && b.desde ? b.desde : null;
        const masAtras = diaMadrid(new Date(ahora.getTime() - DIAS_ATRAS * 24 * 3600 * 1000));
        if (desde && (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || desde < masAtras || desde > hoy)) return mal("El primer día tiene que estar en los últimos tres meses: es lo que deja leer el banco.");
        let cuentas;
        try {
          const cliente = OpenBankingClient.fromCredentials(f.fichero);
          const deObi = await cliente.getAccounts();
          const base = baseDe(srv);
          const [deLaConexion, bancos, enlazadas] = await Promise.all([proveedorOpenBankingIo(cliente, hoy).cuentas(""), base.bancos(co.account_id, empresa), base.enlazadas!(empresa, PROVEEDOR)]);
          cuentas = cuentasConectadas(deLaConexion, deObi, bancos, enlazadas);
        } catch (e) {
          // El tipo de fallo, sin su texto: la librería podría llevar algo del fichero.
          console.error(`[conta-banco-conectar] ${accion} ${empresa.slice(0, 8)}: ${e instanceof Error ? e.name : "fallo"}`);
          return mal(textoDelFallo(e));
        }
        if (!cuentas.length) return mal("Tu cuenta de open-banking.io aún no tiene ningún banco. Añádelo primero en su web y vuelve a subir el fichero.");
        if (accion === "probar") return json({ ok: true, cuentas });
        if (!cuentas.some((c) => c.va)) return mal("Ninguna de esas cuentas es de un banco dado de alta en esta empresa. Da de alta al menos una.");
        const { data: quien } = await sb.rpc("conta_nombre_actor");
        const { error } = await srv.rpc("bank_agregador_conexion_guardar", { p_company: empresa, p_credencial: f.fichero, p_banco: nombreDeLosBancos(cuentas), p_desde: desde,
          p_quien: typeof quien === "string" && quien ? quien : u.user.email ?? "alguien" });
        if (error) throw new Error(error.message);
        const c = await conexionDe(srv, empresa);
        if (!c) throw new Error("la conexión no se ha guardado");
        const r = await leer(srv, c);
        console.log(`[conta-banco-conectar] ${empresa.slice(0, 8)}: conectada, ${cuentas.filter((x) => x.va).length} de ${cuentas.length} cuentas, primera lectura ${r.bien ? "bien" : "mal"}`);
        return json({ ok: true, leido: r.bien, texto: r.bien ? `Banco conectado. ${r.texto} Desde ahora se lee solo cada noche.` : `Banco conectado, pero la primera lectura no ha ido bien. ${r.texto} Se vuelve a intentar esta noche.` });
      }
      case "leer": {
        const c = await conexionDe(srv, empresa);
        if (!c?.enabled) return mal("Esta empresa no tiene el banco conectado.");
        if (c.last_run_at && Date.now() - Date.parse(c.last_run_at) < MINUTOS_ENTRE_LECTURAS * 60_000) return mal(`Se ha leído hace menos de ${MINUTOS_ENTRE_LECTURAS} minutos. El banco pone un tope de lecturas al día: espera un poco.`);
        const r = await leer(srv, c);
        return json({ ok: r.bien, texto: r.texto });
      }
      case "quitar": {
        const { data, error } = await srv.rpc("bank_agregador_conexion_quitar", { p_company: empresa });
        if (error) throw new Error(error.message);
        const n = Number(data ?? 0);
        console.log(`[conta-banco-conectar] ${empresa.slice(0, 8)}: quitada, ${n} cuentas`);
        return json({ ok: true, texto: `Hecho. Ya no se lee ${n === 1 ? "la cuenta" : n ? `ninguna de las ${n} cuentas` : "el banco"}. Los movimientos que entraron se quedan. Si no vas a usarlo más, da de baja también tu cuenta en open-banking.io.` });
      }
      default:
        return mal("No sé hacer eso.", 400);
    }
  } catch (e) {
    console.error(`[conta-banco-conectar] ${accion} ${empresa.slice(0, 8)}: ${e instanceof Error ? e.message : String(e)}`);
    return mal("No se ha podido guardar. Vuelve a intentarlo en un momento.");
  }
});
