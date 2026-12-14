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
// (text/event-stream, una línea «data: {…}» por paso).
//
// IMP2 (13/12) · LA EMPRESA ENTERA Y COMPROBADA, Y POR TROZOS:
//   · Estimación: además del alta, sus LIBROS (actividades, recibidas, otros gastos, emitidas, otros ingresos), guardados,
//     con la clave y las funciones del REC1 (_shared/erp10Libros.ts; conta_estimacion_traer_erp10 y su hermana
//     conta_estimacion_traer_erp10_ingresos, 20261213T2015), CON LA SESIÓN DE QUIEN IMPORTA. Contabilidad: también sus
//     actividades (049).
//   · Al acabar, la COMPROBACIÓN: documento a documento, el fichero contra lo que hay en Sumied (conta_importar_empresa_
//     erp10_comprobar), sumado por libro, ejercicio y trimestre; los asientos por su clave; y cada tabla con filas del
//     fichero, con lo que es y si entra (_shared/erp10Inventario.ts). Lo que no cuadra va con su porqué (regla 8).
//   · «fase» (alta · asientos · libros · fin): cada trozo en su propia llamada, con su propio tope de memoria y CPU (los 546
//     de F3e y A20y). La pantalla las encadena con lo que devuelve cada una («siguiente» y «estado»). Sin «fase», todo en
//     una llamada, como antes.

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { strFromU8, unzipSync } from "npm:fflate@0.8.2";
import initSqlJs from "npm:sql.js@1.10.3";
import { corsHeaders } from "../_shared/cors.ts";
import {
  aImportar, datosDeAlta, esSqlite, ErrorExportacion, ficherosDelZip, fraseResultado, leerCabecera, leerExportacion, MENSAJE_INTERBASE, prefijoTablas, regimenDeAlta,
  type CabeceraSdm, type Consulta, type EmpresaLeida,
} from "../_shared/erp10Exportacion.ts";
import { convertirAsiento, claveDiez } from "../_shared/diezMapeo.ts";
import { enTandas, ordenarAsientos, paraLaBase } from "../_shared/diezImportar.ts";
import { comprobar, epigrafeCifras, fraseComprobacion, librosDelFichero, modelos130DelFichero, type Comprobacion, type DocSumied, type Fuera, type LibrosDelFichero } from "../_shared/erp10Libros.ts";
import { explicarTablas, type TablaExplicada } from "../_shared/erp10Inventario.ts";
import { fechaIso as fechaApi, grupoSumied } from "../_shared/erp10EstimacionTraer.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MAX_FICHEROS = 50;
const MAX_BYTES = 40 * 1024 * 1024;
/** El .SDB descomprimido (la muestra SDMCON: 155 KB de .zip, 2,3 MB de .SDB). Más, no cabe en la memoria de la función. */
const MAX_SDB = 160 * 1024 * 1024;
/** Por llamada de la fase «asientos»: como mucho estos asientos o este tiempo; lo demás, la llamada siguiente. */
const ASIENTOS_POR_LLAMADA = 2000;
const TOPE_MS = 100_000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Fase = "alta" | "asientos" | "libros" | "fin";
/** Lo que una fase deja a la siguiente (la pantalla lo devuelve tal cual; el servidor comprueba la empresa con su registro). */
interface Estado {
  company_id: string; run_id: string; registro_id: string
  asientos: { traidos: number; yaEstaban: number; rechazados: { clave: string; motivo: string }[] }
  libros: { textos: string[]; avisos: string[]; error: string | null }
  terceros: { bancos: number; bancosSinIban: number; terceros: number }
  actividades: { nuevas: number; atadas: number; ya: number; avisos: string[] }
}
interface LineaTabla { tabla: string; filas: number; que: string; estado: string; porque: string | null; rojo: boolean; enSumied?: number | null }
interface ComprobacionEmpresa {
  cuadra: boolean
  frase: string
  libros: Comprobacion | null
  asientos: { fichero: number; sumied: number; faltan: { clave: string; porque: string }[] } | null
  tablas: LineaTabla[]
  pagosSinAplicar: Record<string, number>
}
type Resultado = { fichero: string; ok: boolean; texto: string; codigo?: number; empresa?: string; nif?: string; tipo?: string; company_id?: string; comprobacion?: ComprobacionEmpresa }
type Paso =
  | { fichero: string; fase: "leyendo" }
  | { fichero: string; fase: "dando_de_alta"; empresa: string; nif?: string; tipo: string; asientos: number }
  | { fichero: string; fase: "asientos"; hechos: number; total: number }
  | { fichero: string; fase: "terceros" }
  | { fichero: string; fase: "libros"; texto: string }
  | { fichero: string; fase: "comprobando" }
  | { fichero: string; fase: "siguiente"; siguiente: Fase; desde?: number; estado: Estado }
  | { fichero: string; fase: "fin"; resultado: Resultado };

