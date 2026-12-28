// supabase/functions/conta-qbo-emitir-solo/index.ts
//
// QF2c (20/12) · CON LA LLAVE DE EMITIR ENCENDIDA (conta_qbo_solo.emitir, y quién firma en actuar_como), de noche emite sola: apunta el mes,
// arma el lote con el mismo armado que la pantalla, deja fuera con su porqué lo que necesita una persona, lee ERP10 (F27) y pide la emisión
// (_shared/factura/solo/vuelta.ts); la base emite con su trabajo de siempre. Después hace los PDF (mismo modelo) y, con la llave de enviar
// encendida, los envía por el camino de siempre (_shared/factura/solo/rematar.ts). De 10:00 a 12:00 (conta_qbo_solo_rematar_despertar), { rematar: true }: solo PDF y envíos.
// Cada llamada hace unas pocas facturas y pide la siguiente (sin tope por mañana); el parte sale con las cifras de la tanda entera.
// ESPERA A LAS DEVOLUCIONES (28/12, _shared/factura/solo/espera.ts): un cargo de GoCardless no se factura hasta que pasan los días de espera de la
// empresa (5 hábiles, como Anny). Del 1 al 15 hay antes una vuelta para los del mes anterior que esperaban.
// Solo con x-cron-secret: con la sesión de una persona, siempre el parte en seco. Las dos llaves nacen APAGADAS: sin ellas, lo de QF2b.
//
// QF2b (19/12) · LA VUELTA DIARIA EN SECO de la emisión sola de QBO (qbo_enero/QF2_diseno.md). Con la llave de emitir apagada NO EMITE NI
// ENVÍA NADA. Cada día a las 9:00 de Madrid (conta_qbo_solo_despertar):
//   1. lee las llaves (conta_qbo_solo, apagadas de serie);
//   2. si hay una emisión del mes en marcha (alguien en pantalla), no hace nada y lo dice;
//   3. arma el lote con lo YA apuntado, con el MISMO armado que la pantalla (_shared/factura/loteQbo.ts: loteDelMes);
//   4. cruza con el control de QF1 (conta-qbo-listo-facturar) y deja UN aviso interno a Julio: «Habría emitido N, X €; quedan M con su motivo».
// Nunca escribe en tablas de cobro ni de facturas; no apunta el mes (apuntarMesF3 escribe). Un aviso interno, nunca a clientes.
//   · { company_id, mes?, noche?: true } con x-cron-secret: lo de la noche (con aviso).
//   · { company_id, mes? } con la sesión de un administrador o encargado: lo mismo SIN aviso, devuelve el parte (para mirarlo a mano).
// verify_jwt = false (el secreto del cron o la sesión se comprueban aquí).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cargarBanco } from "../_shared/f3/cargarBanco.ts";
import type { ItemListo, ResumenListo } from "../_shared/f3/listoFacturar.ts";
import { leerElLote, type LoteDelMes } from "../_shared/factura/loteQbo.ts";
import { armarSinEspera, mesQueEsperaba, type Apartado } from "../_shared/factura/solo/espera.ts";
import { parteDelLote } from "../_shared/factura/parteSolo.ts";
import { anioDeNumeracion, emitidaDeLaBase } from "../_shared/factura/loteQbo/lote.ts";
import { emitirSola, parteEmitido, type PiezasVuelta, type Rematado, type ResultadoVuelta } from "../_shared/factura/solo/vuelta.ts";
import { leerTandaQbo, rematar, sumarTanda, type TandaQbo } from "../_shared/factura/solo/rematar.ts";
import { despuesDeContestar, pedirSiguiente } from "../_shared/cadena.ts";
import { emisorQbo } from "../_shared/factura/emisorQbo.ts";
import { logoLigero } from "../_shared/factura/logoLigero.ts";
import { facturaQboPdf, type DatosFacturaQbo } from "../_shared/facturaQboPdf.ts";
import { enviarFacturaQbo, type Empezado } from "../_shared/facturaQboEnviar.ts";
import { piezasDeEnvio } from "../_shared/facturaEnvioPiezas.ts";
import { jsPDF } from "npm:jspdf@4.2.1";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
type Fila = Record<string, unknown>;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  let b: Fila = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const companyId = typeof b.company_id === "string" && /^[0-9a-f-]{36}$/i.test(b.company_id) ? b.company_id : "";
  if (!companyId) return json({ error: "falta company_id" }, 400);
  const mesPedido = typeof b.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.mes) ? b.mes : "";
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const secreto = Deno.env.get("CRON_SECRET") ?? "";
  const deCron = !!secreto && (req.headers.get("x-cron-secret") ?? "") === secreto;
  if (!deCron) {
    const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return json({ error: "no autenticado" }, 401);
    const { data: suya } = await sb.from("company").select("id, account_id").eq("id", companyId).maybeSingle();
    if (!suya) return json({ error: "Esa sociedad no es de tu cuenta." }, 403);
    const { data: puede } = await sb.rpc("current_user_is_admin_or_manager_of", { p_account_id: suya.account_id });
    if (puede !== true) return json({ error: "Solo un administrador o un encargado de la cuenta ve este parte." }, 403);
  }
  const { data: co } = await srv.from("company").select("id, account_id, trade_name, legal_name").eq("id", companyId).maybeSingle();
  if (!co) return json({ error: "Esa sociedad no existe." }, 404);
  const noche = Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
  // Antes del 1/01 el mes que se prepara es enero de 2027; después, el mes en curso.
  const mes = mesPedido || (noche < "2027-01-01" ? "2027-01" : noche.slice(0, 7));
  const nombre = String(co.trade_name ?? co.legal_name ?? "la empresa");
  const fallos: string[] = [];
  try {
    const { data: llaves, error: el } = await srv.from("conta_qbo_solo").select("emitir, enviar").eq("company_id", companyId).maybeSingle();
    if (el) throw new Error(`no se han podido leer las llaves: ${el.message}`);
    // Enviar: la llave y el botón «Envío automático» de Ajustes, que la mueve (conta_envio_solo_poner). Manda el botón: desconectado, no sale nada.
    const { data: conectado, error: ec } = await srv.rpc("conta_envio_solo_conectado", { p_company: companyId });
    if (ec) throw new Error(`no se ha podido leer si el envío automático está conectado: ${ec.message}`);
    const emitir = llaves?.emitir === true, enviar = llaves?.enviar === true && conectado === true;

    // QF2c · Los despertares de remate (10:00 a 12:00) con la llave de emitir apagada no hacen nada: el parte en seco es el de las 9:00.
    if (b.rematar === true && !emitir) return json({ ok: true, mes, emitir, enviar, nada: "llave de emitir apagada: sin remate" });
    // QF2c · La llave de emitir encendida y de noche (x-cron-secret): emite sola. Con sesión, siempre el parte en seco.
    if (emitir && deCron && b.noche === true) {
      const seguir = (cuerpo: Fila) => pedirSiguiente({ url: `${SUPABASE_URL}/functions/v1/conta-qbo-emitir-solo`, headers: { Authorization: `Bearer ${ANON}`, "x-cron-secret": secreto }, cuerpo: { company_id: companyId, noche: true, ...cuerpo } });
      // Los avisos de un mes que no es el de hoy llevan su mes en la clave: no tapan los del mes en curso.
      const parte = (delMes: string, asunto: string, mensaje: string, malo: boolean, fin: string) => srv.rpc("encolar_alerta", { p_kind: "qbo_emitir_solo_parte", p_subject: asunto, p_message: mensaje,
        p_debounce_kind: `qbo_emitir_solo_parte-${companyId}-${noche}-${new Date().getUTCHours()}${delMes < noche.slice(0, 7) ? `-${delMes}` : ""}${fin}`,
        p_debounce_window: "20 hours", p_account_id: null, p_location_id: null, p_brand_id: null, p_severity: malo ? "critico" : "aviso" });
      // Fin de mes · Del 1 al 15, antes que el mes en curso, los cargos del mes anterior que esperaban a las devoluciones (espera.ts). Primero ellos: sus
      // facturas llevan fecha de su mes, y la serie no deja una fecha anterior a la última. Si se para, lo de este mes no se pide hoy. Las llamadas encadenadas traen su mes y no pasan por aquí.
      const anterior = mesPedido ? null : mesQueEsperaba(noche);
      if (anterior && b.rematar === true) {
        despuesDeContestar((async () => {
          const porque = await seguir({ mes: anterior, rematar: true });
          if (porque) await parte(anterior, `Emisión sola de ${nombre} (${anterior}): sin remate`, `No se ha podido pedir el remate del mes anterior (${porque}).`, true, "-parada");
        })(), "conta-qbo-emitir-solo");
      }
      const suyo = anterior && b.rematar !== true ? anterior : mes;
      let r: Awaited<ReturnType<typeof vueltaQueEmite>> | null = null;
      try {
        r = await vueltaQueEmite(srv, { companyId, cuenta: String(co.account_id), mes: suyo, hoy: noche, enviar, soloRematar: b.rematar === true, secreto, tanda: b.rematar === true ? leerTandaQbo(b.tanda) : null,
          anteriorParado: b.anterior_parado === true, soloDesde: suyo < noche.slice(0, 7) ? `${noche.slice(0, 7)}-01` : null });
        // Una llamada encadenada no manda parte: lo manda la última, con todo. La vuelta que emite, sí (dice lo que ha pedido). La del mes anterior, solo si hay algo que decir.
        const encadenada = b.rematar === true && b.tanda != null;
        if ((!r.sigue || b.rematar !== true) && (suyo >= noche.slice(0, 7) || r.algo)) await parte(suyo, r.asunto, r.mensaje, r.malo, encadenada ? "-fin" : "");
        if (r.sigue) {
          despuesDeContestar((async () => {
            const porque = await seguir({ mes: suyo, rematar: true, tanda: r.tanda });
            if (porque) await parte(suyo, `Emisión sola de ${nombre} (${suyo}): los envíos se han parado`, `No se ha podido pedir la llamada siguiente (${porque}).\n\n${r.mensaje}`, true, "-parada");
          })(), "conta-qbo-emitir-solo");
        }
      } finally {
        // El mes en curso no se queda sin su vuelta, ni aunque falle la del anterior.
        if (suyo !== mes) {
          despuesDeContestar((async () => {
            const porque = await seguir({ mes, anterior_parado: r === null || r.aMedias });
            if (porque) await parte(mes, `Emisión sola de ${nombre} (${mes}): no ha pasado la vuelta`, `No se ha podido pedir la vuelta del mes en curso (${porque}). Hoy no se ha emitido nada suyo.`, true, "-parada");
          })(), "conta-qbo-emitir-solo");
        }
      }
      return json({ ok: true, mes: suyo, emitir, enviar, parte: r });
    }

    const { data: enMarcha, error: em } = await srv.from("conta_qbo_emision").select("id").eq("company_id", companyId).eq("mes", mes).eq("estado", "pedido").limit(1);
    if (em) throw new Error(`no se ha podido mirar si hay una emisión en marcha: ${em.message}`);
    const trabajoEnMarcha = (enMarcha ?? []).length > 0;

    let lote: LoteDelMes | null = null;
    let apartado: Apartado | null = null;
    if (!trabajoEnMarcha) {
      try {
        const l = await leerElLote(srv, (m) => cargarBanco(srv, companyId, co.account_id, m), { cuenta: co.account_id, empresa: companyId, mes, deServidor: true });
        if (l.bancoFallo) fallos.push(`no he podido leer el banco del mes (${l.bancoFallo})`);
        ({ lote, apartado } = await armarSinEspera(srv, l, { empresa: companyId, mes }));
        if (!lote) fallos.push("faltaba algo por leer para armar el lote");
      } catch (e) { fallos.push(`no he podido armar el lote: ${e instanceof Error ? e.message : String(e)}`); }
    }

    let control: ResumenListo | null = null;
    let items: ItemListo[] = [];
    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/conta-qbo-listo-facturar`, { method: "POST", headers: { "Content-Type": "application/json", "x-cron-secret": secreto }, body: JSON.stringify({ company_id: companyId, mes }) });
      const j = await r.json();
      if (!r.ok || !j?.resumen) throw new Error(String(j?.error ?? r.status));
      control = j.resumen as ResumenListo;
      items = (j.items ?? []) as ItemListo[];
    } catch (e) { fallos.push(`no he podido leer el control de QF1: ${e instanceof Error ? e.message : String(e)}`); }

    const parte = parteDelLote({ empresa: nombre, mes, emitir, enviar, lote, apartado, control, items, trabajoEnMarcha, fallos });
    if (deCron && b.noche === true) {
      await srv.rpc("encolar_alerta", { p_kind: "qbo_emitir_solo_parte", p_subject: parte.asunto, p_message: parte.mensaje, p_debounce_kind: `qbo_emitir_solo_parte-${companyId}-${noche}`,
        p_debounce_window: "20 hours", p_account_id: null, p_location_id: null, p_brand_id: null, p_severity: fallos.length ? "critico" : "aviso" });
    }
    return json({ ok: true, mes, emitir, enviar, parte });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // De noche nadie mira la respuesta (net.http_post no espera): un fallo deja su aviso interno. El de una llamada encadenada lo da la que la pidió.
    if (deCron && b.noche === true && b.tanda == null) {
      await srv.rpc("encolar_alerta", { p_kind: "qbo_emitir_solo_parte", p_subject: `Parte de la emisión sola de ${nombre} (${mes}): ha fallado la vuelta`, p_message: `La vuelta en seco de hoy ha fallado: ${msg}\n\nNo ha salido ni se ha emitido nada.`,
        p_debounce_kind: `qbo_emitir_solo_fallo-${companyId}-${noche}`, p_debounce_window: "20 hours", p_account_id: null, p_location_id: null, p_brand_id: null, p_severity: "critico" });
    }
    return json({ error: msg }, 500);
  }
});

// ── QF2c · La vuelta que emite ─────────────────────────────────────────────────────────────────────────────────────────────

// deno-lint-ignore no-explicit-any
type Srv = any;
const msgDe = (e: unknown) => (e instanceof Error ? e.message : String(e));
const QUIEN = "Sumied (emisión sola)";
const ESPERA_MS = 60_000;
/** Pasado este tiempo, una llamada no empieza otra factura: contesta antes de los 150 segundos en que se cortaría. */
const REMATE_MS = 90_000;

/** Llama a otra edge function como la vuelta: clave anónima (para la puerta de JWT) y el secreto del cron. */
async function edge(nombre: string, secreto: string, cuerpo: Fila): Promise<Fila> {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${nombre}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${ANON}`, "x-cron-secret": secreto }, body: JSON.stringify(cuerpo) });
  const j = await r.json().catch(() => ({})) as Fila;
  if (!r.ok || j.error) throw new Error(String(j.error ?? `${nombre} contesta ${r.status}`));
  return j;
}

