// supabase/functions/conta-erp10-cuadre-sociedad/index.ts
//
// CN5a (22/12) · EL CUADRE DE CADA NOCHE DE LAS FACTURAS EMITIDAS DE UNA SOCIEDAD (QBO) CON ERP10, factura a factura y al céntimo. Julio,
// 22/12: «se supone que es un proceso espejo» (faltaban 192 de diciembre en ERP10 y el cuadre de la noche solo miraba autónomos). La
// comparación, en _shared/erp10CuadreSociedad.ts; el lado de Sumied, en conta_erp10_cuadre_sociedad_emitidas (su libro de IVA repercutido).
//
// ERP10 tarda en dar las facturas de un año, y esta función muere a los 150 s: se lee POR MEDIOS MESES, cada uno se guarda al leerlo
// (conta_erp10_cuadre_sociedad_mes) y solo se compara cuando están todos. Nunca «cuadra» con datos a medias.
//
//   · el cron (conta_erp10_cuadre_sociedad_despertar, cada 3 min de 03:00 a 06:50 de Madrid, con x-cron-secret): sigue donde se quedó la
//     noche; al acabar, compara, guarda y llama al correo de la noche, que es el mismo del cuadre de autónomos (uno por noche).
//   · «Cuadrar ahora» (con la sesión): { company_id, nueva } (nueva, en la primera llamada: empieza de cero) lee lo que quepa y contesta { terminado: false, hechos, total }; la pantalla la
//     vuelve a llamar hasta { terminado: true, texto }. Mira el año en curso (y en enero también el anterior).
// verify_jwt = false (la sesión se comprueba aquí). Al registro, solo recuentos: nunca importes, NIF, números ni nombres.
// ERP10 SOLO SE LEE (escribir: false).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10 } from "../_shared/erp10Despacho.ts";
import { type ClienteErp10, FrenoErp10 } from "../_shared/erp10Cliente.ts";
import { facturaT } from "../_shared/erp10Traer.ts";
import { ejerciciosACuadrar } from "../_shared/erp10CuadreNoche.ts";
import { claveErp10, cuadrarEmitidas, deFacturaT, fraseSociedad, repartirFacturas, trozosDeLectura, type EmitidaSumied, type TrozoErp10 } from "../_shared/erp10CuadreSociedad.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const LIMITE_MS = 130_000; // a los 130 s se deja lo que se esté leyendo, para apuntar la vuelta y soltar la reserva: la función muere a los 150
const TROZO_MS = 45_000; // lo más que se espera por un trozo (lo normal son 12 s); si no llega, se pasa al siguiente y se vuelve a él después
const MINIMO_MS = 20_000; // con menos tiempo que esto no se empieza otro
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const aaaammdd = (iso: string) => iso.replaceAll("-", "");

type Reserva = { company_id: string; account_id: string; noche: string; intento: number };
type Resultado = { terminado: boolean; hechos: number; total: number; estado?: "cuadra" | "no_cuadra" | "no_se_pudo"; texto?: string; recuentos?: Record<string, number> };

/** Lo que tarde `p`, y como mucho hasta el límite de la vuelta: null si se acabó el tiempo. */
async function conLimite<T>(p: Promise<T>, hasta: number): Promise<T | null> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  p.catch(() => {}); // si se deja a medias, su fallo ya no es de nadie
  try { return await Promise.race([p, new Promise<null>((ok) => { reloj = setTimeout(() => ok(null), Math.max(0, hasta - Date.now())); })]); }
  finally { clearTimeout(reloj); }
}

/** Una causa que se dice tal cual (sin datos de nadie). */
class NoSePudo extends Error {}

