// supabase/functions/conta-importar-empresa/index.ts
//
// A01 · Administración › «Importación empresa», como en ERP10. Recibe uno o varios .zip de
// «Exportación de datos de empresa» de ERP10 (multipart, campo «ficheros») y, de uno en uno, da de alta
// cada empresa INACTIVA en la cuenta del despacho con lo que trae: sus ejercicios, las subcuentas que usa,
// sus asientos (Contabilidad), sus bancos y la ficha de sus terceros. Devuelve el resultado de cada fichero.
// La lectura es pura (_shared/erp10Exportacion.ts); lo que escribe, las funciones de la base
// (20261211T0900 y las de la traída de Diez). Solo un administrador o gestor de la cuenta.
//
// A01b · Con «progreso=1» (Julio, 05/12 22:09: «que se vea cómo va»), contesta según avanza, en eventos
// (text/event-stream, una línea «data: {…}» por paso): leyendo, dando de alta (con la empresa), los asientos
// por tandas de 200 (hechos de cuántos) y, al final, el resultado de cada fichero. Sin «progreso», como antes.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { strFromU8, unzipSync } from "npm:fflate@0.8.2";
import initSqlJs from "npm:sql.js@1.10.3";
import { corsHeaders } from "../_shared/cors.ts";
import {
  aImportar, datosDeAlta, esSqlite, ErrorExportacion, ficherosDelZip, fraseResultado, leerCabecera, leerExportacion, MENSAJE_INTERBASE, regimenDeAlta,
  type Consulta, type EmpresaLeida,
} from "../_shared/erp10Exportacion.ts";
import { convertirAsiento } from "../_shared/diezMapeo.ts";
import { enTandas, ordenarAsientos, paraLaBase } from "../_shared/diezImportar.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MAX_FICHEROS = 50;
const MAX_BYTES = 40 * 1024 * 1024;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Resultado = { fichero: string; ok: boolean; texto: string; codigo?: number; empresa?: string; nif?: string; tipo?: string; company_id?: string };
/** A01b · Cómo va un fichero (lo que la pantalla pinta en su barra). */
type Paso =
  | { fichero: string; fase: "leyendo" }
  | { fichero: string; fase: "dando_de_alta"; empresa: string; nif?: string; tipo: string; asientos: number }
  | { fichero: string; fase: "asientos"; hechos: number; total: number }
  | { fichero: string; fase: "terceros" }
  | { fichero: string; fase: "fin"; resultado: Resultado };

let SQL: Awaited<ReturnType<typeof initSqlJs>> | null = null;
async function sqlite() {
  // En el edge runtime, locateFile con una URL se lee como ruta local («path not found»): el .wasm se descarga
  // aquí y se le pasa en binario (wasmBinary), una vez por instancia.
  if (!SQL) {
    const r = await fetch("https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.wasm");
    if (!r.ok) throw new Error(`no se ha podido cargar el lector de SQLite (HTTP ${r.status})`);
    SQL = await initSqlJs({ wasmBinary: new Uint8Array(await r.arrayBuffer()) });
  }
  return SQL;
}

