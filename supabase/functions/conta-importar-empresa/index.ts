// supabase/functions/conta-importar-empresa/index.ts
//
// A01 · Administración › «Importación empresa», como en ERP10. Recibe uno o varios .zip de
// «Exportación de datos de empresa» de ERP10 (multipart, campo «ficheros») y, de uno en uno, da de alta
// cada empresa INACTIVA en la cuenta del despacho con lo que trae: sus ejercicios, las subcuentas que usa,
// sus asientos (Contabilidad), sus bancos, la ficha de sus terceros y, en Estimación, sus libros. Solo un
// administrador o gestor de la cuenta.
//
// A01b · Con «progreso=1», contesta según avanza, en eventos (text/event-stream, una línea «data: {…}» por paso).
// IMP2 (13/12) · La empresa entera y comprobada, por fases (alta · asientos · libros · fin), cada una en su llamada.
// IMP3 (14/12) · Los libros, en TROZOS (fase «libros» con «trozo» = N), cada uno en su llamada, y cada llamada lee solo lo que
//   necesita: con el fichero de la autónoma (21.176 emitidas) la función se caía con «CPU Time exceeded» antes de dar de alta
//   nada. Si un trozo se para, lo dice («parado») con lo que hay que mandar para seguir. Lo que hace cada fase vive en
//   _shared/erp10ImportarEmpresa.ts (la misma que se pasa en local contra el fichero de verdad); aquí, la sesión, el formulario
//   y la base con supabase-js.
// IMP4 (14/12) · Si la empresa ya está en el despacho, el alta no escribe nada y contesta «pregunta»; la respuesta «sí» llega
//   como «existente» (el id de esa empresa) en la llamada del alta, y los libros van a ella sin darla de alta.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import initSqlJs from "npm:sql.js@1.10.3";
import { corsHeaders } from "../_shared/cors.ts";
import { ErrorExportacion } from "../_shared/erp10Exportacion.ts";
import { importador, type Base, type Estado, type Fase, type Paso, type Resultado } from "../_shared/erp10ImportarEmpresa.ts";
import { abrirZip } from "../_shared/erp10AbrirZip.ts";
import type { DocSumied } from "../_shared/erp10Libros.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MAX_FICHEROS = 50;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

