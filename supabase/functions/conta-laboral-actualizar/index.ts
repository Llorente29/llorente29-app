// supabase/functions/conta-laboral-actualizar/index.ts
//
// LAB3f · «ACTUALIZAR CON CEGID», EN EL SERVIDOR: lee las empresas del despacho, una detrás de otra, y trae a sus trabajadores. De Cegid SOLO SE LEE.
// La despierta _lab_cegid_despertar (el botón de Laboral, o el cron). Coge el turno (_lab_cegid_tomar), y de cada empresa:
//   1. lee a todos, de alta y de baja, con sus contratos (_shared/erp10LaboralTraer.ts);
//   2. los guarda, los ensaya y trae lo que esté claro, con las lab_listado_* de siempre (_shared/erp10LaboralLote.ts);
//   3. apunta cómo ha quedado (_lab_cegid_guardar). Lo dudoso queda en una lista y no frena.
// Al acabarse el tiempo deja el turno y la base la vuelve a llamar. Una empresa que falla se reintenta; si fallan cuatro seguidas, espera diez minutos, y si es que no la dejan entrar, se acaba.
// Solo con x-cron-secret; verify_jwt = false. En el registro, solo códigos de empresa y la frase del fallo: ni nombres, ni NIF.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { ClienteDiezNom, codigoDiezNom, FalloDiezNom, SIN_PERMISO } from "../_shared/erp10Laboral.ts";
import { COLUMNAS_CONEXION, COLUMNAS_CONTRATOS, leerTrabajadores } from "../_shared/erp10LaboralTraer.ts";
import { actualizarEmpresa, COLUMNAS_ENSAYADAS, FalloDeLote, filaEnsayada, type BaseQueTrae, type FilaEnsayada, type LecturaCegid } from "../_shared/erp10LaboralLote.ts";

const srv = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CONECTOR = "erp10_laboral";
/** No se empieza otra empresa pasado este tiempo, ni otra ficha pasado el segundo: la función muere a los 150 s, y antes hay que guardar lo leído. */
const OTRA_MS = 60_000;
const FICHAS_MS = 95_000;
/** Quien empieza pasado este tiempo y no acaba no ha tenido el turno entero: no le cuenta como intento. */
const TARDE_MS = 20_000;
const FALLOS_SEGUIDOS = 4;
const ESPERA_MIN = 10;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** No ha dado tiempo a leer la empresa. */
class FaltaTiempo extends Error {}
/** Las claves no están o no valen: no es cosa de una empresa. */
class SinClaves extends Error {}

/** Un fallo de Sumied, con una frase nuestra y sin lo que haya dicho la base (puede nombrar a alguien). */
class FalloNuestro extends Error {}

async function rpc<T>(f: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await srv.rpc(f, args);
  if (error) {
    const clave = /^[A-Z_]{5,40}/.exec(error.message ?? "")?.[0];
    throw new FalloNuestro(`Sumied no ha podido guardar lo leído (${typeof args.p_que === "string" ? args.p_que : f}, ${clave ?? error.code ?? "?"}).`);
  }
  return data as T;
}

interface Empresa { turno: string; account_id: string; empresa_id: string; codigo: string; nombre: string; traer: number[]; no_traer: number[]; borrados: number[]; restos: string[] }

async function clavesDe(cuenta: string) {
  if (!(await cuentaPuedeSalir(srv, cuenta))) throw new SinClaves("En la demo no se entra en Cegid.");
  const { data: ac } = await srv.from("account_connector").select("id, connector!inner(code)")
    .eq("account_id", cuenta).eq("scope", "account").eq("connector.code", CONECTOR).maybeSingle();
  if (!ac) throw new SinClaves("El despacho no está conectado con el laboral de Cegid.");
  const sec = (await rpc<{ secrets?: Record<string, string> } | null>("connector_secret_read", { p_account_connector_id: ac.id }))?.secrets ?? {};
  if (!sec.client_id || !sec.client_secret || !sec.username || !sec.password) throw new SinClaves("Faltan las claves del laboral de Cegid.");
  return { client_id: sec.client_id, client_secret: sec.client_secret, username: sec.username, password: sec.password };
}

function baseDe(turno: string): BaseQueTrae {
  // La señal de vida va antes y aparte: lo que tarda no puede tener cogida la fila que tocan los botones.
  const llamar = async <T>(p_que: string, p: Record<string, unknown>) => {
    await rpc("_lab_cegid_latido", { p_turno: turno });
    return await rpc<T>("_lab_cegid_listado", { p_turno: turno, p_que, p });
  };
  return {
    abrir: (nombre, huella, trabajadores, contratos) => llamar("abrir", { nombre, huella, cabeceras: { trabajadores, contratos } }),
    cargar: async (lote, filas, deNuevo, hoja) => {
      for (let i = 0; i < filas.length; i += 500) {
        await llamar("cargar", { lote, de_nuevo: deNuevo && i === 0, filas: filas.slice(i, i + 500).map((f) => ({ fila: f.fila, hoja, datos: f.datos })) });
      }
    },
    mapear: (lote, trabajadores, contratos) => llamar("mapear", { lote, mapeo: { trabajadores, contratos } }),
    ensayar: (lote, filas) => llamar("ensayar", { lote, filas }),
    elegir: (lote, fila, accion) => llamar("elegir", { lote, fila, accion }),
    aplicar: (lote, resumen) => llamar("aplicar", { lote, resumen }),
    ficha: (lote) => llamar("ficha", { lote }),
    deshacer: (lote) => llamar("deshacer", { lote }),
    filas: async (lote, hoja) => {
      const out: FilaEnsayada[] = [];
      for (;;) {
        const { data, error } = await srv.from("lab_import_fila").select(COLUMNAS_ENSAYADAS).eq("lote_id", lote).eq("hoja", hoja).order("fila_n").range(out.length, out.length + 999);
        if (error) throw new FalloNuestro("Sumied no ha podido volver a leer lo guardado.");
        out.push(...(data ?? []).map(filaEnsayada));
        if ((data ?? []).length < 1000) return out;
      }
    },
  };
}