function consulta(db: { exec: (s: string) => { columns: string[]; values: unknown[][] }[] }): Consulta {
  const tablas = (db.exec("select name from sqlite_master where type='table'")[0]?.values ?? []).map((v) => String(v[0]));
  return {
    tablas: () => tablas,
    filas: (t: string) => {
      if (!tablas.includes(t)) return [];
      const r = db.exec(`select * from "${t.replace(/"/g, "")}"`)[0];
      return r ? r.values.map((v) => Object.fromEntries(r.columns.map((k, i) => [k, v[i]]))) : [];
    },
  };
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

  const meta = (u.user.user_metadata ?? {}) as { full_name?: string; name?: string };
  const quien = String(meta.full_name ?? meta.name ?? u.user.email ?? "").trim() || null;
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await srv.rpc(fn, args);
    if (error) throw new ErrorExportacion(error.message);
    return data;
  };

  async function importarUno(f: File, avisar: (p: Paso) => void): Promise<Resultado> {
    const r: Resultado = { fichero: f.name, ok: false, texto: "" };
    let registro: string | null = null;
    try {
      avisar({ fichero: f.name, fase: "leyendo" });
      if (f.size > MAX_BYTES) throw new ErrorExportacion("Pasa de 40 MB: impórtala sola o pide ayuda.");
      let z: Record<string, Uint8Array>;
      try { z = unzipSync(new Uint8Array(await f.arrayBuffer())); } catch { throw new ErrorExportacion("No es un .zip de exportación de empresa de ERP10."); }
      const { sdm, sdb } = ficherosDelZip(Object.keys(z));
      const cab = leerCabecera(strFromU8(z[sdm]));
      r.codigo = cab.codigo; r.empresa = cab.nombre;
      if (!esSqlite(z[sdb])) throw new ErrorExportacion(MENSAJE_INTERBASE);
      const db = new (await sqlite()).Database(z[sdb]);
      let e: EmpresaLeida;
      try { e = leerExportacion(cab, consulta(db)); } finally { db.close(); }
      r.empresa = e.nombre; r.nif = e.nif; r.tipo = e.cabecera.aplicacion === "estimacion" ? "Estimación" : "Contabilidad";
      avisar({ fichero: f.name, fase: "dando_de_alta", empresa: e.nombre, nif: e.nif ?? undefined, tipo: r.tipo, asientos: e.apuntes.length });

      const alta = await rpc("conta_importar_empresa_erp10_alta", { p_account: cuenta, p_datos: datosDeAlta(e, f.name), p_quien: u.user.id, p_quien_nombre: quien }) as { company_id: string; run_id: string; registro_id: string };
      registro = alta.registro_id; r.company_id = alta.company_id;
      // AUT1 · El «Tipo de régimen», como ERP10: SDMCON plan general; SDMEST estimación directa. Solo si no tiene uno puesto
      // (una empresa que ya estaba conserva el suyo). Si la base aún no tiene la columna (sin la 0745), no para el alta.
      const regimen = regimenDeAlta(e.cabecera.aplicacion);
      if (regimen) {
        const { error: er } = await srv.from("company_tax_profile").update({ tax_regime: regimen })
          .eq("account_id", cuenta).eq("company_id", alta.company_id).is("tax_regime", null);
        if (er && !/tax_regime/.test(er.message)) throw new Error(`No se ha podido poner el tipo de régimen: ${er.message}`);
      }

      for (const y of e.ejercicios) await rpc("conta_diez_ejercicio", { p_company: alta.company_id, p_code: y.codigo, p_starts: y.inicio, p_ends: y.fin });
      // Los asientos: convertidos como los de Diez; los que no se convierten se cuentan, no se pierden en silencio.
      const convertidos = await Promise.all(e.apuntes.map((a) => convertirAsiento(a)));
      const asientos = ordenarAsientos(convertidos.flatMap((c) => ("ok" in c ? [c.ok] : [])));
      const rechazados = convertidos.flatMap((c) => ("rechazo" in c ? [c.rechazo] : []));
      const plan = aImportar(e, asientos);
      if (plan.subcuentas.length) await rpc("conta_diez_subcuentas", { p_company: alta.company_id, p_run: alta.run_id, p_cuentas: plan.subcuentas });
      let traidos = 0, yaEstaban = 0, hechos = 0; const rechazosBase: { clave: string; motivo: string }[] = [];
      avisar({ fichero: f.name, fase: "asientos", hechos: 0, total: asientos.length });
      for (const tanda of enTandas(asientos, 200)) {
        const x = await rpc("conta_diez_importar", { p_company: alta.company_id, p_run: alta.run_id, p_asientos: tanda.map(paraLaBase) }) as { traidos: number; yaEstaban: number; rechazados: { clave: string; motivo: string }[] };
        traidos += x.traidos; yaEstaban += x.yaEstaban; rechazosBase.push(...x.rechazados);
        hechos += tanda.length;
        avisar({ fichero: f.name, fase: "asientos", hechos, total: asientos.length });
      }
      avisar({ fichero: f.name, fase: "terceros" });
      const tb = await rpc("conta_importar_empresa_erp10_terceros", { p_company: alta.company_id, p_run: alta.run_id, p_bancos: e.bancos, p_terceros: plan.terceros }) as { bancos: number; bancosSinIban: number; terceros: number };

      const fallos = rechazados.length + rechazosBase.length;
      r.ok = true;
      r.texto = fraseResultado({ asientos: traidos + yaEstaban, ejercicios: e.ejercicios.map((y) => y.codigo), subcuentas: plan.subcuentas.length, libros: e.libros, aplicacion: e.cabecera.aplicacion! })
        + (fallos ? ` ${fallos} asientos no han entrado: mira el detalle.` : "");
      await rpc("conta_importar_empresa_erp10_fin", {
        p_registro: registro, p_ok: true, p_texto: r.texto,
        p_resultado: { ejercicios: e.ejercicios.length, subcuentas: plan.subcuentas.length, asientos: traidos, yaEstaban, bancos: tb.bancos, bancosSinIban: tb.bancosSinIban, terceros: tb.terceros, libros: e.libros, rechazados: [...rechazados, ...rechazosBase].slice(0, 200) },
      });
    } catch (err) {
      r.ok = false;
      r.texto = err instanceof ErrorExportacion ? err.message : `No se ha podido importar: ${(err as Error).message}`;
      if (registro) { try { await rpc("conta_importar_empresa_erp10_fin", { p_registro: registro, p_ok: false, p_texto: r.texto, p_resultado: {} }); } catch { /* lo dice r */ } }
      console.log(JSON.stringify({ fichero: f.name, error: r.texto }));
    }
    avisar({ fichero: f.name, fase: "fin", resultado: r });
    return r;
  }

  // A01b · Con progreso: cada paso sale en cuanto pasa (la pantalla mueve su barra); el último de cada fichero, su resultado.
  if (String(form.get("progreso") ?? "") === "1") {
    const cod = new TextEncoder();
    const cuerpo = new ReadableStream<Uint8Array>({
      async start(c) {
        const avisar = (p: Paso) => { try { c.enqueue(cod.encode(`data: ${JSON.stringify(p)}\n\n`)); } catch { /* la pantalla se ha ido: se sigue importando */ } };
        for (const f of ficheros) await importarUno(f, avisar);
        try { c.close(); } catch { /* ya cerrado */ }
      },
    });
    return new Response(cuerpo, { headers: { ...corsHeaders, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" } });
  }

  const resultados: Resultado[] = [];
  for (const f of ficheros) resultados.push(await importarUno(f, () => {}));
  return json({ ok: true, resultados });
});
