// supabase/functions/conta-erp10-leer/index.ts
//
// X10 (19/11) · ERP10 POR LA API, FASE 1: LEER Y COMPARAR. No escribe nada en
// ERP10 (el cliente para cualquier cosa que no sea GET o POST /token).
//
//   · { company_id, accion: 'probar' }: entra en la empresa de la sociedad (lista
//     cerrada + NIF, _shared/erp10Cliente.ts) y cuenta sus líneas desde el
//     01/10/2026. Además, lo que hay en ERP10 por mes (asientos y líneas por tipo,
//     y el resumen de ERP10 sin importes ni nombres), cuántas facturas, si sus PDF
//     se bajan (getfile, solo mirando) y lo que salió de Sumied esos meses, para
//     ver si hay cosas metidas a mano en ERP10. Solo un administrador.
//   · { company_id, accion: 'medir', ejercicio? }: X11 (20/11) · lo que da la API de
//     cada cosa que trae «Traer de ERP10» por fichero (_shared/erp10Medir.ts): rutas,
//     totales, páginas, campos y tiempos. Solo recuentos, sin nombres, NIF ni
//     importes; solo GET. El ejercicio, por defecto el anterior. Solo un administrador.
//   · { company_id, accion: 'traer', que, ejercicio, mes?, pagina? }: X12 (20/11) · UNA página de
//     lo que trae «Traer de ERP10» (_shared/erp10Traer.ts): las subcuentas (y los terceros), los
//     asientos o las facturas de un mes, o el resumen del ejercicio. La pantalla las pide una a una:
//     ninguna llamada pasa de un minuto (si ERP10 tarda más de 55 s, 504 y se vuelve a pedir esa).
//     Solo GET. Solo un administrador.
//   · { company_id, accion: 'intercalados', mes }: X31 · 2 (24/11) · antes de enviar, los asientos del mes en ERP10 que no
//     ha escrito ni enlazado Sumied, por serie (_shared/erp10Intercalados.ts): solo sus números, sin importes ni nombres.
//     Solo GET. Cualquiera que vea la sociedad.
//   · { company_id, accion: 'empresa' }: X38 (02/12) · a qué empresa de ERP10 va la salida de la sociedad: su código (el de
//     Ajustes) y el nombre que le da ERP10, con el NIF comprobado. Solo GET. Cualquiera que vea la sociedad.
//   · { company_id, accion: 'mirar', ejercicio, serie, documento }: X38 · una factura que ya está en ERP10 y su asiento,
//     en texto para copiar (la retención, la serie, los tipos, cómo cuadra el total y las cuentas del asiento; sin nombres
//     ni NIF): para comparar con lo que manda Sumied. Solo GET. Solo un administrador. A28: cada lectura con su tope y su
//     otro camino; lo que no contesta se dice en el texto (nunca un 502 a los 91 s, como con la 2026/2/372).
//   · { company_id, accion: 'estimacion', ejercicio?, ensayo }: REC1 (13/12) · lo de un AUTÓNOMO EN ESTIMACIÓN: las recibidas
//     (/api/facturasestimaciones/recibidas) y los otros gastos (/api/otros/gastos) de TODO el histórico (o del ejercicio que
//     se pida), contado por ejercicio (GRP1: las repartidas en varios grupos, con todas sus líneas), leídos de ERP10 (solo GET)
//     y pasados a la base con conta_estimacion_traer_erp10, CON LA SESIÓN DE QUIEN LLAMA (la base comprueba que es
//     administrador o encargado de la cuenta y que la empresa lleva estimación). Con ensayo (por defecto), la base dice lo
//     que entraría y no escribe nada; sin él, lo trae como guardado, una sola vez (_shared/erp10EstimacionTraer.ts).
//     Las actividades de ERP10 (/api/actividades) se atan por epígrafe a las vivas de Sumied: lo de una que no se ata no
//     entra y se dice; nada va a la principal por defecto.
//   · { company_id, accion: 'ingresos', ejercicio?, ensayo }: ALT4 (19/12) · como «estimacion» pero las EMITIDAS y los OTROS INGRESOS
//     (conta_estimacion_traer_erp10_ingresos; _shared/erp10IngresosTraer.ts). Solo GET; con ensayo por defecto no escribe.
//   · { company_id, accion: 'bienes', ensayo }: ALT4c (19/12) · los BIENES DE INVERSIÓN (GET …/inmovilizados/{empresa}; conta_importar_empresa_erp10_bienes;
//     _shared/erp10BienesTraer.ts). Lo de Clasificacion o % desconocido entra «a revisar» y sin amortizar. Con ensayo (por defecto) no escribe.
//   · { company_id, accion: 'numero', ejercicio, serie }: EMI2 (30/12) · antes de emitir UNA factura: ¿tiene ya la contabilidad de ERP10 el
//     número que daría Sumied (o uno mayor de esa serie)? Dos preguntas en vez de releerla entera (_shared/erp10NumeroLibre.ts). Una empresa
//     sin día de inicio no se mira (aplica: false), como en «Traer lo nuevo». Un administrador o un encargado (los que emiten).
//   · { company_id, accion: 'saldos', desde, hasta }: las líneas de los apuntes
//     entre los dos días, sumadas por cuenta (el sumas y saldos del paso 3, sin
//     Excel). Cualquiera que vea la sociedad.
//
// Contesta 200 con el resultado o { error } en palabras (regla 8): 401 sin
// sesión, 403 sin permiso, 404 sin conexión, 409 si un freno para (la lista, el
// NIF, las claves), 502 si ERP10 falla. En el registro, nada de lo leído.
//
// verify_jwt = true (config.toml).