/** Un trozo entero de ERP10, o por qué no se ha podido (una frase sin datos de nadie). Las claves que no valen paran la vuelta. */
async function leerTrozo(cliente: ClienteErp10, t: { desde: string; hasta: string }, hasta: number): Promise<TrozoErp10 | string> {
  const cual = `las facturas del ${t.desde.slice(8)}/${t.desde.slice(5, 7)}/${t.desde.slice(0, 4)} en adelante`;
  const leidoEn = new Date().toISOString();
  // Con $orderby: sin él, las páginas de ERP10 se pisan (medido el 22/12 en QBO: en enero, 22 facturas salían dos veces y otras 22, ninguna).
  const ruta = `/api/facturas?$filter=${encodeURIComponent(`Fecha ge ${aaaammdd(t.desde)} and Fecha le ${aaaammdd(t.hasta)}`)}&$orderby=${encodeURIComponent("Serie,Documento")}`;
  let filas: Record<string, unknown>[] | null;
  // Entero o nada: `estricto` comprueba el total que dice ERP10 y que no vuelva a la primera página.
  try { filas = await conLimite(cliente.todas<Record<string, unknown>>(ruta, undefined, true), hasta); }
  catch (e) {
    const st = (e as { status?: number }).status;
    if (st === 401 || st === 403 || e instanceof FrenoErp10) throw e;
    return st ? `ERP10 falla (${st}) al dar ${cual}.` : `ERP10 no contesta al pedirle ${cual}.`;
  }
  if (!filas) return `ERP10 tarda demasiado en dar ${cual}.`;
  // Si entra una factura mientras se leen las páginas, ERP10 las corre: una sale dos veces y otra no sale. El total cuadra igual. Se mira en
  // todas, también las recibidas: la repetida puede ser una recibida y la que no sale, una emitida.
  const todas = filas.map(facturaT), claves = todas.map((f) => claveErp10(deFacturaT(f)));
  if (new Set(claves).size !== claves.length) return `ERP10 ha dado una factura dos veces al leer ${cual} (estaban entrando).`;
  return { ...t, leidoEn, ...repartirFacturas(todas) };
}

