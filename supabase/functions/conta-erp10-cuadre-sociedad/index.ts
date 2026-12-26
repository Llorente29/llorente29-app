// supabase/functions/conta-erp10-cuadre-sociedad/index.ts
//
// CN5a y CN5b (22/12) · EL CUADRE DE CADA NOCHE DE UNA SOCIEDAD (QBO) CON ERP10, al céntimo: facturas emitidas y recibidas una a una, cobros y
// pagos, los demás asientos y el saldo de cada cuenta. Julio, 22/12: «CEGID y SUMIED tienen que tener los mismos datos constantemente». La
// comparación, en _shared/erp10CuadreSociedad.ts (facturas) y _shared/erp10CuadreAsientos.ts (asientos y saldos); el lado de Sumied, en
// conta_erp10_cuadre_sociedad_emitidas, _recibidas, _asientos, _frenados y _cobros. CN5c: y las emitidas que faltan en los dos lados
// (_shared/erp10CuadreSaltos.ts), por los saltos de numeración y por la facturación de Cegid (DiezREC), que también SOLO SE LEE.
//
// ERP10 tarda en dar las facturas y los asientos de un año, y esta función muere a los 150 s: se lee POR MEDIOS MESES, cada uno se guarda al leerlo
// (conta_erp10_cuadre_sociedad_mes) y solo se compara cuando están todos, en la llamada siguiente a la última lectura (comparar dos años gasta
// casi toda la CPU que tiene una llamada). Nunca «cuadra» con datos a medias.
//
//   · el cron (conta_erp10_cuadre_sociedad_despertar, cada 3 min de 03:00 a 06:50 de Madrid, con x-cron-secret): sigue donde se quedó la
//     noche; al acabar, compara, guarda y llama al correo de la noche, que es el mismo del cuadre de autónomos (uno por noche).
//   · «Cuadrar ahora» (con la sesión): { company_id, nueva } (nueva, en la primera llamada: empieza de cero) lee lo que quepa y contesta { terminado: false, hechos, total }; la pantalla la
//     vuelve a llamar hasta { terminado: true, texto }. Mira el año en curso (y en enero también el anterior).
//   · CN6 (26/12) · las sociedades dadas de alta desde ERP10: su cron (conta_erp10_cuadre_traidas_despertar, de 00:00 a 02:55, con {cola: "traidas"})
//     las trae por turno, varias en una llamada si caben. Se leen por trozos según las líneas de cada mes (trozosPorLineas): una de catorce
//     asientos no necesita cuarenta y ocho viajes. De ellas no se miran los saltos de numeración: aquí se compara Sumied con ERP10.
// verify_jwt = false (la sesión se comprueba aquí). Al registro, solo recuentos: nunca importes, NIF, números ni nombres.
// ERP10 SOLO SE LEE (escribir: false).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10 } from "../_shared/erp10Despacho.ts";
import { type ClienteErp10, FrenoErp10 } from "../_shared/erp10Cliente.ts";
import { apunteT, facturaT, type ResumenT } from "../_shared/erp10Traer.ts";
import { leerResumen } from "../_shared/erp10LeerSociedad.ts";
import { ejerciciosACuadrar } from "../_shared/erp10CuadreNoche.ts";
import { claveErp10, cuadrarEmitidas, cuadrarFacturas, deFacturaT, empezandoPor, facturasDesde, repartirFacturas, trozosDeLectura, trozosPorLineas, type EmitidaSumied } from "../_shared/erp10CuadreSociedad.ts";
import { faltanEnLosDos, type FacturaDeCegid } from "../_shared/erp10CuadreSaltos.ts";
import { ponerCopiaAlDia } from "../_shared/cegidCopia.ts";
import { cuadrarAsientos, deApunteT, emparejarAsientos, fraseDelCuadre, type AsientoSumied, type CobroSinAsiento, type TrozoConAsientos } from "../_shared/erp10CuadreAsientos.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const LIMITE_MS = 130_000; // a los 130 s se deja lo que se esté leyendo, para apuntar la vuelta y soltar la reserva: la función muere a los 150
const FACTURAS_MS = 45_000; // lo más que se espera por las facturas de un trozo (lo normal son 12 s); si no llegan, se pasa al siguiente y se vuelve a él después
const ASIENTOS_MS = 60_000; // y por sus asientos (unos 9 s por página de 200)
const CEGID_MS = 40_000; // y por lo nuevo de la facturación de Cegid (lo normal es una página por serie, y casi todas vacías)
const FRENADOS_POR_VEZ = 50; // la regla de la salida se pregunta asiento a asiento, y es lenta
const MINIMO_MS = 20_000; // con menos tiempo que esto no se empieza otro
const RESUMEN_MS = 30_000; // y por las líneas de cada mes (unos 2 s por año)
const OTRA_MS = 60_000; // CN6 · con menos tiempo que esto no se empieza otra sociedad en la misma llamada
const ASIENTOS_POR_VEZ = 1_500; // CN6 · hasta aquí se compara en la misma llamada que lee, y se pasa a otra: comparar gasta CPU (QBO, 17.000, casi toda)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const aaaammdd = (iso: string) => iso.replaceAll("-", "");

