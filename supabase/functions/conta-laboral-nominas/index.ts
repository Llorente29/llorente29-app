// supabase/functions/conta-laboral-nominas/index.ts
//
// LAB3g · LAS NÓMINAS ANTERIORES HECHAS EN CEGID: leerlas y enseñar su PDF. De Cegid SOLO SE LEE (_shared/erp10Laboral.ts, lista blanca).
//   · { accion: 'leer' }, solo con x-cron-secret: coge el turno de una empresa (_lab_nominas_cegid_tomar), y si acaba pronto el de otra, y la sigue por donde iba: qué meses tiene, las
//     nóminas de cada mes y sus PDF, que van al almacén privado «laboral-nominas». La despierta _lab_nominas_cegid_despertar (cron), a las horas del
//     despacho y solo si está encendido. Lo que hace una vuelta, en _shared/erp10LaboralNominas.ts.
//   · { accion: 'pdf', persona, nomina }, con la sesión: una dirección de un minuto para abrir ese PDF. Quién puede lo dice la base con esa
//     sesión (lab_nomina_cegid_pdf: el permiso de Laboral y poder ver a esa persona).
// En el registro, solo cuentas y la frase del fallo: ni nombres, ni NIF, ni importes, ni rutas.
// verify_jwt = false: las dos llaves se comprueban aquí.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { ClienteDiezNom, codigoDiezNom } from "../_shared/erp10Laboral.ts";
import { FalloNuestro, motivoDeCegid, textoDeRespuesta, vuelta, type Fuera } from "../_shared/erp10LaboralNominas.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const srv = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ALMACEN = "laboral-nominas";
const CONECTOR = "erp10_laboral";
/** No se empieza otra lectura pasado este tiempo. */
const TOPE_MS = 105_000;
/** Ni otra empresa pasado este: con lo que queda tiene que caberle la lista de sus meses. */
const OTRA_MS = 40_000;
/** Ni más PDF que estos por vuelta: descodificarlos y mirarlos gasta procesador, y la función tiene un tope de dos segundos. */
const TOPE_BYTES = 3_000_000;
/** Y a este se corta lo que se esté leyendo: la función muere a los 150 s, y antes hay que apuntar la vuelta y soltar el turno. */
const CORTE_MS = 130_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function rpc<T>(f: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await srv.rpc(f, args);
  if (error) throw new FalloNuestro(`Sumied no ha podido guardar o leer lo suyo (${f}, ${error.code ?? "?"}).`);
  return data as T;
}

const motivos = new Set<string>();
interface Turno { company_id: string; account_id: string; codigo: string; indice: boolean }