// deno-lint-ignore no-explicit-any
async function cuadrarSociedad(srv: any, r: Reserva, origen: "noche" | "ahora", nueva = false): Promise<Resultado> {
  const t0 = Date.now();
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const ejercicios = origen === "noche" || hoy.slice(5, 7) === "01" ? ejerciciosACuadrar(hoy) : [Number(hoy.slice(0, 4))];
  const trozos = trozosDeLectura(ejercicios, hoy);
  let leidos: TrozoErp10[] = [];
  try {
    if (!(await cuentaPuedeSalir(srv, r.account_id))) throw new NoSePudo("La cuenta no sale a ERP10 (demo o pausada).");
    const { data: ya, error: ey } = await srv.rpc("conta_erp10_cuadre_sociedad_meses", { p_company: r.company_id, p_origen: origen, p_noche: r.noche, p_nueva: nueva });
    if (ey) throw new NoSePudo(`No se ha podido leer por dónde iba el cuadre: ${ey.message}`);
    leidos = ((ya ?? []) as TrozoErp10[]).filter((x) => trozos.some((t) => t.desde === x.desde && t.hasta === x.hasta));
    const faltan = trozos.filter((t) => !leidos.some((x) => x.desde === t.desde && x.hasta === t.hasta));

    const alEmpezar = leidos.length;
    if (faltan.length) {
      const puerto = await clienteErp10(srv, r.account_id, r.company_id, { escribir: false });
      if (!puerto) throw new NoSePudo("No hay conexión con ERP10 para esta empresa.");
      // ERP10 falla a ratos (22/12, primera pasada real: esperas de más de 90 s, 400 y 500 pasajeros). Un trozo que falla no para la vuelta: se
      // sigue con los demás y se vuelve a él mientras quede tiempo. Solo si en toda la vuelta no se lee nada se dice que no se ha podido.
      let fallo = "";
      let pendientes = faltan;
      while (pendientes.length && LIMITE_MS - (Date.now() - t0) > MINIMO_MS) {
        const otraVez: typeof faltan = [];
        for (const t of pendientes) {
          const queda = LIMITE_MS - (Date.now() - t0);
          if (queda <= MINIMO_MS) { otraVez.push(t); continue; }
          const r2 = await leerTrozo(puerto.cliente, t, Date.now() + Math.min(TROZO_MS, queda));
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

    // Todo leído: ahora Sumied (después de ERP10, para que nada recién emitido salga como «de más» en ERP10).
    const { data: s, error: es } = await srv.rpc("conta_erp10_cuadre_sociedad_emitidas", { p_company: r.company_id, p_desde: trozos[0].desde, p_hasta: trozos[trozos.length - 1].hasta });
    if (es) throw new NoSePudo(`No se han podido leer las facturas de Sumied: ${es.message}`);
    const sumied = (s ?? []) as EmitidaSumied[];
    if (sumied.length > 0 && leidos.every((t) => t.emitidas.length === 0)) throw new NoSePudo("ERP10 ha devuelto 0 facturas emitidas y Sumied tiene: se reintenta.");
    const c = cuadrarEmitidas(sumied, leidos);
    const { data: g, error: eg } = await srv.rpc("conta_erp10_cuadre_sociedad_cerrar", {
      p_pasada: { company_id: r.company_id, noche: r.noche, origen, ejercicios, niveles: [1], libros: ["emitida"], recuentos: c.recuentos, intento: r.intento, empezado_en: new Date(t0).toISOString() },
      p_filas: c.diferencias,
    });
    if (eg) throw new NoSePudo(`No se ha podido guardar la pasada: ${eg.message}`);
    return { terminado: true, hechos: trozos.length, total: trozos.length, estado: (g as { estado: "cuadra" | "no_cuadra" }).estado, texto: fraseSociedad(c.recuentos, ejercicios), recuentos: c.recuentos };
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
    if (ee || es !== true) return json({ error: "esta empresa no es una sociedad que emita desde Sumied y mande sus facturas a ERP10" }, 400);
    const { data: res, error: er } = await srv.rpc("conta_erp10_cuadre_sociedad_reservar", { p_company: companyId });
    if (er) return json({ error: "no se ha podido reservar la pasada" }, 500);
    if (!res) return json({ error: "esta empresa se está cuadrando ahora mismo: vuelve a intentarlo en unos minutos" }, 409);
    const out = await cuadrarSociedad(srv, res as Reserva, "ahora", body.nueva === true);
    console.log(`conta-erp10-cuadre-sociedad · ahora ${JSON.stringify({ terminado: out.terminado, hechos: out.hechos, total: out.total, estado: out.estado, ...out.recuentos })}`);
    return json(out);
  }

  // ── La noche: una sociedad por llamada, lo que quepa ──
  try {
    const { data: ps, error } = await srv.rpc("conta_erp10_cuadre_sociedades_pendientes", {});
    if (error) throw new Error(`no se han podido leer las sociedades por cuadrar: ${error.message}`);
    let out: Resultado | null = null;
    for (const p of (ps ?? []) as { company_id: string; intentos: number }[]) {
      const { data: res, error: er } = await srv.rpc("conta_erp10_cuadre_sociedad_reservar", { p_company: p.company_id });
      if (er) throw new Error(`no se ha podido reservar: ${er.message}`);
      if (!res) continue; // otra vuelta la está cuadrando
      out = await cuadrarSociedad(srv, { ...(res as Reserva), intento: Number(p.intentos) + 1 }, "noche");
      console.log(`conta-erp10-cuadre-sociedad · noche ${JSON.stringify({ terminado: out.terminado, hechos: out.hechos, total: out.total, estado: out.estado, ...out.recuentos })}`);
      break;
    }
    let aviso = "";
    if (!out || out.terminado) {
      const { data: av, error: ea } = await srv.rpc("conta_erp10_cuadre_avisar", {});
      if (ea) console.error(`conta-erp10-cuadre-sociedad · el aviso no ha salido (${ea.message})`);
      else aviso = String((av as { motivo?: string } | null)?.motivo ?? "");
    }
    return json({ ...(out ? { terminado: out.terminado, hechos: out.hechos, total: out.total, estado: out.estado } : { terminado: true }), aviso });
  } catch (e) {
    console.error(`conta-erp10-cuadre-sociedad · ${e instanceof Error ? e.message : String(e)}`);
    return json({ error: "no se ha podido cuadrar" }, 500);
  }
});