type Reserva = { company_id: string; account_id: string; noche: string; intento: number };
type Resultado = { leidos?: number; terminado: boolean; hechos: number; total: number; estado?: "cuadra" | "no_cuadra" | "no_se_pudo"; texto?: string; recuentos?: Record<string, number> };

/** Lo que tarde `p`, y como mucho hasta el límite de la vuelta: null si se acabó el tiempo. */
async function conLimite<T>(p: Promise<T>, hasta: number): Promise<T | null> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  p.catch(() => {}); // si se deja a medias, su fallo ya no es de nadie
  try { return await Promise.race([p, new Promise<null>((ok) => { reloj = setTimeout(() => ok(null), Math.max(0, hasta - Date.now())); })]); }
  finally { clearTimeout(reloj); }
}

/** Una causa que se dice tal cual (sin datos de nadie). */
class NoSePudo extends Error {}

type Trozo = { desde: string; hasta: string };
type Fila = Record<string, unknown>;

/** Todas las filas de una ruta, o por qué no se ha podido (una frase sin datos de nadie). Las claves que no valen paran la vuelta. */
async function leerFilas(cliente: ClienteErp10, ruta: string, cual: string, hasta: number, sinOrden?: string): Promise<Fila[] | string> {
  let filas: Fila[] | null;
  // Entero o nada: `estricto` comprueba el total que dice ERP10 y que no vuelva a la primera página.
  try { filas = await conLimite(cliente.todas<Fila>(ruta, undefined, true), hasta); }
  catch (e) {
    const st = (e as { status?: number }).status;
    if (st === 401 || st === 403 || e instanceof FrenoErp10) throw e;
    // Si ERP10 no sabe ordenar eso, sin orden: lo repetido se nota igual.
    if (sinOrden && (st === 400 || st === 500) && hasta - Date.now() > MINIMO_MS) return await leerFilas(cliente, sinOrden, cual, hasta);
    return st ? `ERP10 falla (${st}) al dar ${cual}.` : `ERP10 no contesta al pedirle ${cual}.`;
  }
  return filas ?? `ERP10 tarda demasiado en dar ${cual}.`;
}

const rutaDe = (que: "facturas" | "apuntes", t: Trozo, orden: boolean) =>
  `/api/${que}?$filter=${encodeURIComponent(`Fecha ge ${aaaammdd(t.desde)} and Fecha le ${aaaammdd(t.hasta)}`)}${orden ? `&$orderby=${encodeURIComponent("Serie,Documento")}` : ""}`;