async function leer(t: Turno, desde: number, gastado: { bytes: number }) {
  const empresa = codigoDiezNom(t.codigo);
  if (empresa === null) throw new FalloNuestro("La empresa no tiene un código numérico de ERP10.");
  if (!(await cuentaPuedeSalir(srv, t.account_id))) throw new FalloNuestro("La cuenta no sale a Cegid (demo o pausada).");
  const { data: ac } = await srv.from("account_connector").select("id, connector!inner(code)")
    .eq("account_id", t.account_id).eq("scope", "account").eq("connector.code", CONECTOR).maybeSingle();
  if (!ac) throw new FalloNuestro("El despacho no está conectado con el laboral de Cegid.");
  const sec = (await rpc<{ secrets?: Record<string, string> } | null>("connector_secret_read", { p_account_connector_id: ac.id }))?.secrets ?? {};
  if (!sec.client_id || !sec.client_secret || !sec.username || !sec.password) throw new FalloNuestro("Faltan las claves del laboral de Cegid.");

  const api = new ClienteDiezNom({
    claves: { client_id: sec.client_id, client_secret: sec.client_secret, username: sec.username, password: sec.password },
    codigoEmpresa: empresa,
    // Sin seguir redirecciones (saldrían de la lista blanca, con las claves) y sin esperar sin fin.
    fetch: async (url, init) => {
      const queda = Math.max(1, Math.min(25_000, CORTE_MS - (Date.now() - desde)));
      const r = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(queda) });
      const texto = textoDeRespuesta(new Uint8Array(await r.arrayBuffer()));
      // El motivo de Cegid, una vez por lectura y sin su texto. El de la entrada no se mira: podría devolver las claves.
      if (r.status >= 500 && !url.includes("/Auth/") && !motivos.has(t.codigo)) { motivos.add(t.codigo); console.error(`conta-laboral-nominas · Cegid ${r.status} en ${new URL(url).pathname.split("/")[3] ?? "?"}: ${motivoDeCegid(texto)}`); }
      return { status: r.status, text: () => Promise.resolve(texto) };
    },
  });
  const p_company = t.company_id;
  const fuera: Fuera = {
    guardarIndice: async (trabajadores, meses) => { await rpc("_lab_nominas_cegid_indice", { p_company, p_trabajadores: trabajadores, p_meses: meses }); },
    falta: () => rpc("_lab_nominas_cegid_falta", { p_company }),
    guardarMes: async (anio, mes, filas) => {
      const r = await rpc<{ guardadas: number; sin_persona: number; sin_nif: number; borrar: string[] }>("_lab_nominas_cegid_guardar", { p_company, p_anio: anio, p_mes: mes, p_filas: filas });
      if (r.borrar.length) {
        const { error } = await srv.storage.from(ALMACEN).remove(r.borrar);
        if (error) console.error(`conta-laboral-nominas · quedan ${r.borrar.length} PDF sin quitar del almacén`);
      }
      return r;
    },
    mesFallido: async (anio, mes, p_fallo) => { await rpc("_lab_nominas_cegid_mes_fallo", { p_company, p_anio: anio, p_mes: mes, p_fallo }); },
    guardarPdf: async (n, pdf) => {
      gastado.bytes += pdf.length;
      const ruta = `${t.account_id}/${t.company_id}/${n.anio}/${String(n.mes).padStart(2, "0")}/${n.trabajador}-${n.contrato}.pdf`;
      const { error } = await srv.storage.from(ALMACEN).upload(ruta, pdf, { contentType: "application/pdf", upsert: true });
      if (error) throw new FalloNuestro("El almacén de Sumied no ha guardado un PDF.");
      await rpc("_lab_nominas_cegid_pdf", { p_company, p_anio: n.anio, p_mes: n.mes, p_trabajador: n.trabajador, p_contrato: n.contrato, p_ruta: ruta, p_bytes: pdf.length, p_fallo: null });
    },
    pdfFallido: async (n, p_fallo) => {
      await rpc("_lab_nominas_cegid_pdf", { p_company, p_anio: n.anio, p_mes: n.mes, p_trabajador: n.trabajador, p_contrato: n.contrato, p_ruta: null, p_bytes: null, p_fallo });
    },
  };
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
  return await vuelta(api, { empresa, indice: t.indice, hoy, queda: () => Date.now() - desde < TOPE_MS && gastado.bytes < TOPE_BYTES }, fuera);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* vacío */ }

  if (b.accion === "leer") {
    const esperado = Deno.env.get("CRON_SECRET") ?? "";
    if (!esperado || (req.headers.get("x-cron-secret") ?? "") !== esperado) return json({ error: "no autorizado" }, 401);
    try {
      const desde = Date.now();
      const hechas: Record<string, unknown>[] = [];
      const gastado = { bytes: 0 };
      motivos.clear();
      // Una empresa detrás de otra: con muchas pequeñas, una por despertar tardaría horas. La que se suelta no vuelve a salir hasta que pase su espera.
      while (!hechas.length || (Date.now() - desde < OTRA_MS && gastado.bytes < TOPE_BYTES)) {
        const t = await rpc<Turno | null>("_lab_nominas_cegid_tomar", { p_ya: b.ya === true });
        if (!t) break;
        let fallo: string | null;
        let hecho: Record<string, unknown> = {};
        try { const v = await leer(t, desde, gastado); hecho = { ...v }; fallo = v.fallo; } catch (x) { fallo = x instanceof FalloNuestro ? x.message : "No se ha podido leer."; }
        await rpc("_lab_nominas_cegid_soltar", { p_company: t.company_id, p_fallo: fallo });
        const dicho = { codigo: t.codigo, ...hecho, fallo };
        console.log(`conta-laboral-nominas · ${JSON.stringify(dicho)}`);
        hechas.push(dicho);
      }
      return json({ ok: hechas.every((h) => !h.fallo), empresas: hechas });
    } catch (x) {
      console.error(`conta-laboral-nominas · ${x instanceof FalloNuestro ? x.message : "error"}`);
      return json({ error: "no se ha podido seguir con las nóminas de Cegid" }, 500);
    }
  }

  if (b.accion === "pdf") {
    const { persona, nomina } = b;
    if (typeof persona !== "string" || !UUID.test(persona) || typeof nomina !== "string" || !UUID.test(nomina)) return json({ error: "faltan la persona o la nómina" }, 400);
    const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return json({ error: "Tu sesión ha caducado: vuelve a entrar." }, 401);
    const { data, error } = await sb.rpc("lab_nomina_cegid_pdf", { p_employee_id: persona, p_nomina: nomina });
    if (error || !data) {
      if (error?.code === "42501") return json({ error: "El PDF de una nómina lo ve quien tiene el permiso de Laboral." }, 403);
      if (error?.code === "P0002") return json({ error: "Esa nómina aún no tiene su PDF en Sumied." }, 404);
      return json({ error: "Ahora mismo no se puede abrir el PDF. Prueba otra vez." }, 500);
    }
    const { data: f, error: e2 } = await srv.storage.from(ALMACEN).createSignedUrl((data as { ruta: string }).ruta, 60);
    if (e2 || !f) return json({ error: "Ahora mismo no se puede abrir el PDF. Prueba otra vez." }, 500);
    return json({ ok: true, url: f.signedUrl });
  }
  return json({ error: "falta la acción (leer o pdf)" }, 400);
});