import { traerPorLotes } from "../_shared/erp10TraerLotes.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10 } from "../_shared/erp10Despacho.ts";
import { medidaEnTexto, medirParaTraer } from "../_shared/erp10Medir.ts";
import { FalloAlTraer, pedidaDelCuerpo, traerUnaPagina } from "../_shared/erp10Traer.ts";
import { mirarNumero } from "../_shared/erp10NumeroLibre.ts";
import { todas } from "../_shared/erp10LibroLeer.ts";
import { atarActividades, clavesRepetidas, TEXTO_REPETIDAS, paraLaBase, porEjercicio, RUTAS_TRAER_ESTIMACION, rutaDelEjercicio, textoActividad, type ActividadSumied } from "../_shared/erp10EstimacionTraer.ts";
import { contarRetenciones, ingresosParaLaBase, RUTAS_TRAER_INGRESOS } from "../_shared/erp10IngresosTraer.ts";
import { bienesParaLaBase, filasDeBienes, RUTA_TRAER_BIENES } from "../_shared/erp10BienesTraer.ts";
import { avisoIntercalados, deFuera, type Conocido } from "../_shared/erp10Intercalados.ts";
import { mesEnPalabras } from "../_shared/erp10Salida.ts";
import { facturaEnTexto, finalDelNif, FrenoErp10, lineas, porTipo, resumenSinDatos, sumarPorCuenta, type ClienteErp10 } from "../_shared/erp10Cliente.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
/** Desde cuándo se mira lo que hay en ERP10 (el encargo X10). */
const DESDE_PROBAR = "2026-10-01";
const EN_LA_DEMO = "En la demo no se entra en ERP10.";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const dia = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
const hoyMadrid = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
const miles = (n: number) => new Intl.NumberFormat("es-ES").format(n);
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Los meses (AAAA-MM) de un día a otro. */
function meses(desde: string, hasta: string): string[] {
  const r: string[] = [];
  let [a, m] = desde.slice(0, 7).split("-").map(Number);
  const [ah, mh] = hasta.slice(0, 7).split("-").map(Number);
  while (a < ah || (a === ah && m <= mh)) { r.push(`${a}-${String(m).padStart(2, "0")}`); m++; if (m > 12) { m = 1; a++; } }
  return r;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);

  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let b: { company_id?: unknown; accion?: unknown; ensayo?: unknown; desde?: unknown; hasta?: unknown; documentos?: unknown; ejercicio?: unknown; que?: unknown; mes?: unknown; pagina?: unknown; serie?: unknown; documento?: unknown } = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const companyId = typeof b.company_id === "string" && /^[0-9a-f-]{36}$/i.test(b.company_id) ? b.company_id : "";
  const accion = b.accion === "probar" || b.accion === "saldos" || b.accion === "medir" || b.accion === "traer" || b.accion === "intercalados"
    || b.accion === "empresa" || b.accion === "mirar" || b.accion === "estimacion" || b.accion === "ingresos" || b.accion === "bienes" || b.accion === "ret2" || b.accion === "numero" ? b.accion : "";
  if (!companyId || !accion) return json({ error: "faltan company_id o accion (probar, medir, traer, intercalados, empresa, mirar, estimacion, ingresos, bienes, ret2, numero o saldos)" }, 400);
  const pedida = accion === "traer" ? pedidaDelCuerpo(b as Record<string, unknown>) : null;
  if (typeof pedida === "string") return json({ error: pedida }, 400);

  // La sociedad, con los permisos de quien llama: si no es de su cuenta, no está.
  const { data: co, error: e0 } = await sb.from("company").select("id, account_id").eq("id", companyId).maybeSingle();
  if (e0) return json({ error: `no se ha podido leer la sociedad: ${e0.message}` }, 500);
  if (!co) return json({ error: "Esa sociedad no es de tu cuenta." }, 403);
  if (accion === "probar" || accion === "medir" || accion === "traer" || accion === "mirar" || accion === "ret2") {
    const { data: admin } = await sb.rpc("current_user_is_admin_of", { p_account_id: co.account_id });
    if (admin !== true) {
      return json({ error: accion === "probar" ? "Solo un administrador de la cuenta prueba la conexión con ERP10."
        : accion === "medir" ? "Solo un administrador de la cuenta mide lo que se puede traer de ERP10."
        : accion === "mirar" ? "Solo un administrador de la cuenta mira facturas de ERP10."
        : accion === "ret2" ? "Solo un administrador de la cuenta mide las retenciones de ERP10."
        : "Solo un administrador de la cuenta trae de ERP10." }, 403);
    }
  }
  if (accion === "estimacion" || accion === "ingresos" || accion === "bienes") {
    // REC1 · Antes de leer ERP10: que pueda apuntar en los libros (la base lo vuelve a mirar al escribir).
    const { data: puede } = await sb.rpc("current_user_is_admin_or_manager_of", { p_account_id: co.account_id });
    if (puede !== true) return json({ error: "Solo un administrador o un encargado de la cuenta trae de ERP10 a los libros." }, 403);
  }
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  // EMI2 · Lo que hace falta de Sumied para mirar un número, antes de entrar en ERP10.
  let pedidoNumero: Awaited<ReturnType<typeof numeroQueSaldria>> = null;
  if (accion === "numero") {
    const { data: puede } = await sb.rpc("current_user_is_admin_or_manager_of", { p_account_id: co.account_id });
    if (puede !== true) return json({ error: "Solo un administrador o un encargado de la cuenta emite facturas." }, 403);
    const ejercicio = Number(b.ejercicio), serie = typeof b.serie === "string" && /^[0-9A-Z]{1,5}$/.test(b.serie) ? b.serie : "";
    if (!Number.isInteger(ejercicio) || ejercicio < 2000 || ejercicio > 2100 || !serie) return json({ error: "faltan el ejercicio (AAAA) o la serie" }, 400);
    const { data: inicio, error: e1 } = await srv.rpc("conta_dia_de_inicio", { p_company: companyId });
    if (e1) return json({ error: `no se ha podido leer el día de inicio: ${e1.message}` }, 500);
    if (!inicio) return json({ ok: true, aplica: false, seguro: true, yaEstan: [], texto: null });
    try { pedidoNumero = await numeroQueSaldria(sb, srv, companyId, ejercicio, serie); }
    catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 500); }
    if (!pedidoNumero) return json({ ok: true, aplica: true, seguro: false, yaEstan: [], texto: null });
  }
  if (!(await cuentaPuedeSalir(srv, co.account_id))) return json({ error: EN_LA_DEMO, demo: true }, 409);

  try {
    const c = await clienteErp10(srv, co.account_id, companyId, { insistir: accion === "probar" });
    if (!c) return json({ error: "Esta sociedad no está conectada con ERP10: pon su código de empresa en Ajustes de la salida a ERP10 y las claves en «Conexión con ERP10»." }, 404);
    if (accion === "probar") return json(await probar(srv, c.cliente, co.account_id, companyId));
    if (accion === "empresa") {
      // X38 · Y el nombre de la sociedad, para decir «Empresa de pruebas: el NIF no es el de …».
      const { data: soc } = await sb.from("company").select("legal_name, name:trade_name").eq("id", companyId).maybeSingle();
      const sociedad = String((soc as { name?: string | null; legal_name?: string | null } | null)?.name ?? (soc as { legal_name?: string | null } | null)?.legal_name ?? "").trim() || null;
      return json({ ok: true, ...(await c.cliente.empresaAbierta()), sociedad });
    }
    if (accion === "mirar") {
      const ej = typeof b.ejercicio === "string" && /^\d{4}$/.test(b.ejercicio) ? b.ejercicio : "";
      const serie = typeof b.serie === "string" && /^[A-Za-z0-9]{1,5}$/.test(b.serie.trim()) ? b.serie.trim() : "";
      const doc = Number(b.documento);
      if (!ej || !serie || !Number.isInteger(doc) || doc <= 0) return json({ error: "Pon el año, la serie y el número de asiento de ERP10." }, 400);
      const { codigo } = await c.cliente.empresaAbierta();
      // A28 · Cada lectura con su tope (25 s) y su otro camino: contesta siempre en menos de un minuto, con lo que haya podido leer.
      const r = await c.cliente.facturaConSuAsiento(ej, serie, doc, { ms: 25_000 });
      if (r.pasos.length) console.log(JSON.stringify({ accion, sinLeer: r.pasos.length }));
      return json({ ok: true, texto: `Empresa ${codigo} de ERP10 · asiento ${ej}/${serie}/${doc}\n${facturaEnTexto(r.factura, r.asiento, r.pasos)}` });
    }
    if (accion === "estimacion") {
      // Julio (13/12 14:18): todo el histórico de ERP10, todos los ejercicios; uno solo si se pide.
      const ej = typeof b.ejercicio === "string" && /^\d{4}$/.test(b.ejercicio) ? Number(b.ejercicio) : null;
      const ensayo = b.ensayo !== false;
      // Las dos listas del ejercicio, con su filtro; si ERP10 no lo admite (400), sin filtro: paraLaBase deja solo el año.
      const leerLista = async (ruta: string) => {
        if (ej == null) return await c.cliente.todas<Record<string, unknown>>(rutaDelEjercicio(ruta, 0, false));
        try { return await c.cliente.todas<Record<string, unknown>>(rutaDelEjercicio(ruta, ej, true)); }
        catch (e) { if ((e as { status?: number }).status === 400) return await c.cliente.todas<Record<string, unknown>>(rutaDelEjercicio(ruta, ej, false)); throw e; }
      };
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const tope = new Promise<"tarde">((r) => { reloj = setTimeout(() => r("tarde"), 120_000); });
      const leido = await Promise.race([Promise.all([
        leerLista(RUTAS_TRAER_ESTIMACION.recibidas), leerLista(RUTAS_TRAER_ESTIMACION.otrosGastos),
        c.cliente.todas<Record<string, unknown>>(`${RUTAS_TRAER_ESTIMACION.actividades}?$orderby=Codigo`),
      ]), tope]).finally(() => clearTimeout(reloj));
      if (leido === "tarde") return json({ error: "ERP10 tarda más de dos minutos en dar las recibidas, los otros gastos y las actividades: no ha entrado nada. Vuelve a intentarlo en un rato." }, 504);
      const [recibidas, otros, actsErp10] = leido;
      if (clavesRepetidas(recibidas) + clavesRepetidas(otros) > 0) return json({ error: TEXTO_REPETIDAS }, 502);
      const corto = paraLaBase(recibidas, otros, ej);
      // Las actividades de Sumied, con la sesión de quien llama (solo las de esta empresa).
      const { data: acts, error: ea } = await sb.from("company_activity").select("id, iae_code, description, ended_on, erp10_number").eq("company_id", companyId);
      if (ea) return json({ error: `No se han podido leer las actividades de la empresa: ${ea.message}` }, 500);
      const deSumied: ActividadSumied[] = ((acts ?? []) as { id: string; iae_code: string | null; description: string | null; ended_on: string | null; erp10_number: number | null }[])
        .map((a) => ({ id: a.id, iae: a.iae_code, descripcion: String(a.description ?? ""), viva: !a.ended_on, numeroErp10: a.erp10_number }));
      const atadas = atarActividades(actsErp10, deSumied);
      let r: unknown;
      try {
        r = (await traerPorLotes(({ recibidas: pr, otros: po }) => sb.rpc("conta_estimacion_traer_erp10", {
          p_company: companyId, p_recibidas: pr, p_otros: po,
          p_actividades: atadas.filter((a) => a.actividad_id).map((a) => ({ numero: a.numero, actividad_id: a.actividad_id })), p_ensayo: ensayo, p_quien_nombre: null,
        }), corto.recibidas, corto.otros, ensayo)).data;
      } catch (e) {
        const m = e instanceof Error ? e.message : String(e);
        return json({ error: `No ha entrado nada: ${m}` }, /permission|42501/.test(m) ? 403 : /22023|no lleva estimación/.test(m) ? 409 : 500);
      }
      const res = r as { avisos?: string[]; texto?: string; por_ejercicio?: Record<string, Record<string, number>> };
      // En el registro, solo recuentos (nada de nombres, NIF ni importes).
      console.log(JSON.stringify({ accion, ejercicio: ej ?? "todos", ensayo, leidas: recibidas.length, otros: otros.length, deOtroAnio: corto.deOtroAnio, repartidas: corto.recibidas.filter((x) => x.grupos).length }));
      return json({ ok: true, ejercicio: ej, ensayo, leidas: { recibidas: corto.recibidas.length, otros: corto.otros.length }, ...res,
        actividadesAtadas: atadas.map((a) => ({ numero: a.numero, atada: !!a.actividad_id, texto: textoActividad(a) })),
        // GRP1 · Las repartidas en varios grupos van a la base con sus grupos: la base dice cuántas entran así.
        porEjercicio: porEjercicio(res.por_ejercicio),
        avisos: [...corto.avisos, ...(res.avisos ?? [])] });
    }
    if (accion === "ingresos") {
      // ALT4 (19/12) · Lo mismo que «estimacion» para los INGRESOS: las emitidas (/api/facturasestimaciones/emitidas) y los otros
      // ingresos (/api/otros/ingresos), leídos de ERP10 (solo GET) y pasados a conta_estimacion_traer_erp10_ingresos con la sesión
      // de quien llama. Con ensayo (por defecto) la base dice lo que entraría y no escribe. Aparte de «estimacion» para no pasarse
      // del tiempo de la función con las emitidas de varios años.
      const ej = typeof b.ejercicio === "string" && /^\d{4}$/.test(b.ejercicio) ? Number(b.ejercicio) : null;
      const ensayo = b.ensayo !== false;
      const leerLista = async (ruta: string) => {
        if (ej == null) return await c.cliente.todas<Record<string, unknown>>(rutaDelEjercicio(ruta, 0, false));
        try { return await c.cliente.todas<Record<string, unknown>>(rutaDelEjercicio(ruta, ej, true)); }
        catch (e) { if ((e as { status?: number }).status === 400) return await c.cliente.todas<Record<string, unknown>>(rutaDelEjercicio(ruta, ej, false)); throw e; }
      };
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const tope = new Promise<"tarde">((r) => { reloj = setTimeout(() => r("tarde"), 120_000); });
      const leido = await Promise.race([Promise.all([
        leerLista(RUTAS_TRAER_INGRESOS.emitidas), leerLista(RUTAS_TRAER_INGRESOS.otrosIngresos),
        c.cliente.todas<Record<string, unknown>>(`${RUTAS_TRAER_ESTIMACION.actividades}?$orderby=Codigo`),
      ]), tope]).finally(() => clearTimeout(reloj));
      if (leido === "tarde") return json({ error: "ERP10 tarda más de dos minutos en dar las emitidas, los otros ingresos y las actividades: no ha entrado nada. Vuelve a intentarlo en un rato." }, 504);
      const [emitidas, otros, actsErp10] = leido;
      if (clavesRepetidas(emitidas) + clavesRepetidas(otros) > 0) return json({ error: TEXTO_REPETIDAS }, 502);
      const corto = ingresosParaLaBase(emitidas, otros, ej);
      const { data: acts, error: ea } = await sb.from("company_activity").select("id, iae_code, description, ended_on, erp10_number").eq("company_id", companyId);
      if (ea) return json({ error: `No se han podido leer las actividades de la empresa: ${ea.message}` }, 500);
      const deSumied: ActividadSumied[] = ((acts ?? []) as { id: string; iae_code: string | null; description: string | null; ended_on: string | null; erp10_number: number | null }[])
        .map((a) => ({ id: a.id, iae: a.iae_code, descripcion: String(a.description ?? ""), viva: !a.ended_on, numeroErp10: a.erp10_number }));
      const atadas = atarActividades(actsErp10, deSumied);
      const { data: r, error: er } = await sb.rpc("conta_estimacion_traer_erp10_ingresos", {
        p_company: companyId, p_emitidas: corto.emitidas, p_otros: corto.otrosIngresos,
        p_actividades: atadas.filter((a) => a.actividad_id).map((a) => ({ numero: a.numero, actividad_id: a.actividad_id })), p_ensayo: ensayo, p_quien_nombre: null,
      });
      if (er) return json({ error: `No ha entrado nada: ${er.message}` }, er.code === "42501" ? 403 : er.code === "22023" ? 409 : 500);
      const res = r as { avisos?: string[]; texto?: string };
      console.log(JSON.stringify({ accion, ejercicio: ej ?? "todos", ensayo, emitidas: emitidas.length, otros: otros.length, deOtroAnio: corto.deOtroAnio }));
      return json({ ok: true, ejercicio: ej, ensayo, leidas: { emitidas: corto.emitidas.length, otrosIngresos: corto.otrosIngresos.length }, ...res,
        actividadesAtadas: atadas.map((a) => ({ numero: a.numero, atada: !!a.actividad_id, texto: textoActividad(a) })),
        avisos: [...corto.avisos, ...(res.avisos ?? [])] });
    }
    if (accion === "ret2") {
      // RET2b (19/12) · Sonda de SOLO LECTURA: cuántas emitidas y recibidas hay por TipoRetencion y % en ERP10, para medir la tabla
      // de tipos que sale por la API (RETENCIONES_RECIBIDAS). No escribe nada, ni en ERP10 ni en la base.
      const ej = typeof b.ejercicio === "string" && /^\d{4}$/.test(b.ejercicio) ? Number(b.ejercicio) : null;
      const leer = async (ruta: string) => ej == null ? await c.cliente.todas<Record<string, unknown>>(rutaDelEjercicio(ruta, 0, false))
        : await c.cliente.todas<Record<string, unknown>>(rutaDelEjercicio(ruta, ej, true));
      const [emitidas, recibidas] = await Promise.all([leer(RUTAS_TRAER_INGRESOS.emitidas), leer(RUTAS_TRAER_ESTIMACION.recibidas)]);
      return json({ ok: true, ejercicio: ej, emitidas: contarRetenciones(emitidas), recibidas: contarRetenciones(recibidas) });
    }
    if (accion === "bienes") {
      // ALT4c (19/12) · Los bienes de inversión de ERP10 (solo GET) a conta_importar_empresa_erp10_bienes con la sesión de quien llama.
      // La base no tiene ensayo propio: con ensayo se mira qué códigos ya están y no se escribe. Sin amortización año a año (se calcula en Sumied).
      const ensayo = b.ensayo !== false;
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const tope = new Promise<"tarde">((r) => { reloj = setTimeout(() => r("tarde"), 120_000); });
      const leido = await Promise.race([c.cliente.get<unknown>(RUTA_TRAER_BIENES(c.cliente.codEmpresa)), tope]).finally(() => clearTimeout(reloj));
      if (leido === "tarde") return json({ error: "ERP10 tarda más de dos minutos en dar los bienes de inversión: no ha entrado nada. Vuelve a intentarlo en un rato." }, 504);
      if (leido.status !== 200) return json({ error: `ERP10 contesta ${leido.status} al leer los bienes de inversión.` }, 502);
      const corto = bienesParaLaBase(filasDeBienes(leido.json));
      const leidas = { bienes: corto.bienes.length, aRevisar: corto.aRevisar };
      if (ensayo) {
        const { data: ya, error: ey } = await sb.from("conta_estimacion_bien").select("codigo").eq("company_id", companyId);
        if (ey) return json({ error: `No se han podido leer los bienes de la empresa: ${ey.message}` }, 500);
        const hay = new Set(((ya ?? []) as { codigo: number }[]).map((x) => x.codigo));
        const nuevos = corto.bienes.filter((x) => !hay.has(x.codigo)).length;
        console.log(JSON.stringify({ accion, ensayo, bienes: corto.bienes.length, nuevos, aRevisar: corto.aRevisar }));
        return json({ ok: true, ensayo, leidas, nuevos, ya: corto.bienes.length - nuevos, texto: `Bienes de inversión: ${nuevos} nuevos, ${corto.bienes.length - nuevos} ya estaban, ${corto.aRevisar} a revisar (no se amortizan hasta confirmarlos).`, avisos: corto.avisos });
      }
      const { data: r, error: er } = await sb.rpc("conta_importar_empresa_erp10_bienes", { p_company: companyId, p_bienes: corto.bienes, p_amortizaciones: [], p_personal: [], p_meses: [] });
      if (er) return json({ error: `No ha entrado nada: ${er.message}` }, er.code === "42501" ? 403 : 500);
      const res = (r ?? {}) as { bienes?: number; bienes_ya?: number; avisos?: string[] };
      console.log(JSON.stringify({ accion, ensayo, bienes: corto.bienes.length, entran: res.bienes ?? 0, aRevisar: corto.aRevisar }));
      return json({ ok: true, ensayo, leidas, nuevos: res.bienes ?? 0, ya: res.bienes_ya ?? 0, texto: `Bienes de inversión: ${res.bienes ?? 0} nuevos, ${res.bienes_ya ?? 0} ya estaban, ${corto.aRevisar} a revisar (no se amortizan hasta confirmarlos).`, avisos: [...corto.avisos, ...(res.avisos ?? [])] });
    }
    if (accion === "numero" && pedidoNumero) {
      const t0 = Date.now();
      await c.cliente.probar(); // entrar una vez, antes de las dos preguntas a la vez
      const r = await mirarNumero(c.cliente, pedidoNumero);
      // Cómo se ha sabido y lo que ha tardado: sin números ni nombres.
      console.log(JSON.stringify({ accion, como: r.como, seguro: r.seguro, yaEstan: r.yaEstan.length, control: !!pedidoNumero.control, ms: Date.now() - t0 }));
      return json({ ok: true, aplica: true, ...r, texto: pedidoNumero.texto });
    }
    if (accion === "traer" && pedida) {
      // Ninguna llamada pasa de un minuto: si ERP10 no ha contestado en 55 s, se dice y la pantalla vuelve a pedir esa misma página.
      let reloj: ReturnType<typeof setTimeout> | undefined;
      const tope = new Promise<"tarde">((r) => { reloj = setTimeout(() => r("tarde"), 55_000); });
      const pag = await Promise.race([traerUnaPagina((r) => c.cliente.get(r), pedida), tope]).finally(() => clearTimeout(reloj));
      if (pag === "tarde") return json({ error: "ERP10 tarda más de un minuto en contestar: se vuelve a pedir lo mismo.", tarde: true }, 504);
      return json({ ok: true, pagina: pag });
    }
    if (accion === "medir") {
      const ej = typeof b.ejercicio === "string" && /^\d{4}$/.test(b.ejercicio) ? b.ejercicio : String(Number(hoyMadrid().slice(0, 4)) - 1);
      await c.cliente.probar();
      const m = await medirParaTraer({ get: (r) => c.cliente.get(r), ahora: () => Date.now() }, { ejercicio: ej, codEmpresa: c.cliente.codEmpresa });
      return json({ ok: true, medida: m, texto: medidaEnTexto(m) });
    }
    if (accion === "intercalados") {
      const mes = typeof b.mes === "string" && /^\d{4}-\d{2}$/.test(b.mes) ? b.mes : "";
      if (!mes) return json({ error: "falta mes (AAAA-MM)" }, 400);
      const apuntes = await c.cliente.apuntesDelMes(mes);
      const conocidos = await conocidosDeSumied(srv, co.account_id, companyId);
      const xs = deFuera(apuntes, conocidos);
      return json({ ok: true, mes, asientos: apuntes.length, deFuera: xs, aviso: avisoIntercalados(xs, mesEnPalabras(`${mes}-01`)) });
    }
    const desde = dia(b.desde), hasta = dia(b.hasta);
    if (!desde || !hasta || desde > hasta) return json({ error: "faltan desde y hasta (AAAA-MM-DD)" }, 400);
    const apuntes = await c.cliente.apuntesEntre(desde, hasta);
    // X10c · Los documentos que se piden (los números que dio ERP10 a lo que salió por la conexión), con sus líneas por cuenta:
    // el paso 3 los casa uno a uno. Solo esos: nada más del ERP10 sale de aquí.
    const pedidos = new Set((Array.isArray(b.documentos) ? b.documentos : []).slice(0, 5000)
      .map((d) => `${String((d as { serie?: unknown })?.serie ?? "")}/${Number((d as { documento?: unknown })?.documento)}`));
    const documentos = apuntes.filter((a) => pedidos.has(`${a.Serie ?? ""}/${Number(a.Documento)}`)).map((a) => ({
      serie: String(a.Serie ?? ""), documento: Number(a.Documento),
      lineas: (a.Detalles ?? []).map((l) => ({ cuenta: String(l.Cuenta ?? "").replace(/\D/g, ""), importe: Math.round(Number(l.Debe ?? 0) * 100) - Math.round(Number(l.Haber ?? 0) * 100) })),
    }));
    return json({ filas: sumarPorCuenta(apuntes), lineas: lineas(apuntes), asientos: apuntes.length, desde, hasta, leidoEn: new Date().toISOString(), documentos });
  } catch (e) {
    const msg = accion === "numero" && e instanceof Error && ["TimeoutError", "AbortError"].includes(e.name) ? "ERP10 no contesta" : e instanceof Error ? e.message : String(e);
    console.log(JSON.stringify({ accion, fallo: e instanceof FrenoErp10 ? "freno" : "erp10" }));
    return json({ error: msg }, e instanceof FrenoErp10 ? 409 : e instanceof FalloAlTraer && e.status === 400 ? 409 : 502);
  }
});