const desdeEl = (t: Trozo) => `del ${t.desde.slice(8)}/${t.desde.slice(5, 7)}/${t.desde.slice(0, 4)} en adelante`;
type Facturas = Omit<TrozoConAsientos, "asientos">;

async function leerFacturas(cliente: ClienteErp10, t: Trozo, hasta: number): Promise<Facturas | string> {
  const cual = `las facturas ${desdeEl(t)}`;
  const leidoEn = new Date().toISOString();
  // Con $orderby: sin él, las páginas de ERP10 se pisan (medido el 22/12 en QBO: en enero, 22 facturas salían dos veces y otras 22, ninguna).
  const filas = await leerFilas(cliente, rutaDe("facturas", t, true), cual, hasta);
  if (typeof filas === "string") return filas;
  // Si entra una factura mientras se leen las páginas, ERP10 las corre: una sale dos veces y otra no sale. El total cuadra igual. Se mira en
  // todas, emitidas y recibidas juntas: la repetida puede ser de unas y la que no sale, de las otras.
  const todas = filas.map(facturaT), claves = todas.map((f) => claveErp10(deFacturaT(f)));
  if (new Set(claves).size !== claves.length) return `ERP10 ha dado una factura dos veces al leer ${cual} (estaban entrando).`;
  return { ...t, leidoEn, ...repartirFacturas(todas) };
}

async function leerAsientos(cliente: ClienteErp10, f: Facturas, hasta: number): Promise<TrozoConAsientos | string> {
  const cual = `los asientos ${desdeEl(f)}`;
  const filas = await leerFilas(cliente, rutaDe("apuntes", f, true), cual, hasta, rutaDe("apuntes", f, false));
  if (typeof filas === "string") return filas;
  const asientos = filas.map(apunteT).map(deApunteT);
  if (new Set(asientos.map((a) => `${a.k}|${a.f}`)).size !== asientos.length) return `ERP10 ha dado un asiento dos veces al leer ${cual} (estaban entrando).`;
  // Una factura siempre tiene su asiento: si no viene ninguno, ERP10 ha contestado a medias.
  if (!asientos.length && f.emitidas.length + (f.recibidas ?? []).length > 0) return `ERP10 ha dado facturas y ningún asiento al leer ${cual}.`;
  return { ...f, asientos };
}

/** CN6 · Las líneas de cada mes según ERP10, o por qué no se ha podido. Las claves que no valen paran la vuelta. */
async function resumenDe(cliente: ClienteErp10, ejercicios: readonly number[], hasta: number): Promise<ResumenT[]> {
  try {
    const x = await conLimite(leerResumen({ get: (ruta, ms) => cliente.get(ruta, ms) }, ejercicios.map(String)), hasta);
    if (x) return x.filas;
  } catch (e) {
    const st = (e as { status?: number }).status;
    if (st === 401 || st === 403 || e instanceof FrenoErp10) throw e;
    throw new NoSePudo(st ? `ERP10 falla (${st}) al dar las líneas de cada mes.` : "ERP10 no contesta al pedirle las líneas de cada mes.");
  }
  throw new NoSePudo("ERP10 tarda demasiado en dar las líneas de cada mes.");
}