let SQL: Awaited<ReturnType<typeof initSqlJs>> | null = null;
async function sqlite() {
  if (!SQL) {
    const r = await fetch("https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.wasm");
    if (!r.ok) throw new Error(`no se ha podido cargar el lector de SQLite (HTTP ${r.status})`);
    SQL = await initSqlJs({ wasmBinary: new Uint8Array(await r.arrayBuffer()) });
  }
  return SQL;
}

type Db = { exec: (s: string) => { columns: string[]; values: unknown[][] }[]; close: () => void };
function consulta(db: Db): Consulta & { columnas: (t: string) => string[]; cuantas: (t: string) => number } {
  const tablas = (db.exec("select name from sqlite_master where type='table'")[0]?.values ?? []).map((v) => String(v[0]));
  const seguro = (t: string) => t.replace(/"/g, "");
  return {
    tablas: () => tablas,
    filas: (t: string) => {
      if (!tablas.includes(t)) return [];
      const r = db.exec(`select * from "${seguro(t)}"`)[0];
      return r ? r.values.map((v) => Object.fromEntries(r.columns.map((k, i) => [k, v[i]]))) : [];
    },
    columnas: (t: string) => (db.exec(`pragma table_info("${seguro(t)}")`)[0]?.values ?? []).map((v) => String(v[1])),
    cuantas: (t: string) => Number(db.exec(`select count(*) from "${seguro(t)}"`)[0]?.values?.[0]?.[0] ?? 0),
  };
}

/** Lo leído de un .zip: la empresa, sus libros (estimación), sus tablas explicadas y sus actividades. */
interface Leido { cab: CabeceraSdm; e: EmpresaLeida; libros: LibrosDelFichero | null; tablas: TablaExplicada[]; actividadesCon: Record<string, unknown>[]; /** M130 · Los 130 presentados en ERP10 (tabla 192). */ modelos130: ReturnType<typeof modelos130DelFichero> }

async function leerZip(f: File): Promise<Leido> {
  if (f.size > MAX_BYTES) throw new ErrorExportacion("Pasa de 40 MB: impórtala sola o pide ayuda.");
  let z: Record<string, Uint8Array>;
  try { z = unzipSync(new Uint8Array(await f.arrayBuffer())); } catch { throw new ErrorExportacion("No es un .zip de exportación de empresa de ERP10."); }
  const { sdm, sdb } = ficherosDelZip(Object.keys(z));
  const cab = leerCabecera(strFromU8(z[sdm]));
  if (!esSqlite(z[sdb])) throw new ErrorExportacion(MENSAJE_INTERBASE);
  if (z[sdb].length > MAX_SDB) throw new ErrorExportacion(`La empresa descomprimida ocupa ${Math.round(z[sdb].length / 1048576)} MB y la función no puede con más de ${MAX_SDB / 1048576}: pide ayuda para importarla.`);
  const db = new (await sqlite()).Database(z[sdb]) as unknown as Db;
  try {
    const c = consulta(db);
    const e = leerExportacion(cab, c);
    const pre = prefijoTablas(cab);
    const t = (n: string) => c.filas(`${pre}${n}`);
    const libros = cab.aplicacion === "estimacion" ? librosDelFichero(t) : null;
    const tablas = explicarTablas(pre, cab.aplicacion!, c.tablas().map((nombre) => ({ nombre, filas: c.cuantas(nombre), columnas: c.columnas(nombre) })));
    return { cab, e, libros, tablas, actividadesCon: cab.aplicacion === "contabilidad" ? t("049") : [], modelos130: cab.aplicacion === "estimacion" ? modelos130DelFichero(t) : [] };
  } finally { db.close(); }
}

/** Las actividades que van a la base: las de la 002 (estimación) o la 049 (contabilidad, mismas columnas). */
function actividadesParaLaBase(l: Leido) {
  if (l.libros) return l.libros.actividades;
  return l.actividadesCon.map((a) => ({
    numero: Math.trunc(Number(a.COD) || 0), seccion: ["1", "2", "3"].includes(String(a.TIP ?? "").trim()) ? String(a.TIP).trim() : null,
    epigrafe: epigrafeCifras(a.EPI), nombre: String(a.NOM ?? "").trim(), inicio: fechaApi(a.FECINI), fin: fechaApi(a.FECFIN),
    grupo_ingresos: grupoSumied(a.GRUING), grupo_gastos: grupoSumied(a.GRUGAS),
  })).filter((a) => a.numero > 0);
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
  let estadoDado: Estado | null = null;
  if (fase && fase !== "alta") {
    try { estadoDado = JSON.parse(String(form.get("estado") ?? "")) as Estado; } catch { return json({ error: "Falta el estado de la fase anterior." }, 400); }
  }

  const meta = (u.user.user_metadata ?? {}) as { full_name?: string; name?: string };
  const quien = String(meta.full_name ?? meta.name ?? u.user.email ?? "").trim() || null;
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const llamar = async (c: SupabaseClient, fn: string, args: Record<string, unknown>) => {
    const { data, error } = await c.rpc(fn, args);
    if (error) throw new ErrorExportacion(error.message);
    return data;
  };
  const rpc = (fn: string, args: Record<string, unknown>) => llamar(srv, fn, args);

  /** Que la empresa del estado sea la que dio de alta ESTE registro, en ESTA cuenta (el estado viene de la pantalla). */
  async function comprobarEstado(s: Estado | null): Promise<Estado> {
    if (!s || !/^[0-9a-f-]{36}$/i.test(String(s.company_id)) || !/^[0-9a-f-]{36}$/i.test(String(s.registro_id))) throw new ErrorExportacion("El estado de la fase anterior no es válido.");
    const { data } = await srv.from("conta_erp10_empresa_importada").select("id").eq("id", s.registro_id).eq("account_id", cuenta).eq("company_id", s.company_id).maybeSingle();
    if (!data) throw new ErrorExportacion("Esa empresa no la ha dado de alta esta importación.");
    return s;
  }

  async function faseAlta(f: File, l: Leido, avisar: (p: Paso) => void): Promise<Estado> {
    const e = l.e;
    const tipo = e.cabecera.aplicacion === "estimacion" ? "Estimación" : "Contabilidad";
    avisar({ fichero: f.name, fase: "dando_de_alta", empresa: e.nombre, nif: e.nif ?? undefined, tipo, asientos: e.apuntes.length });
    const alta = await rpc("conta_importar_empresa_erp10_alta", { p_account: cuenta, p_datos: datosDeAlta(e, f.name), p_quien: u!.user.id, p_quien_nombre: quien }) as { company_id: string; run_id: string; registro_id: string };
    const regimen = regimenDeAlta(e.cabecera.aplicacion);
    if (regimen) {
      const { error: er } = await srv.from("company_tax_profile").update({ tax_regime: regimen })
        .eq("account_id", cuenta).eq("company_id", alta.company_id).is("tax_regime", null);
      if (er && !/tax_regime/.test(er.message)) throw new Error(`No se ha podido poner el tipo de régimen: ${er.message}`);
    }
    for (const y of e.ejercicios) await rpc("conta_diez_ejercicio", { p_company: alta.company_id, p_code: y.codigo, p_starts: y.inicio, p_ends: y.fin });
    const convertidos = await Promise.all(e.apuntes.map((a) => convertirAsiento(a)));
    const asientos = ordenarAsientos(convertidos.flatMap((c) => ("ok" in c ? [c.ok] : [])));
    const plan = aImportar(e, asientos);
    if (plan.subcuentas.length) await rpc("conta_diez_subcuentas", { p_company: alta.company_id, p_run: alta.run_id, p_cuentas: plan.subcuentas });
    avisar({ fichero: f.name, fase: "terceros" });
    const tb = await rpc("conta_importar_empresa_erp10_terceros", { p_company: alta.company_id, p_run: alta.run_id, p_bancos: e.bancos, p_terceros: plan.terceros }) as Estado["terceros"];
    // Las actividades, con la sesión de quien importa (la base mira que pueda escribir en la empresa).
    let act: Estado["actividades"] = { nuevas: 0, atadas: 0, ya: 0, avisos: [] };
    const acts = actividadesParaLaBase(l);
    if (acts.length) {
      const x = await llamar(sb, "conta_importar_empresa_erp10_actividades", { p_company: alta.company_id, p_actividades: acts }) as { nuevas: number; atadas: number; ya: number; avisos: string[] };
      act = { nuevas: x.nuevas, atadas: x.atadas, ya: x.ya, avisos: x.avisos ?? [] };
    }
    return {
      company_id: alta.company_id, run_id: alta.run_id, registro_id: alta.registro_id,
      asientos: { traidos: 0, yaEstaban: 0, rechazados: convertidos.flatMap((c) => ("rechazo" in c ? [c.rechazo] : [])) },
      libros: { textos: [], avisos: [], error: null }, terceros: tb, actividades: act,
    };
  }

  async function faseAsientos(f: File, l: Leido, s: Estado, desdeN: number, avisar: (p: Paso) => void, sinTope: boolean): Promise<number | null> {
    const convertidos = await Promise.all(l.e.apuntes.map((a) => convertirAsiento(a)));
    const asientos = ordenarAsientos(convertidos.flatMap((c) => ("ok" in c ? [c.ok] : [])));
    const t0 = Date.now();
    let hechos = desdeN;
    avisar({ fichero: f.name, fase: "asientos", hechos, total: asientos.length });
    for (const tanda of enTandas(asientos.slice(desdeN), 200)) {
      const x = await rpc("conta_diez_importar", { p_company: s.company_id, p_run: s.run_id, p_asientos: tanda.map(paraLaBase) }) as { traidos: number; yaEstaban: number; rechazados: { clave: string; motivo: string }[] };
      s.asientos.traidos += x.traidos; s.asientos.yaEstaban += x.yaEstaban; s.asientos.rechazados.push(...x.rechazados);
      hechos += tanda.length;
      avisar({ fichero: f.name, fase: "asientos", hechos, total: asientos.length });
      if (!sinTope && hechos < asientos.length && (hechos - desdeN >= ASIENTOS_POR_LLAMADA || Date.now() - t0 > TOPE_MS)) return hechos;
    }
    s.asientos.rechazados = s.asientos.rechazados.slice(0, 500);
    return null;
  }

  async function faseLibros(f: File, l: Leido, s: Estado, avisar: (p: Paso) => void) {
    if (!l.libros) return;
    const lb = l.libros;
    try {
      // El mapa de actividades: el mismo que dejó el alta (la base lo vuelve a dar: ya están, no se duplican).
      const m = await llamar(sb, "conta_importar_empresa_erp10_actividades", { p_company: s.company_id, p_actividades: lb.actividades }) as { actividades: { numero: number; actividad_id: string }[]; avisos: string[] };
      const mapa = (m.actividades ?? []).map((a) => ({ numero: a.numero, actividad_id: a.actividad_id }));
      const g = await llamar(sb, "conta_estimacion_traer_erp10", { p_company: s.company_id, p_recibidas: lb.recibidas, p_otros: lb.otrosGastos, p_actividades: mapa, p_ensayo: false, p_quien_nombre: quien }) as { texto: string; avisos: string[] };
      avisar({ fichero: f.name, fase: "libros", texto: g.texto });
      const i = await llamar(sb, "conta_estimacion_traer_erp10_ingresos", { p_company: s.company_id, p_emitidas: lb.emitidas, p_otros: lb.otrosIngresos, p_actividades: mapa, p_ensayo: false, p_quien_nombre: quien }) as { texto: string; avisos: string[] };
      avisar({ fichero: f.name, fase: "libros", texto: i.texto });
      // M130 · Los 130 presentados en ERP10: de ellos sale la casilla 05 en Sumied. Que no entren no para los libros: se dice.
      const textos = [g.texto, i.texto];
      const avisosModelos: string[] = [];
      try {
        const md = await llamar(sb, "conta_modelo_traer_erp10", { p_company: s.company_id, p_modelos: l.modelos130, p_quien_nombre: quien }) as { texto: string };
        avisar({ fichero: f.name, fase: "libros", texto: md.texto });
        textos.push(md.texto);
      } catch (x) {
        avisosModelos.push(`Los modelos 130 de ERP10 no han entrado (${x instanceof Error ? x.message : String(x)}): la casilla 05 del 130 no los contará.`);
      }
      s.libros = { textos, avisos: [...(m.avisos ?? []), ...(g.avisos ?? []), ...(i.avisos ?? []), ...avisosModelos].slice(0, 500), error: null };
    } catch (err) {
      // Que no entren los libros no deshace el alta: se dice, en rojo, en la comprobación.
      // En palabras del usuario: un fallo de la base (una función o una tabla que falta) no sale con su nombre técnico.
      const m = err instanceof Error ? err.message : String(err);
      s.libros = { textos: [], avisos: [], error: /function|schema|relation|column|permission|does not exist/i.test(m) ? "Sumied aún no está preparado para traer los libros de esta empresa: avísanos" : m };
    }
  }

  async function comprobarEmpresa(l: Leido, s: Estado): Promise<ComprobacionEmpresa> {
    let libros: Comprobacion | null = null;
    if (l.libros) {
      const { data, error } = await sb.rpc("conta_importar_empresa_erp10_comprobar", { p_company: s.company_id });
      if (error) throw new ErrorExportacion(`No se ha podido comprobar lo importado: ${error.message}`);
      const enSumied = ((data ?? []) as DocSumied[]).map((d) => ({ ...d, total: Number(d.total) }));
      const fuera: Fuera[] = [...l.libros.fuera];
      const avisos = s.libros.error ? [] : s.libros.avisos;
      libros = comprobar(l.libros.documentos, enSumied, fuera, avisos);
      if (s.libros.error) for (const x of libros.lineas) for (const y of x.faltan) if (y.porque.startsWith("no está en Sumied")) y.porque = `los libros no han entrado: ${s.libros.error}`;
    }
    // Los asientos: los del fichero, por su clave, contra los de Sumied de esta empresa (external_program «diez»).
    let asientos: ComprobacionEmpresa["asientos"] = null;
    if (l.e.apuntes.length) {
      const claves = new Set<string>();
      for (let desdeFila = 0; ; desdeFila += 1000) {
        const { data, error } = await srv.from("journal_entry").select("external_year, external_series, external_number")
          .eq("account_id", cuenta).eq("company_id", s.company_id).eq("external_program", "diez").range(desdeFila, desdeFila + 999);
        if (error) throw new ErrorExportacion(`No se han podido contar los asientos: ${error.message}`);
        for (const r of (data ?? []) as Record<string, unknown>[]) claves.add(`${r.external_year}/${r.external_series}/${r.external_number}`);
        if ((data ?? []).length < 1000) break;
      }
      const motivo = new Map(s.asientos.rechazados.map((r) => [r.clave, r.motivo]));
      const faltan = l.e.apuntes.map((a) => claveDiez(a)).filter((k) => !claves.has(k)).map((k) => ({ clave: k, porque: motivo.get(k) ?? "no está en Sumied y no se sabe por qué" }));
      asientos = { fichero: l.e.apuntes.length, sumied: l.e.apuntes.length - faltan.length, faltan: faltan.slice(0, 200) };
    }
    const tablas: LineaTabla[] = l.tablas.map((t) => ({ ...t }));
    const pagos = l.libros?.pagos.sinAplicar ?? {};
    const rojoTablas = tablas.some((t) => t.rojo);
    const cuadraLibros = libros ? libros.cuadra : true;
    const cuadraAsientos = asientos ? asientos.faltan.length === 0 : true;
    const partes: string[] = [];
    if (libros) partes.push(fraseComprobacion(libros));
    if (asientos) partes.push(asientos.faltan.length ? `${asientos.sumied} de ${asientos.fichero} asientos.` : `${asientos.fichero} asientos, igual que en ERP10.`);
    if (rojoTablas) partes.push(`${tablas.filter((t) => t.rojo).length} ${tablas.filter((t) => t.rojo).length === 1 ? "tabla con datos que Sumied no trae" : "tablas con datos que Sumied no trae"}: mira el detalle.`);
    if (s.libros.error) partes.push(`Los libros no han entrado: ${s.libros.error}`);
    return { cuadra: cuadraLibros && cuadraAsientos && !rojoTablas && !s.libros.error, frase: partes.join(" "), libros, asientos, tablas, pagosSinAplicar: pagos };
  }

  async function faseFin(f: File, l: Leido, s: Estado, avisar: (p: Paso) => void): Promise<Resultado> {
    avisar({ fichero: f.name, fase: "comprobando" });
    const comp = await comprobarEmpresa(l, s);
    const texto = `${fraseResultado({ asientos: s.asientos.traidos + s.asientos.yaEstaban, ejercicios: l.e.ejercicios.map((y) => y.codigo), subcuentas: aImportar(l.e, []).subcuentas.length, libros: l.e.libros, aplicacion: l.e.cabecera.aplicacion! })} ${comp.frase}`.trim();
    await rpc("conta_importar_empresa_erp10_fin", {
      p_registro: s.registro_id, p_ok: true, p_texto: texto,
      p_resultado: { ejercicios: l.e.ejercicios.length, asientos: s.asientos.traidos, yaEstaban: s.asientos.yaEstaban, bancos: s.terceros.bancos, bancosSinIban: s.terceros.bancosSinIban,
        terceros: s.terceros.terceros, libros: l.e.libros, actividades: s.actividades, rechazados: s.asientos.rechazados.slice(0, 200), comprobacion: comp },
    });
    return { fichero: f.name, ok: true, texto, codigo: l.cab.codigo, empresa: l.e.nombre, nif: l.e.nif, tipo: l.e.cabecera.aplicacion === "estimacion" ? "Estimación" : "Contabilidad", company_id: s.company_id, comprobacion: comp };
  }

  /** Un fichero: una fase (con «fase») o todas seguidas (sin ella, como antes). */
  async function importarUno(f: File, avisar: (p: Paso) => void): Promise<Resultado | null> {
    const r: Resultado = { fichero: f.name, ok: false, texto: "" };
    let s: Estado | null = null;
    try {
      avisar({ fichero: f.name, fase: "leyendo" });
      const l = await leerZip(f);
      r.codigo = l.cab.codigo; r.empresa = l.e.nombre; r.nif = l.e.nif; r.tipo = l.e.cabecera.aplicacion === "estimacion" ? "Estimación" : "Contabilidad";
      const asientosTotal = l.e.apuntes.length;
      const tras = (x: Fase): Fase | null => x === "alta" ? (asientosTotal ? "asientos" : l.libros ? "libros" : "fin") : x === "asientos" ? (l.libros ? "libros" : "fin") : x === "libros" ? "fin" : null;
      if (!fase) {
        s = await faseAlta(f, l, avisar);
        await faseAsientos(f, l, s, 0, avisar, true);
        await faseLibros(f, l, s, avisar);
        const fin = await faseFin(f, l, s, avisar);
        avisar({ fichero: f.name, fase: "fin", resultado: fin });
        return fin;
      }
      if (fase === "alta") s = await faseAlta(f, l, avisar);
      else s = await comprobarEstado(estadoDado);
      if (fase === "asientos") {
        const quedan = await faseAsientos(f, l, s, desde, avisar, false);
        if (quedan != null) { avisar({ fichero: f.name, fase: "siguiente", siguiente: "asientos", desde: quedan, estado: s }); return null; }
      }
      if (fase === "libros") await faseLibros(f, l, s, avisar);
      if (fase === "fin") {
        const fin = await faseFin(f, l, s, avisar);
        avisar({ fichero: f.name, fase: "fin", resultado: fin });
        return fin;
      }
      avisar({ fichero: f.name, fase: "siguiente", siguiente: tras(fase)!, estado: s });
      return null;
    } catch (err) {
      r.ok = false;
      r.texto = err instanceof ErrorExportacion ? err.message : `No se ha podido importar: ${(err as Error).message}`;
      const reg = s?.registro_id ?? estadoDado?.registro_id;
      if (reg) { try { await rpc("conta_importar_empresa_erp10_fin", { p_registro: reg, p_ok: false, p_texto: r.texto, p_resultado: {} }); } catch { /* lo dice r */ } }
      r.company_id = s?.company_id;
      console.log(JSON.stringify({ fichero: f.name, fase, error: r.texto }));
      avisar({ fichero: f.name, fase: "fin", resultado: r });
      return r;
    }
  }

  if (String(form.get("progreso") ?? "") === "1") {
    const cod = new TextEncoder();
    const cuerpo = new ReadableStream<Uint8Array>({
      async start(c) {
        const avisar = (p: Paso) => { try { c.enqueue(cod.encode(`data: ${JSON.stringify(p)}\n\n`)); } catch { /* la pantalla se ha ido */ } };
        for (const f of ficheros) await importarUno(f, avisar);
        try { c.close(); } catch { /* ya cerrado */ }
      },
    });
    return new Response(cuerpo, { headers: { ...corsHeaders, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache" } });
  }

  const resultados: Resultado[] = [];
  const pasos: Paso[] = [];
  for (const f of ficheros) { const x = await importarUno(f, (p) => { if (p.fase === "siguiente") pasos.push(p); }); if (x) resultados.push(x); }
  return json({ ok: true, resultados, siguientes: pasos });
});