/**
 * EMI2 · El número que saldría ahora en la serie (el mismo que anuncia la pantalla: conta_venta_series_para_emitir, con la sesión de quien
 * emite), una factura del ejercicio que ya está en ERP10 (la de control) y desde qué día mirar. Null si la serie no se puede elegir.
 */
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function numeroQueSaldria(sb: any, srv: any, companyId: string, ejercicio: number, serie: string) {
  const { data: series, error } = await sb.rpc("conta_venta_series_para_emitir", { p_company: companyId, p_anio: ejercicio });
  if (error) throw new Error(`no se ha podido leer la numeración: ${error.message}`);
  const s = ((series ?? []) as { serie: string; siguiente: number; siguiente_texto: string; ultima_fecha: string | null }[]).find((x) => x.serie === serie);
  if (!s) return null;
  const { data: fs, error: e2 } = await srv.from("customer_invoice").select("number_text, entry_id, origin").eq("company_id", companyId).eq("fiscal_year", ejercicio)
    .neq("status", "borrador").not("entry_id", "is", null).order("issued_at", { ascending: false }).limit(50);
  if (e2) throw new Error(`no se han podido leer las últimas facturas: ${e2.message}`);
  const filas = (fs ?? []) as { number_text: string; entry_id: string; origin: string }[];
  const { data: es, error: e3 } = filas.length ? await srv.from("conta_erp10_envio").select("entry_id").eq("company_id", companyId).eq("estado", "en_erp10").in("entry_id", filas.map((x) => x.entry_id)) : { data: [], error: null };
  if (e3) throw new Error(`no se ha podido leer lo que hay en ERP10: ${e3.message}`);
  const dentro = new Set(((es ?? []) as { entry_id: string }[]).map((x) => x.entry_id));
  const desde = s.ultima_fecha ?? `${ejercicio}-01-01`, hasta = `${ejercicio}-12-31`;
  return { ejercicio, serie, siguiente: Number(s.siguiente), texto: s.siguiente_texto, control: filas.find((x) => x.origin === "traida" || dentro.has(x.entry_id))?.number_text ?? null, desde, hasta };
}

