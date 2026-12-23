// supabase/functions/conta-erp10-cuadre/index.ts
//
// CN2a (18/12) · EL CUADRE NOCTURNO SUMIED ↔ ERP10 (REGLA 1 de Julio: espejos, al céntimo, sin «aceptar»). Los cuatro libros de los
// autónomos en estimación: emitidas (CN2a) y, desde CN2b (19/12), recibidas, otros gastos y otros ingresos (erp10CuadreSumiedLibros.ts).
// Las casillas del 303 y del 130 (nivel 2) = CN3b, 19/12 (erp10CuadreCasillas.ts). Especificación:
// /mnt/project-files/autonomos/cuadre_erp10/CN_especificacion.md (§2 nivel 1, §3 y §4), con la decisión del coordinador (18/12): el lado
// Sumied se lee en TypeScript, del LIBRO (el que alimenta el 303 y el 130), con las piezas de la salida a ERP10 (erp10CuadreSumied.ts).
//
// Dos maneras de llamarla:
//   · el cron (conta_erp10_cuadre_despertar, cada 5 min de 03:00 a 06:55 de Madrid, con x-cron-secret del Vault): reserva la siguiente
//     empresa sin su noche cerrada (conta_erp10_cuadre_reservar), la cuadra, guarda y suelta; así hasta el tope de tiempo. Al acabar,
//     conta_erp10_cuadre_avisar manda UN correo si hay diferencias o una empresa no se pudo cuadrar.
//   · «Cuadrar ahora» (con la sesión de quien llama, sin correo): { company_id } → esa empresa, ahora; deja su pasada «ahora» y contesta
//     con la frase de lo que ha quedado (regla 8).
// verify_jwt = false (la sesión se comprueba aquí, y solo recuentos van al registro: nunca importes, NIF ni nombres).
//
// ERP10 SOLO SE LEE (escribir: false). Una empresa que no se lee entera, o que ERP10 contesta raro, queda «no_se_pudo» con su motivo
// (3 intentos por noche): nunca «cuadra» con datos a medias.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10 } from "../_shared/erp10Despacho.ts";
import { comparar, docsDeErp10, LIBROS_CUADRE, recuentos, type DiferenciaCuadre, type DocCuadre, type LibroCuadre } from "../_shared/erp10Cuadre.ts";
import { leerOtrosSumied, leerRecibidasSumied } from "../_shared/erp10CuadreSumiedLibros.ts";
import { actividadDelCuadre, leerEmitidasSumied, leerReglasEmitidas } from "../_shared/erp10CuadreSumied.ts";
import { rutaDelEjercicio } from "../_shared/erp10EstimacionTraer.ts";
import { ejerciciosACuadrar, filasParaGuardar } from "../_shared/erp10CuadreNoche.ts";
import { cuadrarCasillas, leerPara130 } from "../_shared/erp10CuadreCasillas.ts";
import { ErrorErp10 } from "../_shared/erp10Cliente.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const TOPE_MS = 60_000; // no se empieza otra empresa pasados 60 s (la función muere a los 150 s; 23/12: con 40 s solo cabían 1–3 empresas por vuelta de 5 min y no llegaban las ~230 de la noche)
const CAIDAS_SEGUIDAS = 2; // 23/12: con ERP10 caído cada empresa gastaba ~90 s en sus timeouts; a la segunda caída seguida se corta la vuelta y se reintenta en la siguiente
const LIMITE_MS = 135_000; // la función muere a los 150 s: antes, se corta con su motivo
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Los cuatro libros de estimación de ERP10 (solo GET). CN2b: recibidas y «otros» se suman a las emitidas.
const RUTA_ERP10: Record<LibroCuadre, string> = {
  emitida: "/api/facturasestimaciones/emitidas",
  recibida: "/api/facturasestimaciones/recibidas",
  otro_ingreso: "/api/otros/ingresos",
  otro_gasto: "/api/otros/gastos",
};

type Reserva = { company_id: string; account_id: string; codigo_erp10: string; noche: string; intento: number };
type Resultado = { estado: "cuadra" | "no_cuadra" | "no_se_pudo"; diferencias: number; recuentos: Record<string, number>; motivo?: string; modulos?: boolean; erp10Caido?: boolean };

/** Una causa que se dice tal cual en «no se pudo cuadrar» (sin datos de nadie). */
class NoSePudo extends Error {}