async function como(srv: Srv, companyId: string, mes: string, que: string, args: Fila): Promise<Fila> {
  const { data, error } = await srv.rpc("conta_qbo_solo_como", { p_company: companyId, p_que: que, p_args: { mes, ...args } });
  if (error) throw new Error(error.message);
  return (data ?? {}) as Fila;
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** El logo de Ajustes (company-logos), como logoParaPdf: PNG o JPEG tal cual. Otro formato (la pantalla lo pasa a PNG con un lienzo): no se hace el PDF. */
async function logoDe(srv: Srv, ruta: unknown): Promise<DatosFacturaQbo["emisor"]["logo"]> {
  if (typeof ruta !== "string" || !ruta) return null;
  const { data, error } = await srv.storage.from("company-logos").download(ruta);
  if (error || !data) return null;
  const b = new Uint8Array(await data.arrayBuffer());
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47, jpg = b[0] === 0xff && b[1] === 0xd8;
  if (!png && !jpg) throw new Error("el logo de la empresa no es PNG ni JPEG: su PDF se hace en pantalla («Hacer los PDF que faltan»)");
  let bin = "";
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return await logoLigero({ base64: btoa(bin), formato: png ? "PNG" as const : "JPEG" as const }, ruta);
}

/** Las facturas que emitió la vuelta en el mes: los cobros de los trabajos marcados «solo» y sus facturas. */
async function deLaVuelta(srv: Srv, companyId: string, mes: string): Promise<{ ids: Set<string>; estado: string | null; texto: string | null }> {
  const { data, error } = await srv.from("conta_qbo_emision").select("id, estado, mensaje, plan, pedido_en").eq("company_id", companyId).eq("mes", mes).order("pedido_en", { ascending: false });
  if (error) throw new Error(`no he podido leer los trabajos de emitir: ${error.message}`);
  const solos = ((data ?? []) as Fila[]).filter((t) => (t.plan as Fila | null)?.solo === true);
  const cobros = solos.flatMap((t) => (((t.plan as Fila).series ?? []) as Fila[]).flatMap((s) => ((s.facturas ?? []) as Fila[]).flatMap((f) => (f.cobros ?? []) as string[])));
  const ids = new Set<string>();
  for (let i = 0; i < cobros.length; i += 200) {
    const { data: cf, error: e2 } = await srv.from("conta_gc_cobro_factura").select("invoice_id").eq("company_id", companyId).in("gc_id", cobros.slice(i, i + 200));
    if (e2) throw new Error(`no he podido leer las facturas de la vuelta: ${e2.message}`);
    for (const x of (cf ?? []) as Fila[]) ids.add(String(x.invoice_id));
  }
  const ultimo = solos[0];
  return { ids, estado: ultimo ? String(ultimo.estado) : null, texto: ultimo?.mensaje == null ? null : String(ultimo.mensaje) };
}

async function vueltaQueEmite(srv: Srv, o: { companyId: string; cuenta: string; mes: string; hoy: string; enviar: boolean; soloRematar: boolean; secreto: string; tanda: TandaQbo | null; soloDesde: string | null; anteriorParado: boolean }) {
  const { companyId, cuenta, mes } = o;
  const fallos: string[] = [];
  const { data: emp } = await srv.from("company").select("legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, email, phone, logo_path")
    .eq("id", companyId).maybeSingle();
  const nombre = String(emp?.trade_name ?? emp?.legal_name ?? "la empresa");

  let vuelta: ResultadoVuelta | null = null;
  if (!o.soloRematar) {
    const piezas: PiezasVuelta = {
      anteriorParado: o.anteriorParado,
      trabajoEnMarcha: async () => {
        const { data, error } = await srv.from("conta_qbo_emision").select("id").eq("company_id", companyId).eq("mes", mes).eq("estado", "pedido").limit(1);
        if (error) throw new Error(error.message);
        return (data ?? []).length > 0;
      },
      // La del mes anterior no apunta: lo que se cobró después de cerrarse el mes entra en el que se ingresa, como siempre (_conta_gc_cobros_de_antes).
      apuntarMes: async () => o.soloDesde ? null : String((await edge("conta-f3-apuntar", o.secreto, { company_id: companyId, accion: "al_dia", mes })).frase ?? "apuntado"),
      armar: async () => {
        const l = await leerElLote(srv, (m) => cargarBanco(srv, companyId, cuenta, m), { cuenta, empresa: companyId, mes, deServidor: true });
        // Para EMITIR no se arma con un banco que no se ha podido leer.
        if (l.bancoFallo) throw new Error(`No se ha podido leer el banco del mes: ${l.bancoFallo}`);
        const x = await armarSinEspera(srv, l, { empresa: companyId, mes, soloDesde: o.soloDesde });
        if (!x.lote) throw new Error("Falta algo por leer para armar el lote del mes.");
        return { lote: x.lote, apartado: x.apartado };
      },
      controlQf1: async () => ((await edge("conta-qbo-listo-facturar", o.secreto, { company_id: companyId, mes })).items ?? []) as ItemListo[],
      como: (que, args) => como(srv, companyId, mes, que, args),
      erp10PorDelante: async () => {
        const anio = anioDeNumeracion(mes, o.hoy);
        const l = await edge("conta-cegid-leer", o.secreto, { company_id: companyId, accion: "ultimas", series: ["1"], ejercicio: anio });
        const erp10 = Number(((l.leidas ?? []) as Fila[]).find((x) => String(x.serie) === "1")?.ultimo ?? 0);
        const { data, error } = await srv.from("customer_invoice").select("number").eq("company_id", companyId).eq("fiscal_year", anio).in("series_code", ["1", `${anio}1`])
          .neq("status", "borrador").not("number", "is", null).order("number", { ascending: false }).limit(1);
        if (error) throw new Error(`no he podido leer lo que tiene Sumied de la serie 1: ${error.message}`);
        const sumied = Number(((data ?? []) as Fila[])[0]?.number ?? 0);
        return erp10 > sumied ? `ERP10 tiene la ${anio}/1/${erp10} y Sumied llega a la ${sumied}: algo se ha numerado fuera. No se pide nada: trae lo nuevo de ERP10 en pantalla y la vuelta sigue mañana.` : null;
      },
    };
    try { vuelta = await emitirSola(piezas); } catch (e) { fallos.push(`la vuelta ha fallado: ${msgDe(e)}`); }
    // La base emite en segundo plano (cada 10 s): se espera un poco; lo que falte, a las 10:00.
    if (vuelta?.estado === "pedido" && vuelta.trabajo) {
      const hasta = Date.now() + ESPERA_MS;
      while (Date.now() < hasta) {
        await new Promise((r) => setTimeout(r, 5000));
        const { data } = await srv.from("conta_qbo_emision").select("estado").eq("id", vuelta.trabajo).maybeSingle();
        if (data && data.estado !== "pedido") break;
      }
    }
  }

  let rematado: Rematado | null = null;
  try {
    const v = await deLaVuelta(srv, companyId, mes);
    if (v.estado) {
      const emisor = emisorQbo((emp ?? {}) as Fila, await logoDe(srv, emp?.logo_path));
      rematado = await rematar({
        emitidas: async () => {
          const x = (await como(srv, companyId, mes, "pdf_de_emitidas", {})) as unknown;
          if (!Array.isArray(x)) throw new Error("la base no ha dado la lista de lo emitido");
          return (x as Fila[]).map(emitidaDeLaBase);
        },
        deLaVuelta: v.ids,
        yaEnviadas: async () => {
          const ids = [...v.ids], ya = new Set<string>();
          for (let i = 0; i < ids.length; i += 200) {
            const { data, error } = await srv.from("conta_factura_envio").select("invoice_id").eq("company_id", companyId).in("invoice_id", ids.slice(i, i + 200)).neq("estado", "fallo");
            if (error) throw new Error(`no he podido leer los envíos: ${error.message}`);
            for (const x of (data ?? []) as Fila[]) ya.add(String(x.invoice_id));
          }
          return ya;
        },
        emisor,
        pintar: (d) => facturaQboPdf(jsPDF, d),
        guardarPdf: async (id, pdf) => {
          const sha = await sha256(pdf);
          const ruta = `${cuenta}/ventas/${id}/${sha.slice(0, 16)}.pdf`;
          const sub = await srv.storage.from("conta-documentos").upload(ruta, new Blob([pdf as BlobPart], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
          if (sub.error && !/exists|duplicate/i.test(sub.error.message)) throw new Error(`no se ha podido subir (${sub.error.message})`);
          const { error } = await srv.rpc("conta_venta_pdf_guardar", { p_id: id, p_ruta: ruta, p_sha256: sha, p_bytes: pdf.length });
          // Si otra pasada lo ha guardado mientras se hacía este, vale el suyo.
          if (error && !/ya tiene su PDF/.test(error.message)) throw new Error(error.message);
        },
        enviar: o.enviar ? (id) => enviarFacturaQbo(piezasDeEnvio(srv, async (inv) => {
          try { return { ok: true as const, e: (await como(srv, companyId, mes, "envio_empezar", { factura: inv })) as unknown as Empezado }; }
          catch (e) { return { ok: false as const, porque: msgDe(e) }; }
        }), id, false, QUIEN) : null,
        saltar: new Set(o.tanda?.apartadas ?? []),
        hasta: Date.now() + REMATE_MS,
        corte: o.tanda?.corte ?? null,
      }, { estado: v.estado, texto: v.texto });
    }
  } catch (e) {
    // Una llamada encadenada que falla la vuelve a pedir la anterior, que sabe lo que lleva la tanda.
    if (o.tanda) throw e;
    fallos.push(`no he podido hacer los PDF o los envíos: ${msgDe(e)}`);
  }

  const t = rematado ? sumarTanda(o.tanda, rematado) : null;
  rematado = t?.rematado ?? null;
  const p = parteEmitido({ empresa: nombre, mes, vuelta, rematado, fallos, sigue: t?.sigue });
  const malo = fallos.length > 0 || vuelta?.estado === "parado" || rematado?.trabajo === "fallo" || (rematado?.pdfFallos.length ?? 0) > 0 || (rematado?.corte ?? null) !== null;
  const algo = malo || (vuelta !== null && (vuelta.estado !== "nada" || vuelta.fuera.length > 0 || (vuelta.apartado?.esperan.length ?? 0) > 0 || (vuelta.apartado?.devueltos.n ?? 0) > 0))
    || (rematado?.pdfHechos ?? 0) + (rematado?.enviadas ?? 0) + (rematado?.sinEnviar.length ?? 0) > 0;
  // Lo pedido no ha acabado de emitirse, o no se ha podido pedir: el mes siguiente no puede ir detrás todavía.
  const aMedias = !o.soloRematar && (fallos.length > 0 || vuelta === null || vuelta.estado === "parado" || (vuelta.estado === "pedido" && rematado?.trabajo !== "hecho"));
  return { ...p, malo, algo, aMedias, vuelta, rematado, sigue: t?.sigue === true, tanda: t?.tanda ?? null };
}