/** X31 · Los números de ERP10 que Sumied conoce de la sociedad: lo que salió por la conexión (con su cobro) y con el Excel. */
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function conocidosDeSumied(srv: any, accountId: string, companyId: string): Promise<Conocido[]> {
  const r: Conocido[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await srv.from("conta_erp10_envio").select("erp10_serie, erp10_documento, cobro_serie, cobro_documento, partes")
      .eq("account_id", accountId).eq("company_id", companyId).eq("estado", "en_erp10").order("id").range(i, i + 999);
    if (error) throw new Error(`No se ha podido leer lo que salió de Sumied: ${error.message}`);
    const xs = (data ?? []) as { erp10_serie: string | null; erp10_documento: number | null; cobro_serie: string | null; cobro_documento: number | null; partes: { serie?: string; documento?: number }[] | null }[];
    for (const x of xs) { r.push({ serie: x.erp10_serie, documento: x.erp10_documento }); if (x.cobro_documento != null) r.push({ serie: x.cobro_serie, documento: x.cobro_documento }); for (const q of x.partes ?? []) if (q.documento != null) r.push({ serie: q.serie ?? null, documento: q.documento }); }
    if (xs.length < 1000) break;
  }
  for (let i = 0; ; i += 1000) {
    const { data, error } = await srv.from("conta_erp10_salida_partida").select("erp10_serie, erp10_documento")
      .eq("account_id", accountId).eq("company_id", companyId).not("erp10_documento", "is", null).order("id").range(i, i + 999);
    if (error) throw new Error(`No se ha podido leer lo que salió con el Excel: ${error.message}`);
    const xs = (data ?? []) as { erp10_serie: string | null; erp10_documento: number | null }[];
    r.push(...xs.map((x) => ({ serie: x.erp10_serie, documento: x.erp10_documento })));
    if (xs.length < 1000) break;
  }
  return r;
}

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function probar(srv: any, cliente: ClienteErp10, accountId: string, companyId: string) {
  const nif = await cliente.probar();
  const hoy = hoyMadrid();
  const apuntes = await cliente.apuntesEntre(DESDE_PROBAR, hoy);
  const n = lineas(apuntes);
  const frase = `Conectada con ERP10: empresa con NIF terminado en ${finalDelNif(nif)}, ${miles(n)} ${n === 1 ? "línea" : "líneas"} desde el ${dmy(DESDE_PROBAR)}.`;

  // Lo que hay en ERP10, por mes (solo recuentos).
  const porMes = [];
  for (const m of meses(DESDE_PROBAR, hoy)) {
    const delMes = apuntes.filter((a) => String(a.Fecha ?? "").startsWith(m.replace("-", "")));
    const r = await cliente.resumenDelMes(m).catch((e) => ({ status: 0, json: String(e instanceof Error ? e.message : e).slice(0, 120) }));
    const f = await cliente.facturasDelMes(m).catch(() => null);
    porMes.push({
      mes: m, asientos: delMes.length, lineas: lineas(delMes), tipos: porTipo(delMes),
      resumen: r.status === 200 ? resumenSinDatos(r.json) : { status: r.status, motivo: typeof r.json === "string" ? r.json : null },
      facturas: f ? f.length : null,
      _facturas: f,
    });
  }

  // Los PDF: getfile de las primeras facturas, solo para ver si se bajan (estado y tamaño).
  const pdf: { status: number; bytes: number; motivo: string | null }[] = [];
  for (const m of porMes) for (const x of (m._facturas ?? [])) {
    if (pdf.length >= 3) break;
    const ej = String(x.Ejercicio ?? ""), se = String(x.Serie ?? ""), doc = Number(x.Documento);
    if (!ej || !se || !Number.isFinite(doc)) continue;
    pdf.push(await cliente.documento(ej, se, doc).catch((e) => ({ status: 0, bytes: 0, motivo: String(e instanceof Error ? e.message : e).slice(0, 120) })));
  }

  // X10b · El último mes con apuntes en ERP10 y sus líneas: que se vea que la lectura funciona aunque los meses de ahora estén vacíos.
  const ultimo = await cliente.ultimoMesConApuntes(hoy.slice(0, 7)).catch(() => null);

  // Lo que salió de Sumied esos meses, para ver si en ERP10 hay cosas metidas a mano.
  const enErp = new Set(apuntes.map((a) => `${a.Serie ?? ""}/${a.Documento ?? ""}`));
  const ps = await todas((a, b) => srv.from("conta_erp10_salida_partida").select("entry_id, clase, estado, erp10_serie, erp10_documento").eq("account_id", accountId).eq("company_id", companyId).order("id").range(a, b), "lo que salió de Sumied");
  const partidas = ps as { entry_id: string; clase: string; estado: string; erp10_serie: string | null; erp10_documento: number | null }[];
  const fechas = new Map<string, string>();
  for (let i = 0; i < partidas.length; i += 200) {
    const { data: js } = await srv.from("journal_entry").select("id, entry_date").eq("account_id", accountId).in("id", partidas.slice(i, i + 200).map((p) => p.entry_id));
    for (const j of (js ?? []) as { id: string; entry_date: string }[]) fechas.set(j.id, j.entry_date);
  }
  const deSumied = meses(DESDE_PROBAR, hoy).map((m) => {
    const del = partidas.filter((p) => (fechas.get(p.entry_id) ?? "").startsWith(m));
    const clases: Record<string, number> = {};
    for (const p of del) clases[p.clase] = (clases[p.clase] ?? 0) + 1;
    return { mes: m, partidas: del.length, clases, conDocumentoErp10: del.filter((p) => p.erp10_documento != null).length };
  });
  const conDoc = new Set(partidas.filter((p) => p.erp10_documento != null).map((p) => `${p.erp10_serie ?? ""}/${p.erp10_documento}`));
  const sinSumied = conDoc.size ? [...enErp].filter((k) => !conDoc.has(k)).length : null;

  return {
    ok: true, frase, nifFinal: finalDelNif(nif), lineas: n, desde: DESDE_PROBAR,
    enErp10: porMes.map((m) => ({ mes: m.mes, asientos: m.asientos, lineas: m.lineas, tipos: m.tipos, resumen: m.resumen, facturas: m.facturas })), pdf, deSumied,
    asientosSinSumied: sinSumied, ultimoConApuntes: ultimo,
  };
}