// deno-lint-ignore no-explicit-any
async function cuadrarEmpresa(srv: any, r0: Reserva, origen: "noche" | "ahora"): Promise<Resultado> {
  let r = r0;
  const t0 = Date.now();
  const hayTiempo = (donde: string) => { if (Date.now() - t0 > LIMITE_MS) throw new NoSePudo(`Se acabó el tiempo (${donde}).`); };
  const companyId = r.company_id, accountId = r.account_id;
  const empezado = new Date().toISOString();
  const guardarCaida = async (motivo: string) => {
    const { error } = await srv.rpc("conta_erp10_cuadre_guardar", { p_pasada: { company_id: companyId, noche: r.noche, origen, estado: "no_se_pudo", motivo: motivo.slice(0, 300), intento: r.intento, empezado_en: empezado }, p_filas: [] });
    if (error) console.error(`conta-erp10-cuadre · no se ha podido apuntar la caída (${error.message})`);
  };
  try {
    if (!(await cuentaPuedeSalir(srv, accountId))) throw new NoSePudo("La cuenta no sale a ERP10 (demo o pausada).");
    const ctx0 = await leerReglasEmitidas(srv, accountId, companyId);
    const actividad = actividadDelCuadre(ctx0);
    if (actividad == null) throw new NoSePudo("La empresa no lleva el libro de ingresos en ERP10 (falta el modo o la actividad en Salida a ERP10) ni tiene una actividad principal con su número de ERP10.");
    const ctx = { ...ctx0, modo: { ...ctx0.modo, actividad: String(actividad) } };
    // En módulos (estimación objetiva) se cuadran los libros, no las casillas: su 303 y su 131 salen de los datos-base, que ERP10 no da.
    const { data: perfil, error: ep } = await srv.from("company_tax_profile").select("tax_regime").eq("account_id", accountId).eq("company_id", companyId).maybeSingle();
    if (ep) throw new Error("No se ha podido leer el régimen de la empresa.");
    const modulos = (perfil as { tax_regime?: string | null } | null)?.tax_regime === "objetiva";
    const puerto = await clienteErp10(srv, accountId, companyId, { escribir: false });
    if (!puerto) throw new NoSePudo("No hay conexión con ERP10 para esta empresa.");

    const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
    const ejercicios = ejerciciosACuadrar(hoy);
    const todasSumied: DocCuadre[] = [], todasErp10: DocCuadre[] = [], difs: DiferenciaCuadre[] = [];
    // CN3b · Lo presentado y las llegadas, antes de leer: la fecha de un gasto en el 130 depende de ello.
    const { para130, presentados130 } = await leerPara130(srv, accountId, companyId, ejercicios);
    const ctxLibros = { actividades: ctx.actividades, actividadPorDefecto: actividad, para130 };
    for (const ej of ejercicios) {
      for (const libro of LIBROS_CUADRE) {
        // ERP10, entero: las páginas de todo el ejercicio (si el filtro da 400, sin filtro y nos quedamos con el año). `todas` comprueba el total.
        const ruta = RUTA_ERP10[libro];
        let filas: Record<string, unknown>[];
        try { filas = await puerto.cliente.todas<Record<string, unknown>>(rutaDelEjercicio(ruta, ej, true), undefined, true); }
        catch (e) {
          if ((e as { status?: number }).status !== 400) throw e;
          filas = await puerto.cliente.todas<Record<string, unknown>>(rutaDelEjercicio(ruta, 0, false), undefined, true);
        }
        // Las de otro año, fuera; las que no traen ejercicio entero se quedan (salen como «sin clave de ERP10»).
        filas = filas.filter((f) => { const x = Number(f.Ejercicio); return !Number.isInteger(x) || x === ej; });
        hayTiempo(`leído el libro ${libro} de ERP10 del ${ej}`);
        const erp10 = docsDeErp10(libro, filas);
        const sumied = libro === "emitida" ? await leerEmitidasSumied(srv, accountId, companyId, ej, ctx)
          : libro === "recibida" ? await leerRecibidasSumied(srv, accountId, companyId, ej, ctxLibros)
          : await leerOtrosSumied(srv, accountId, companyId, ej, libro === "otro_gasto" ? "gasto" : "ingreso", ctxLibros);
        // Nunca «cuadra» con un libro a medias: si Sumied tiene documentos con su número de ERP10 y ERP10 no devuelve ninguno, contesta raro.
        if (filas.length === 0 && sumied.some((d) => d.numero != null)) throw new NoSePudo(`ERP10 ha devuelto 0 documentos del libro ${libro} del ${ej} y Sumied tiene de ERP10: se reintenta.`);
        hayTiempo(`leído el libro ${libro} de Sumied del ${ej}`);
        todasSumied.push(...sumied); todasErp10.push(...erp10.docs);
        difs.push(...comparar(sumied, erp10.docs), ...erp10.sinClave.map((d) => ({ ...d, ejercicio: ej })));
      }
    }

    // CN3b · Nivel 2: las casillas del 303 y del 130 de cada trimestre (Sumied frente a «según ERP10»).
    const cas = modulos ? { difs: [], casillas303: 0, casillas130: 0, presentados303: new Set<string>() } : await cuadrarCasillas({
      srv, accountId, companyId, ejercicios, hoy, sumied: todasSumied, erp10: todasErp10, presentados130,
      actividadPorDefectoId: ctx.reglas.actividadPorDefecto?.id ?? null, actividadesIds: ctx.actividades.map((x) => x.id), inicios: ctx.actividades.map((x) => x.inicio || null), hayTiempo,
    });
    difs.push(...cas.difs);

    // Trimestres ya presentados (130 y 303; en módulos, el 131): la diferencia en uno de ellos es la más grave.
    const presentados = new Set<string>();
    if (modulos) {
      const { data: p131, error: e131 } = await srv.from("conta_modelo_fraccionado").select("ejercicio, trimestre").eq("account_id", accountId).eq("company_id", companyId)
        .eq("modelo", "131").eq("estado", "presentado").in("ejercicio", ejercicios);
      if (e131) throw new Error("No se han podido leer los 131 presentados.");
      for (const p of (p131 ?? []) as { ejercicio: number; trimestre: number }[]) presentados.add(`${p.ejercicio}-${p.trimestre}`);
    }
    for (const p of presentados130) presentados.add(`${p.ejercicio}-${p.trimestre}`);

    const rec = { ...recuentos(todasSumied, todasErp10, difs), ...(modulos ? {} : { "modelo303.casillas": cas.casillas303, "modelo130.casillas": cas.casillas130 }) };
    const { data: g, error: eg } = await srv.rpc("conta_erp10_cuadre_guardar", {
      p_pasada: { company_id: companyId, noche: r.noche, origen, ejercicios, niveles: modulos ? [1] : [1, 2], libros: modulos ? [...LIBROS_CUADRE] : [...LIBROS_CUADRE, "modelo303", "modelo130"], recuentos: rec, intento: r.intento, empezado_en: empezado },
      p_filas: filasParaGuardar(difs, presentados, cas.presentados303),
    });
    if (eg) throw new NoSePudo(`No se ha podido guardar la pasada: ${eg.message}`);
    // En módulos nadie vuelve a mirar las casillas: lo que quedara abierto de cuando iba en directa se cierra, o saldría cada noche.
    if (modulos) {
      const { error: ec } = await srv.from("conta_erp10_cuadre_diferencia").update({ resuelta_en: r.noche }).eq("account_id", accountId).eq("company_id", companyId)
        .in("libro", ["modelo303", "modelo130"]).is("resuelta_en", null);
      if (ec) console.error(`conta-erp10-cuadre · no se han podido cerrar las casillas de antes de módulos (${ec.code ?? "?"})`);
    }
    const estado = (g as { estado: Resultado["estado"] }).estado;
    return { estado, diferencias: difs.length, recuentos: rec, modulos };
  } catch (e) {
    // Al motivo (y al correo) solo van los textos propios; de cualquier otro fallo, una frase genérica (el detalle, al registro sin datos).
    const motivo = e instanceof NoSePudo ? e.message : "Error leyendo ERP10 o Sumied (mira el registro de la función).";
    // 20/12: solo el nombre no dejaba saber dónde falla (el 22 caía siempre). Se añade DÓNDE (las líneas de la pila, sin la primera, que
    // lleva el mensaje): ficheros y números de línea, ningún dato.
    if (!(e instanceof NoSePudo)) {
      const donde = e instanceof Error && e.stack ? e.stack.split("\n").slice(1, 5).map((l) => l.trim()).join(" | ") : "";
      console.error(`conta-erp10-cuadre · ${e instanceof Error ? e.name : "error"} · ${donde}`);
    }
    // 23/12 · Si ERP10 no contesta (500, timeout), no es culpa de la empresa: no gasta uno de sus 3 intentos (si no, una mala hora de ERP10 la dejaba sin cuadrar toda la noche).
    const erp10Caido = e instanceof ErrorErp10 || (e instanceof Error && e.name === "TimeoutError");
    if (erp10Caido) r = { ...r, intento: 1 };
    await guardarCaida(motivo);
    return { estado: "no_se_pudo", diferencias: 0, recuentos: {}, motivo, erp10Caido };
  } finally {
    await srv.rpc("conta_erp10_cuadre_liberar", { p_company: companyId });
  }
}