let SQL: Awaited<ReturnType<typeof initSqlJs>> | null = null;
async function sqlite() {
  if (!SQL) {
    const r = await fetch("https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.wasm");
    if (!r.ok) throw new Error(`no se ha podido cargar el lector de SQLite (HTTP ${r.status})`);
    SQL = await initSqlJs({ wasmBinary: new Uint8Array(await r.arrayBuffer()) });
  }
  return SQL as unknown as { Database: new (b: Uint8Array) => unknown };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let form: FormData;
  try { form = await req.formData(); } catch { return json({ error: "Manda los ficheros como formulario (campo «ficheros»)." }, 400); }
  const cuenta = String(form.get("account_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(cuenta)) return json({ error: "Falta el despacho (account_id)." }, 400);
  const { data: puede } = await sb.rpc("current_user_is_admin_or_manager_of", { p_account_id: cuenta });
  if (puede !== true) return json({ error: "Solo un administrador o gestor del despacho importa empresas." }, 403);
  const ficheros = form.getAll("ficheros").filter((f): f is File => f instanceof File);
  if (!ficheros.length) return json({ error: "No ha llegado ningún fichero." }, 400);
  if (ficheros.length > MAX_FICHEROS) return json({ error: `Como mucho ${MAX_FICHEROS} ficheros de una vez.` }, 400);
  const faseRaw = String(form.get("fase") ?? "");
  const fase: Fase | null = faseRaw === "alta" || faseRaw === "asientos" || faseRaw === "libros" || faseRaw === "fin" ? faseRaw : null;
  if (faseRaw && !fase) return json({ error: "fase: alta, asientos, libros o fin." }, 400);
  if (fase && ficheros.length !== 1) return json({ error: "Por fases, un fichero por llamada." }, 400);
  const desde = Math.max(0, Math.trunc(Number(form.get("desde") ?? 0)) || 0);
  const trozo = Math.max(0, Math.trunc(Number(form.get("trozo") ?? 0)) || 0);
  const existenteRaw = String(form.get("existente") ?? "");
  if (existenteRaw && (fase !== "alta" || !/^[0-9a-f-]{36}$/i.test(existenteRaw))) return json({ error: "existente: el id de la empresa, solo en la fase alta." }, 400);
  const existente = existenteRaw || null;
  let estado: Estado | null = null;
  if (fase && fase !== "alta") {
    try { estado = JSON.parse(String(form.get("estado") ?? "")) as Estado; } catch { return json({ error: "Falta el estado de la fase anterior." }, 400); }
  }

  const meta = (u.user.user_metadata ?? {}) as { full_name?: string; name?: string };
  const quien = String(meta.full_name ?? meta.name ?? u.user.email ?? "").trim() || null;
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const llamar = async (c: SupabaseClient, fn: string, args: Record<string, unknown>) => {
    const { data, error } = await c.rpc(fn, args);
    if (error) throw new ErrorExportacion(error.message);
    return data;
  };
  const base: Base = {
    servicio: (fn, args) => llamar(srv, fn, args),
    usuario: (fn, args) => llamar(sb, fn, args),
    registroEs: async (registroId, companyId) => {
      const { data } = await srv.from("conta_erp10_empresa_importada").select("id").eq("id", registroId).eq("account_id", cuenta).eq("company_id", companyId).maybeSingle();
      return !!data;
    },
    ponerRegimen: async (companyId, regimen) => {
      const { error } = await srv.from("company_tax_profile").update({ tax_regime: regimen }).eq("account_id", cuenta).eq("company_id", companyId).is("tax_regime", null);
      if (error && !/tax_regime/.test(error.message)) throw new Error(`No se ha podido poner el tipo de régimen: ${error.message}`);
    },
    documentosEnSumied: async (companyId) => {
      const out: DocSumied[] = [];
      for (let desdeFila = 0; ; desdeFila += 1000) {
        const { data, error } = await srv.rpc("conta_importar_empresa_erp10_comprobar", { p_company: companyId })
          .order("tipo").order("ejercicio").order("actividad").order("numero").range(desdeFila, desdeFila + 999);
        if (error) throw new ErrorExportacion(`No se ha podido comprobar lo importado: ${error.message}`);
        out.push(...((data ?? []) as DocSumied[]));
        if ((data ?? []).length < 1000) break;
      }
      return out;
    },
    clavesAsientos: async (companyId) => {
      // Con orden: sin él, cada página de 1.000 podía repetir asientos y saltarse otros, y la comprobación daba por perdidos
      // unos que sí estaban (23/12: «5458 de 6222», con los 6.222 dentro).
      const claves = new Set<string>();
      for (let desdeFila = 0; ; desdeFila += 1000) {
        const { data, error } = await srv.from("journal_entry").select("external_year, external_series, external_number")
          .eq("account_id", cuenta).eq("company_id", companyId).eq("external_program", "diez")
          .order("id").range(desdeFila, desdeFila + 999);
        if (error) throw new ErrorExportacion(`No se han podido contar los asientos: ${error.message}`);
        for (const r of (data ?? []) as Record<string, unknown>[]) claves.add(`${r.external_year}/${r.external_series}/${r.external_number}`);
        if ((data ?? []).length < 1000) break;
      }
      return claves;
    },
    avance: async (registroId, avance) => {
      await srv.from("conta_erp10_empresa_importada").update({ resultado: { avance } }).eq("id", registroId).eq("account_id", cuenta).eq("estado", "importando");
    },
    aMedias: async (codigo) => {
      const { data } = await srv.from("conta_erp10_empresa_importada").select("id, creado_en, resultado").eq("account_id", cuenta).eq("codigo", codigo).eq("estado", "importando")
        .order("creado_en", { ascending: false }).limit(1).maybeSingle();
      if (!data) return null;
      const en = (data.resultado as { avance?: { en?: string } } | null)?.avance?.en;
      return { registro_id: String(data.id), ultimo: String(en ?? data.creado_en) };
    },
  };
  const imp = importador(base, { cuenta, usuarioId: u.user.id, quien, abrir: (b) => abrirZip(b, sqlite) });
  const uno = async (f: File, avisar: (p: Paso) => void) => imp.importarUno(f.name, new Uint8Array(await f.arrayBuffer()), { fase, desde, trozo, estado, existente }, avisar);

  if (String(form.get("progreso") ?? "") === "1") {
    const cod = new TextEncoder();
    const cuerpo = new ReadableStream<Uint8Array>({
      async start(c) {
        const avisar = (p: Paso) => { try { c.enqueue(cod.encode(`data: ${JSON.stringify(p)}\n\n`)); } catch { /* la pantalla se ha ido */ } };
        for (const f of ficheros) await uno(f, avisar);
        try { c.close(); } catch { /* ya cerrado */ }
      },
    });
    return new Response(cuerpo, { headers: { ...corsHeaders, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" } });
  }

  const resultados: Resultado[] = [];
  const pasos: Paso[] = [];
  for (const f of ficheros) { const x = await uno(f, (p) => { if (p.fase === "siguiente" || p.fase === "parado" || p.fase === "pregunta") pasos.push(p); }); if (x) resultados.push(x); }
  return json({ ok: true, resultados, siguientes: pasos });
});