async function hacer(e: Empresa, claves: Awaited<ReturnType<typeof clavesDe>>, queda: () => boolean) {
  const codigo = codigoDiezNom(e.codigo);
  if (codigo === null) throw new FalloNuestro("La empresa no tiene un código numérico de ERP10.");
  const base = baseDe(e.turno);
  const api = new ClienteDiezNom({
    claves, codigoEmpresa: codigo,
    // Sin seguir redirecciones (saldrían de la lista blanca, con las claves) y sin esperar sin fin.
    fetch: (url, init) => fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(20_000) }),
  });
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
  const t = await leerTrabajadores(api, { empresa: codigo, nombre: e.nombre, conBajas: true, desde: 0, hoy, queda });
  if (t.sigue !== null) throw new FaltaTiempo(`No ha dado tiempo a leer a sus ${t.pedidos} trabajadores.`);
  const l = { ...t, columnas: COLUMNAS_CONEXION, columnasContratos: COLUMNAS_CONTRATOS } as unknown as LecturaCegid;
  return await actualizarEmpresa(base, { id: e.empresa_id, codigo: e.codigo, nombre: e.nombre }, l, { traer: new Set(e.traer), noTraer: new Set(e.no_traer), borrados: new Set(e.borrados) }, hoy);
}

async function vuelta(): Promise<{ hechas: number; fallos: number }> {
  const desde = Date.now();
  const lleva = () => Date.now() - desde;
  let hechas = 0, fallos = 0, seguidos = 0, sinEntrar = 0;
  let e = await rpc<Empresa | null>("_lab_cegid_tomar", {});
  if (!e) return { hechas, fallos };
  const turno = e.turno;
  let espera = 0;
  let parar: string | null = null;
  try {
    let claves: Awaited<ReturnType<typeof clavesDe>> | null = null;
    while (e) {
      const p = { p_turno: turno, p_empresa: e.empresa_id };
      const tarde = lleva() > TARDE_MS;
      try {
        claves ??= await clavesDe(e.account_id);
        const r = await hacer(e, claves, () => lleva() < FICHAS_MS);
        await rpc("_lab_cegid_guardar", { ...p, p_estado: r.estado, p_lote: r.lote, p_cuenta: r.cuenta, p_revisar: r.revisar });
        hechas++; seguidos = 0; sinEntrar = 0;
        // Lo que se leyó otras veces y no se trajo, cuando ya está guardado lo nuevo: hasta entonces la pantalla saca de ahí los nombres.
        for (const lote of e.restos) {
          await baseDe(turno).deshacer(lote).catch((x: Error) => console.error(`conta-laboral-actualizar · empresa ${e!.codigo}: no se ha borrado una lectura de antes. ${x.message}`));
        }
      } catch (x) {
        if (x instanceof SinClaves) { parar = x.message; break; }
        if (x instanceof FaltaTiempo && tarde) { await rpc("_lab_cegid_guardar", { ...p, p_estado: "otra_vez" }); break; }
        const m = x instanceof FalloDiezNom || x instanceof FalloNuestro || x instanceof FaltaTiempo || x instanceof FalloDeLote ? x.message : "No se ha podido leer de Cegid.";
        console.error(`conta-laboral-actualizar · empresa ${e.codigo}: ${m}`);
        await rpc("_lab_cegid_guardar", { ...p, p_estado: "fallo", p_motivo: m });
        fallos++;
        // Con el usuario rechazado una y otra vez, insistir puede bloquearlo: se acaba. Si es que Cegid no contesta, se espera.
        if (x instanceof FalloDiezNom && (m === SIN_PERMISO || m.startsWith("Cegid no ha dejado entrar (400)"))) sinEntrar++;
        if (++seguidos >= FALLOS_SEGUIDOS) { if (sinEntrar >= FALLOS_SEGUIDOS) parar = m; else espera = ESPERA_MIN; break; }
      }
      e = lleva() < OTRA_MS ? await rpc<Empresa | null>("_lab_cegid_tomar", { p_turno: turno }) : null;
    }
  } finally {
    if (parar) await rpc("_lab_cegid_parar", { p_turno: turno, p_motivo: parar });
    else await rpc("_lab_cegid_soltar", { p_turno: turno, p_espera: espera });
  }
  return { hechas, fallos };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  if (!esperado || (req.headers.get("x-cron-secret") ?? "") !== esperado) return json({ error: "no autorizado" }, 401);
  try {
    const r = await vuelta();
    if (r.hechas + r.fallos) console.log(`conta-laboral-actualizar · ${r.hechas} empresas hechas, ${r.fallos} con fallo`);
    return json({ ok: true, ...r });
  } catch (x) {
    console.error(`conta-laboral-actualizar · ${x instanceof FalloNuestro ? x.message : "error"}`);
    return json({ error: "no se ha podido seguir con la actualización de Cegid" }, 500);
  }
});