Deno.serve(async (req) => {
  // «Cuadrar ahora» se llama desde el navegador: sin la respuesta al OPTIONS el navegador ni siquiera manda el POST (20/12).
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  const deCron = !!esperado && (req.headers.get("x-cron-secret") ?? "") === esperado;

  // ── «Cuadrar ahora»: con la sesión de quien llama; la base comprueba que la empresa es de su cuenta (conta_erp10_cuadre_ver). ──
  if (!deCron) {
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json({ error: "no autorizado" }, 401);
    let body: { company_id?: string } = {};
    try { body = await req.json(); } catch { /* sin cuerpo */ }
    const companyId = typeof body.company_id === "string" ? body.company_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(companyId)) return json({ error: "falta company_id" }, 400);
    const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u, error: eu } = await sb.auth.getUser();
    if (eu || !u?.user) return json({ error: "no autorizado" }, 401);
    const { error: ev } = await sb.rpc("conta_erp10_cuadre_ver", { p_company: companyId });
    if (ev) return json({ error: "esa empresa no es de tu cuenta" }, 403);
    const { data: res, error: er } = await srv.rpc("conta_erp10_cuadre_reservar", { p_company: companyId });
    if (er) return json({ error: "no se ha podido reservar la pasada" }, 500);
    if (!res) return json({ error: "esta empresa se está cuadrando ahora mismo (o no tiene la salida a ERP10 encendida): vuelve a intentarlo en unos minutos" }, 409);
    const out = await cuadrarEmpresa(srv, res as Reserva, "ahora");
    const lado = (l: string) => LIBROS_CUADRE.reduce((n, x) => n + (out.recuentos[`${x}.${l}`] ?? 0), 0);
    const docs = lado("sumied") + lado("erp10");
    const texto = out.estado === "no_se_pudo" ? `No se ha podido cuadrar: ${out.motivo}`
      : out.estado === "cuadra" ? `Cuadrado de nuevo: 0 diferencias en ${lado("sumied")} documentos de Sumied y ${lado("erp10")} de ERP10 (emitidas, recibidas y otros)${out.modulos ? ". Su 303 y su 131 de módulos no se comparan con ERP10: ERP10 no da sus datos-base" : " y sus casillas del 303 y del 130"}.`
      : `No cuadra: ${out.diferencias} diferencias (${docs} documentos mirados).`;
    console.log(`conta-erp10-cuadre · ahora ${JSON.stringify({ estado: out.estado, diferencias: out.diferencias })}`);
    return json({ ...out, texto });
  }

  // ── La noche ──
  const t0 = Date.now();
  const r = { cuadran: 0, no_cuadran: 0, no_se_pudo: 0, aviso: "", erp10_caido: false };
  try {
    let caidas = 0;
    for (let i = 0; i < 20 && Date.now() - t0 < TOPE_MS; i++) {
      const { data: res, error } = await srv.rpc("conta_erp10_cuadre_reservar", {});
      if (error) throw new Error(`no se ha podido reservar: ${error.message}`);
      if (!res) break;
      const out = await cuadrarEmpresa(srv, res as Reserva, "noche");
      caidas = out.erp10Caido ? caidas + 1 : 0;
      if (caidas >= CAIDAS_SEGUIDAS) { r.erp10_caido = true; console.log("conta-erp10-cuadre · ERP10 no contesta: se corta la vuelta y se reintenta en la siguiente"); }
      if (out.estado === "cuadra") r.cuadran++; else if (out.estado === "no_cuadra") r.no_cuadran++; else r.no_se_pudo++;
      console.log(`conta-erp10-cuadre · noche ${JSON.stringify({ estado: out.estado, diferencias: out.diferencias, ...out.recuentos })}`);
      if (r.erp10_caido) break;
    }
    // El correo de la noche: la base solo lo manda si ya no queda ninguna empresa por cuadrar, una vez, y con diferencias o caídas.
    const { data: av, error: ea } = await srv.rpc("conta_erp10_cuadre_avisar", {});
    if (ea) console.error(`conta-erp10-cuadre · el aviso no ha salido (${ea.message})`);
    else r.aviso = String((av as { motivo?: string } | null)?.motivo ?? "");
    return json(r);
  } catch (e) {
    console.error(`conta-erp10-cuadre · ${e instanceof Error ? e.message : String(e)}`);
    return json({ error: "no se ha podido cuadrar" }, 500);
  }
});