// deno-lint-ignore no-explicit-any
async function cuadrarSociedad(srv: any, r: Reserva, origen: "noche" | "ahora", nueva = false, t0 = Date.now()): Promise<Resultado> {
  const empezado = new Date().toISOString(); // t0 es el de la llamada, que puede llevar varias
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const ejercicios = origen === "noche" || hoy.slice(5, 7) === "01" ? ejerciciosACuadrar(hoy) : [Number(hoy.slice(0, 4))];
  let trozos = trozosDeLectura(ejercicios, hoy);
  let leidos: TrozoConAsientos[] = [];
  try {
    if (!(await cuentaPuedeSalir(srv, r.account_id))) throw new NoSePudo("La cuenta no sale a ERP10 (demo o pausada).");
    const { data: op, error: eo } = await srv.rpc("conta_erp10_cuadre_sociedad_opciones", { p_company: r.company_id });
    if (eo) throw new NoSePudo(`No se ha podido leer cómo se cuadra: ${eo.message}`);
    const { traida, facturas_desde: desdeDia } = op as { traida: boolean; facturas_desde: string | null };
    const conectar = async () => {
      const p = await clienteErp10(srv, r.account_id, r.company_id, { escribir: false });
      if (!p) throw new NoSePudo("No hay conexión con ERP10 para esta empresa.");
      return p;
    };
    let puerto: Awaited<ReturnType<typeof conectar>> | null = null;
    if (traida) {
      puerto = await conectar();
      trozos = trozosPorLineas(ejercicios, await resumenDe(puerto.cliente, ejercicios, Date.now() + Math.min(RESUMEN_MS, LIMITE_MS - (Date.now() - t0))));
    }
    const { data: ya, error: ey } = await srv.rpc("conta_erp10_cuadre_sociedad_meses", { p_company: r.company_id, p_origen: origen, p_noche: r.noche, p_nueva: nueva });
    if (ey) throw new NoSePudo(`No se ha podido leer por dónde iba el cuadre: ${ey.message}`);
    // Uno leído antes de CN5b no lleva sus asientos: se vuelve a leer.
    leidos = ((ya ?? []) as TrozoConAsientos[]).filter((x) => Array.isArray(x.asientos) && trozos.some((t) => t.desde === x.desde && t.hasta === x.hasta));
    const faltan = trozos.filter((t) => !leidos.some((x) => x.desde === t.desde && x.hasta === t.hasta));

    const alEmpezar = leidos.length;
    if (faltan.length) {
      puerto ??= await conectar();
      // ERP10 falla a ratos (22/12, primera pasada real: esperas de más de 90 s, 400 y 500 pasajeros). Un trozo que falla no para la vuelta: se
      // sigue con los demás y se vuelve a él mientras quede tiempo. Solo si en toda la vuelta no se lee nada se dice que no se ha podido.
      let fallo = "";
      const facturas = new Map<string, Facturas>(); // las de un trozo cuyos asientos han fallado: no se vuelven a pedir en esta vuelta
      let pendientes = empezandoPor(faltan, Math.floor(t0 / 60_000)); // cada vuelta, por otro: uno que no contesta no tapa a los demás
      while (pendientes.length && LIMITE_MS - (Date.now() - t0) > MINIMO_MS) {
        const otraVez: typeof faltan = [];
        for (const t of pendientes) {
          const queda = LIMITE_MS - (Date.now() - t0);
          if (queda <= MINIMO_MS) { otraVez.push(t); continue; }
          const f = facturas.get(t.desde) ?? await leerFacturas(puerto.cliente, t, Date.now() + Math.min(FACTURAS_MS, queda));
          if (typeof f === "string") { fallo = f; otraVez.push(t); continue; }
          facturas.set(t.desde, f);
          const r2 = await leerAsientos(puerto.cliente, f, Date.now() + Math.min(ASIENTOS_MS, LIMITE_MS - (Date.now() - t0)));
          if (typeof r2 === "string") { fallo = r2; otraVez.push(t); continue; }
          const { error } = await srv.rpc("conta_erp10_cuadre_sociedad_mes_guardar", { p_company: r.company_id, p_origen: origen, p_noche: r.noche, p_trozo: r2 });
          if (error) throw new NoSePudo(`No se ha podido guardar lo leído: ${error.message}`);
          leidos.push(r2);
        }
        pendientes = otraVez;
        if (pendientes.length) await new Promise((ok) => setTimeout(ok, 1500));
      }
      if (pendientes.length) {
        if (fallo) console.log(`conta-erp10-cuadre-sociedad · ${pendientes.length} trozos por leer · último fallo: ${fallo}`);
        if (leidos.length > alEmpezar) return { terminado: false, hechos: leidos.length, total: trozos.length };
        throw new NoSePudo(fallo || "ERP10 va demasiado lento.");
      }
    }

    const cuantos = leidos.reduce((a, t) => a + t.asientos.length, 0);
    // Lo último se acaba de leer: se compara en la llamada siguiente, con su CPU entera. Una pequeña, en esta.
    if (faltan.length && !(traida && cuantos <= ASIENTOS_POR_VEZ && LIMITE_MS - (Date.now() - t0) > MINIMO_MS)) return { terminado: false, hechos: leidos.length, total: trozos.length };

    // Todo leído: ahora Sumied (después de ERP10, para que nada recién emitido salga como «de más» en ERP10).
    const lee = async <T>(fn: string, que: string, args: Record<string, unknown>): Promise<T[]> => {
      const { data, error } = await srv.rpc(fn, { p_company: r.company_id, ...args });
      if (error) throw new NoSePudo(`No se han podido leer ${que} de Sumied: ${error.message}`);
      return (data ?? []) as T[];
    };
    const fechas = { p_desde: trozos[0].desde, p_hasta: trozos[trozos.length - 1].hasta };
    const emitidas = await lee<EmitidaSumied>("conta_erp10_cuadre_sociedad_emitidas", "las facturas emitidas", fechas);
    if (emitidas.length > 0 && leidos.every((t) => t.emitidas.length === 0)) throw new NoSePudo("ERP10 ha devuelto 0 facturas emitidas y Sumied tiene: se reintenta.");
    const recibidas = await lee<EmitidaSumied>("conta_erp10_cuadre_sociedad_recibidas", "las facturas recibidas", fechas);
    const asientos: AsientoSumied[] = [];
    for (const ej of ejercicios) asientos.push(...await lee<AsientoSumied>("conta_erp10_cuadre_sociedad_asientos", `los asientos de ${ej}`, { p_desde: `${ej}-01-01`, p_hasta: `${ej}-12-31` }));
    if (asientos.length > 0 && leidos.every((t) => t.asientos.length === 0)) throw new NoSePudo("ERP10 ha devuelto 0 asientos y Sumied tiene: se reintenta.");
    const cobros = await lee<CobroSinAsiento>("conta_erp10_cuadre_sociedad_cobros", "los cobros", fechas);
    // CN5c · Lo que falta en los dos lados. Si la facturación de Cegid no contesta, el cuadre no se para: se mira en la copia que haya, y se dice.
    // CN6 · De una traída no se mira: ni factura con Cegid desde aquí, ni un número que se salta su cliente es una diferencia entre los dos.
    const copia = () => lee<FacturaDeCegid>("conta_erp10_cuadre_sociedad_cegid", "las facturas copiadas de Cegid", { p_ejercicios: ejercicios });
    let deCegid = traida ? [] : await copia();
    const cegid = traida ? { estado: "sin_conexion" as const, nuevas: 0 } : await conLimite(ponerCopiaAlDia(srv, r.account_id, r.company_id, ejercicios, deCegid, Date.now() + CEGID_MS), Date.now() + CEGID_MS + 5_000)
      ?? { estado: "fallo" as const, motivo: "tarda demasiado", nuevas: 1 };
    if (cegid.estado === "fallo") console.log(`conta-erp10-cuadre-sociedad · la facturación de Cegid ${cegid.motivo}: se mira en la copia`);
    if (cegid.nuevas) deCegid = await copia();
    const parejas = emparejarAsientos(asientos, leidos);
    // De los que no están en ERP10, los que una regla de la salida todavía no deja pasar.
    const sueltos = parejas.soloSumied.filter((x) => x.origen === "sumied").map((x) => x.id);
    const frenados = new Map<string, string>();
    for (let i = 0; i < sueltos.length; i += FRENADOS_POR_VEZ) {
      for (const f of await lee<{ id: string; motivo: string }>("conta_erp10_cuadre_sociedad_frenados", "las reglas de la salida", { p_asientos: sueltos.slice(i, i + FRENADOS_POR_VEZ) })) frenados.set(f.id, f.motivo);
    }

    const f = facturasDesde(desdeDia, [emitidas, recibidas], leidos);
    const ce = cuadrarEmitidas(f.deSumied[0], f.trozos), cr = cuadrarFacturas("recibida", f.deSumied[1], f.trozos, new Set(frenados.keys()));
    const ca = cuadrarAsientos(parejas, [ce.dichas, cr.dichas], frenados, cobros);
    const cs = traida ? { diferencias: [], recuentos: {} } : faltanEnLosDos(ejercicios, emitidas, leidos, deCegid);
    const diferencias = [...ce.diferencias, ...cs.diferencias, ...cr.diferencias, ...ca.diferencias];
    const recuentos = {
      ...ce.recuentos, ...cs.recuentos, ...cr.recuentos, ...ca.recuentos, "emitida.diferencias": ce.diferencias.length + cs.diferencias.length,
      "emitida.cegid_sin_leer": cegid.estado === "fallo" ? 1 : 0, diferencias: diferencias.length,
      ...(f.antes ? { "factura.antes": f.antes, "factura.desde": Number(aaaammdd(desdeDia!)) } : {}),
    };
    const { data: g, error: eg } = await srv.rpc("conta_erp10_cuadre_sociedad_cerrar", {
      p_pasada: {
        company_id: r.company_id, noche: r.noche, origen, ejercicios, niveles: [1], libros: ["emitida", "recibida", "cobro", "asiento"], recuentos, intento: r.intento,
        empezado_en: empezado, saldos: ca.saldos, esperan: ca.esperan,
      },
      p_filas: diferencias,
    });
    if (eg) throw new NoSePudo(`No se ha podido guardar la pasada: ${eg.message}`);
    return { terminado: true, leidos: cuantos, hechos: trozos.length, total: trozos.length, estado: (g as { estado: "cuadra" | "no_cuadra" }).estado, texto: fraseDelCuadre(recuentos, ejercicios), recuentos };
  } catch (e) {
    const motivo = e instanceof NoSePudo || e instanceof FrenoErp10 ? e.message : "Error leyendo ERP10 o Sumied (mira el registro de la función).";
    if (!(e instanceof NoSePudo)) {
      const donde = e instanceof Error && e.stack ? e.stack.split("\n").slice(1, 5).map((l) => l.trim()).join(" | ") : "";
      console.error(`conta-erp10-cuadre-sociedad · ${e instanceof Error ? e.name : "error"} ${(e as { status?: number })?.status ?? ""} · ${donde}`);
    }
    // Los meses ya leídos se quedan: la vuelta siguiente sigue desde ahí.
    const { error } = await srv.rpc("conta_erp10_cuadre_guardar", { p_pasada: { company_id: r.company_id, noche: r.noche, origen, estado: "no_se_pudo", motivo: motivo.slice(0, 300), intento: r.intento }, p_filas: [] });
    if (error) console.error(`conta-erp10-cuadre-sociedad · no se ha podido apuntar la caída (${error.message})`);
    return { terminado: true, hechos: leidos.length, total: trozos.length, estado: "no_se_pudo", texto: `No se ha podido cuadrar: ${motivo}` };
  } finally {
    await srv.rpc("conta_erp10_cuadre_liberar", { p_company: r.company_id });
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  const deCron = !!esperado && (req.headers.get("x-cron-secret") ?? "") === esperado;

  if (!deCron) {
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json({ error: "no autorizado" }, 401);
    let body: { company_id?: string; nueva?: boolean } = {};
    try { body = await req.json(); } catch { /* sin cuerpo */ }
    const companyId = typeof body.company_id === "string" ? body.company_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(companyId)) return json({ error: "falta company_id" }, 400);
    const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u, error: eu } = await sb.auth.getUser();
    if (eu || !u?.user) return json({ error: "no autorizado" }, 401);
    const { error: ev } = await sb.rpc("conta_erp10_cuadre_ver", { p_company: companyId });
    if (ev) return json({ error: "esa empresa no es de tu cuenta" }, 403);
    const { data: es, error: ee } = await srv.rpc("conta_erp10_cuadre_es_sociedad", { p_company: companyId });
    if (ee || es !== true) return json({ error: "esta empresa no es una sociedad que se cuadre con ERP10" }, 400);
    const { data: res, error: er } = await srv.rpc("conta_erp10_cuadre_sociedad_reservar", { p_company: companyId });
    if (er) return json({ error: "no se ha podido reservar la pasada" }, 500);
    if (!res) return json({ error: "esta empresa se está cuadrando ahora mismo: vuelve a intentarlo en unos minutos" }, 409);
    const out = await cuadrarSociedad(srv, res as Reserva, "ahora", body.nueva === true);
    console.log(`conta-erp10-cuadre-sociedad · ahora ${JSON.stringify({ terminado: out.terminado, hechos: out.hechos, total: out.total, estado: out.estado, ...out.recuentos })}`);
    return json(out);
  }

  // ── La noche: una sociedad por llamada, lo que quepa. Las traídas, que suelen ser pequeñas, las que quepan ──
  try {
    const t0 = Date.now();
    const cuerpo = await req.json().catch(() => null) as { cola?: string } | null;
    const traidas = cuerpo?.cola === "traidas";
    const { data: ps, error } = await srv.rpc(traidas ? "conta_erp10_cuadre_traidas_pendientes" : "conta_erp10_cuadre_sociedades_pendientes", {});
    if (error) throw new Error(`no se han podido leer las sociedades por cuadrar: ${error.message}`);
    let out: Resultado | null = null;
    let hechas = 0, asientos = 0;
    for (const p of (ps ?? []) as { company_id: string; intentos: number }[]) {
      const { data: res, error: er } = await srv.rpc("conta_erp10_cuadre_sociedad_reservar", { p_company: p.company_id });
      if (er) throw new Error(`no se ha podido reservar: ${er.message}`);
      // Otra vuelta la está cuadrando. En la cola de las traídas eso para la llamada: pg_net puede soltar juntas varias que esperaban (26/12), y si
      // cada una siguiera con la siguiente sociedad, ERP10 se leería desde dos sitios a la vez.
      if (!res && traidas) break;
      if (!res) continue;
      out = await cuadrarSociedad(srv, { ...(res as Reserva), intento: Number(p.intentos) + 1 }, "noche", false, t0);
      console.log(`conta-erp10-cuadre-sociedad · noche ${JSON.stringify({ terminado: out.terminado, hechos: out.hechos, total: out.total, estado: out.estado, ...out.recuentos })}`);
      if (!traidas || !out.terminado || out.estado === "no_se_pudo") break; // ERP10 anda mal: la siguiente, en otra vuelta
      hechas++;
      asientos += out.leidos ?? 0;
      if (asientos > ASIENTOS_POR_VEZ || LIMITE_MS - (Date.now() - t0) < OTRA_MS) break;
    }
    let aviso = "";
    if (!out || out.terminado) {
      const { data: av, error: ea } = await srv.rpc("conta_erp10_cuadre_avisar", {});
      if (ea) console.error(`conta-erp10-cuadre-sociedad · el aviso no ha salido (${ea.message})`);
      else aviso = String((av as { motivo?: string } | null)?.motivo ?? "");
    }
    return json({ ...(out ? { terminado: out.terminado, hechos: out.hechos, total: out.total, estado: out.estado } : { terminado: true }), ...(traidas ? { hechas } : {}), aviso });
  } catch (e) {
    console.error(`conta-erp10-cuadre-sociedad · ${e instanceof Error ? e.message : String(e)}`);
    return json({ error: "no se ha podido cuadrar" }, 500);
  }
});
