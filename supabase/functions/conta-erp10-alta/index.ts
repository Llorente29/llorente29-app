// supabase/functions/conta-erp10-alta/index.ts
//
// ALT3 (19/12) · DAR DE ALTA UN AUTÓNOMO EN SUMIED CON SOLO SU CÓDIGO DE ERP10 (ALT_especificacion.md §2.5).
// Las llamadas a ERP10 y la escritura salen solo de aquí (el servidor): las claves nunca llegan al navegador.
//   · { despacho, codigo, accion: 'ver' }: lee ERP10 (solo GET: /api/parametros, actividades, emitidas y recibidas del ejercicio y
//     el anterior), lo cuenta y devuelve la PROPUESTA de ALT1 (ficha, actividades, modalidad, modelos, frenos, avisos). No escribe nada.
//   · { despacho, codigo, accion: 'dar_de_alta', regimen: 'simplificada'|'normal'|'modulos', modelos?, territorio?, atar_empresa? }:
//     recalcula la propuesta y llama a conta_alta_erp10_codigo (ALT2, una transacción); si entra, trae a la empresa nueva las
//     RECIBIDAS y los OTROS GASTOS del ejercicio abierto y el anterior (conta_estimacion_traer_erp10, con la sesión de quien llama).
//     La modalidad la elige la persona: nunca se pone sola (módulos, solo si ERP10 lo lleva así). Con atar_empresa (el sí al freno 2) solo completa lo que falte.
// Solo el administrador del despacho. En una cuenta de demostración, no se entra (puerta.ts). Sin las claves de ERP10 del despacho, 409.
// Contesta 200 con el resultado o { error } en palabras (regla 8). En el registro, solo recuentos: nada de nombres, NIF ni importes.
//
// ALT7c1 (19/12): el cuerpo vive ahora en _shared/erp10AltaHacer.ts (hacerAlta), que también usará la edge de la noche; esta edge es la
// envoltura de día: comprueba quién llama y contesta lo mismo que antes.
//
// verify_jwt = true (config.toml).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10Alta } from "../_shared/erp10Despacho.ts";
import { codigoLimpio, FrenoErp10 } from "../_shared/erp10Cliente.ts";
import { hacerAlta, type Fila, type FuncionTraer } from "../_shared/erp10AltaHacer.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const EN_LA_DEMO = "En la demo no se entra en ERP10.";
const RPC_DE_DIA: Record<FuncionTraer, string> = { traer_erp10: "conta_estimacion_traer_erp10", traer_erp10_ingresos: "conta_estimacion_traer_erp10_ingresos", importar_empresa_erp10_bienes: "conta_importar_empresa_erp10_bienes" };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let b: Fila = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const despacho = typeof b.despacho === "string" && /^[0-9a-f-]{36}$/i.test(b.despacho) ? b.despacho : "";
  const codigo = codigoLimpio(b.codigo);
  const accion = b.accion === "ver" || b.accion === "dar_de_alta" ? b.accion : "";
  if (!despacho || !accion) return json({ error: "faltan despacho o accion (ver o dar_de_alta)" }, 400);
  if (!codigo) return json({ error: "Pon el código de la empresa en ERP10 (un número)." }, 400);
  const atarEmpresa = typeof b.atar_empresa === "string" && /^[0-9a-f-]{36}$/i.test(b.atar_empresa) ? b.atar_empresa : "";
  const regimen = b.regimen === "simplificada" || b.regimen === "normal" || b.regimen === "modulos" ? b.regimen : "";
  if (accion === "dar_de_alta" && !regimen && !atarEmpresa) return json({ error: "Elige la modalidad: no se pone sola." }, 400);

  const { data: admin } = await sb.rpc("current_user_es_admin_de", { p_account: despacho });
  if (admin !== true) return json({ error: "Solo el administrador del despacho da de alta empresas desde ERP10." }, 403);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data: es } = await srv.from("accounts").select("id").eq("id", despacho).not("tax_advisor_since", "is", null).is("deleted_at", null).maybeSingle();
  if (!es) return json({ error: "Esa cuenta no es un despacho." }, 403);
  if (!(await cuentaPuedeSalir(srv, despacho))) return json({ error: EN_LA_DEMO, demo: true }, 409);

  try {
    const c = await clienteErp10Alta(srv, despacho, codigo);
    if (!c) return json({ error: "Pon las claves de ERP10 del despacho en «Conexión con ERP10»." }, 409);

    const s = await hacerAlta({
      srv, cliente: c, quien: u.user.id, quienNombre: null, topeLecturaMs: 120_000, pasos: {},
      rpcTraer: (fn, args) => sb.rpc(RPC_DE_DIA[fn], args),
      leerActividades: (company) => sb.from("company_activity").select("id, iae_code, description, ended_on, erp10_number").eq("company_id", company),
    }, { despacho, codigo, accion, regimen, atarEmpresa, territorio: b.territorio, modelos: b.modelos });
    return json(s.body, s.status);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(JSON.stringify({ accion, fallo: e instanceof FrenoErp10 ? "freno" : "erp10" }));
    return json({ error: msg }, e instanceof FrenoErp10 ? 409 : 502);
  }
});
