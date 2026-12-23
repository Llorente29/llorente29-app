// supabase/functions/conta-drive-gastos/index.ts
//
// DRV1 · LA CARPETA DE DRIVE DE CADA EMPRESA (Julio, 17/12). Lo que decide está en ./pasada.ts y en
// _shared/drive/lector.ts (probados en tests/conta/drv1/); la base, en la 20261217T1630. Aquí solo se pone el mundo:
//   · Drive, con la cuenta de servicio (secreto GOOGLE_DRIVE_LECTOR, el JSON de su clave; solo lectura);
//   · el fichero, al bucket receipt-uploads de la cuenta (como el correo de entrada);
//   · la lectura, con ocr-albaran en modo «factura» (llamada interna, la misma que conta-facturas-entrada) y
//     _conta_drive_factura_desde_lectura (la fecha «desde» y el aviso de mes bloqueado, y luego
//     conta_factura_desde_lectura, que la deja en revisión);
//   · la base, con la clave de servicio.
//
// Quién la llama:
//   · pg_cron cada 15 minutos (_conta_drive_despertar, con x-cron-secret): todas las carpetas encendidas.
//   · Una persona (administrador o encargado), desde la Puerta: «lector» (el correo con el que compartir),
//     «comprobar» (que la carpeta se ve) y «pasar» (una pasada ahora por una carpeta encendida).
//
// MIG1 (23/12): además, el reloj busca en CLIENTES la carpeta de cada empresa que entra desde ERP10 (_shared/drive/aPunto.ts) y la
// lee con el permiso de Drive del despacho (conta_drive_conexion); aquí ese permiso solo se usa para leer. Las que alguien puso van primero.
//
// verify_jwt = false (config.toml): el reloj no trae token; a una persona se la comprueba dentro, con su token.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { falloDeLlamada, type ClaseFallo } from "../_shared/lecturaFallo.ts";
import { accesoDrive, bajarDeDrive, carpetaDelEnlace, claveDeServicio, FalloDrive, listarCarpeta, nombreDeCarpeta } from "../_shared/drive/lector.ts";
import { acceso as accesoDespacho, renombrar, subcarpetas } from "../_shared/drive/escritor.ts";
import { buscarParaLeer, porQueNoSeLee, type PorBuscar } from "../_shared/drive/aPunto.ts";
import { pasarCarpeta, type Carpeta, type PuertoDrive, type Visto } from "./pasada.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const CRON = Deno.env.get("CRON_SECRET") ?? null;
const CLAVE = claveDeServicio(Deno.env.get("GOOGLE_DRIVE_LECTOR"));
const BUCKET = "receipt-uploads";
// Tope por llamada: cabe holgado en el tiempo de una edge function; lo que no cabe va en la siguiente pasada.
const TOPE_MS = 110_000;
const TOPE_FICHEROS = 12;
const TOPE_FICHEROS_AUTOMATICA = 4; // son muchas carpetas: pocos de cada una, para que ninguna acapare la pasada
const DESCANSO_AUTOMATICA_MS = 55 * 60_000; // cada carpeta encontrada, una vez por hora
const BUSCAR_HASTA_MS = 40_000;
const SIN_CLAVE = "Falta el lector de Drive de Sumied (secreto GOOGLE_DRIVE_LECTOR): no se puede leer ninguna carpeta.";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

// deno-lint-ignore no-explicit-any
function puerto(sb: any, acceso: string, marca: boolean): PuertoDrive {
  const rpc = async <T>(f: string, a: Record<string, unknown>): Promise<T> => {
    const { data, error } = await sb.rpc(f, a);
    if (error) throw new Error(`${f}: ${error.message}`);
    return data as T;
  };
  return {
    listar: (id) => listarCarpeta(fetch, acceso, id),
    vistos: async (carpetaId) => {
      // De mil en mil: la base no da más filas por consulta, y una que faltara se volvería a bajar.
      const filas: { drive_id: string; md5: string; estado: Visto["estado"]; intentos: number }[] = [];
      for (let d = 0; ; d += 1000) {
        const { data, error } = await sb.from("conta_drive_fichero").select("drive_id, md5, estado, intentos").eq("carpeta_id", carpetaId).order("id").range(d, d + 999);
        if (error) throw new Error(`vistos: ${error.message}`);
        filas.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      return filas
        .map((v) => ({ clave: `${v.drive_id}:${v.md5 ?? ""}`, estado: v.estado, intentos: v.intentos }));
    },
    bajar: (id) => bajarDeDrive(fetch, acceso, id),
    sha256: async (b) => hex(await crypto.subtle.digest("SHA-256", b)),
    subir: async (ruta, bytes, tipo) => {
      const { error } = await sb.storage.from(BUCKET).upload(ruta, bytes, { contentType: tipo, upsert: true });
      if (error) throw new Error(`No se ha podido guardar el fichero: ${error.message}`);
    },
    llegada: async (carpetaId, x) => {
      const r = await rpc<{ id: string; ya_estaba: boolean; estado?: string | null }>("_conta_drive_llegada", {
        p_carpeta: carpetaId,
        p: { ruta: x.ruta, nombre: x.nombre, tipo: x.tipo, bytes: x.bytes, sha256: x.sha256, drive_id: x.driveId, ruta_drive: x.rutaDrive, creado: x.creado },
      });
      return { id: r.id, yaEstaba: r.ya_estaba, estado: r.estado ?? null };
    },
    // La misma lectura que conta-facturas-entrada (ocr-albaran en modo factura); el paso a factura, por la de Drive.
    leer: async (carpetaId, inboxId) => {
      const { data: l } = await sb.from("document_inbox").select("account_id, file_path").eq("id", inboxId).single();
      let http: number | null = null;
      let j: { session_id?: string; error?: string; clase?: string; causa?: string } = {};
      try {
        const r = await fetch(`${SUPABASE_URL}/functions/v1/ocr-albaran`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICIO}`, "x-internal-key": SERVICIO },
          body: JSON.stringify({ account_id: l!.account_id, file_paths: [l!.file_path], modo: "factura" }),
        });
        http = r.status;
        j = await r.json().catch(() => ({})) as typeof j;
        if (!r.ok) j.session_id = undefined;
      } catch { http = null; }
      if (!j.session_id) {
        const f = falloDeLlamada(http, j);
        const motivo: Record<ClaseFallo, string> = {
          caida: "No se ha podido leer: en ese momento no se podía leer ninguna factura. Está guardada.",
          documento: "No se ha podido leer este documento.",
        };
        await sb.from("document_inbox").update({
          status: "error", reason: motivo[f.clase], read_failure: f.clase, read_failure_cause: f.causa, read_failure_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).eq("id", inboxId);
        return { estado: "error", texto: motivo[f.clase] };
      }
      const f = await rpc<{ estado: string; texto: string }>("_conta_drive_factura_desde_lectura", { p_carpeta: carpetaId, p_inbox: inboxId, p_session: j.session_id });
      return { estado: f.estado, texto: f.texto };
    },
    apuntar: async (carpetaId, x) => {
      await rpc("_conta_drive_apuntar", {
        p_carpeta: carpetaId,
        p: { drive_id: x.driveId, md5: x.md5, nombre: x.nombre, ruta: x.ruta, creado: x.creado, inbox_id: x.inboxId, estado: x.estado, texto: x.texto },
      });
    },
    ...(marca ? { renombrar: (id: string, nombre: string) => renombrar(fetch, acceso, id, nombre) } : {}),
    ahora: () => Date.now(),
  };
}

type FilaCarpeta = { id: string; account_id: string; folder_id: string; desde: string; automatica: boolean };

/** El permiso de Drive de cada despacho, una vez por llamada. */
// deno-lint-ignore no-explicit-any
function permisos(sb: any) {
  const ya = new Map<string, Promise<string>>();
  return (cuenta: string) => {
    if (!ya.has(cuenta)) ya.set(cuenta, (async () => {
      const clientId = (Deno.env.get("CRM_GMAIL_CLIENT_ID") ?? "").trim(), clave = (Deno.env.get("CRM_GMAIL_CLIENT_SECRET") ?? "").trim();
      const { data } = await sb.rpc("_conta_drive_secreto", { p_cuenta: cuenta });
      if (!clientId || !clave || typeof data !== "string" || !data) throw new FalloDrive("sin_clave", "El despacho no tiene Drive conectado en Sumied.");
      return await accesoDespacho(fetch, { clientId, clave }, data);
    })());
    return ya.get(cuenta)!;
  };
}

/** MIG1 · La carpeta de cada empresa que entra desde ERP10. Una que falla no para a las demás: se vuelve a buscar en la vuelta siguiente. */
// deno-lint-ignore no-explicit-any
async function buscarCarpetas(sb: any, permiso: (cuenta: string) => Promise<string>, hastaMs: number): Promise<Record<string, number>> {
  const r: Record<string, number> = {};
  const { data, error } = await sb.rpc("conta_drive_por_buscar", { p_limite: 100 });
  if (error) { console.error(`conta-drive-gastos · por buscar: ${error.code}`); return { fallo: 1 }; }
  const hijas = new Map<string, { id: string; name: string }[]>();
  for (const c of (data ?? []) as PorBuscar[]) {
    if (Date.now() > hastaMs) break;
    try {
      if (!hijas.has(c.madre)) hijas.set(c.madre, await subcarpetas(fetch, await permiso(c.account_id), c.madre));
      const b = buscarParaLeer(hijas.get(c.madre)!, c);
      const { data: estado, error: e } = await sb.rpc("conta_drive_buscada", { p_company: c.company_id, p_carpetas: b.carpetas, p_dudosa: b.dudosa });
      if (e) throw new Error(e.code);
      r[estado as string] = (r[estado as string] ?? 0) + 1;
    } catch (e) {
      r.fallo = (r.fallo ?? 0) + 1;
      console.error(`conta-drive-gastos · buscar ${c.company_id} · ${(e as Error).message}`);
      if (!hijas.has(c.madre)) break; // sin poder abrir CLIENTES no se insiste con las demás
    }
  }
  return r;
}

// deno-lint-ignore no-explicit-any
async function pasar(sb: any, c: FilaCarpeta, por: "reloj" | "persona", hastaMs: number, permiso: (cuenta: string) => Promise<string>) {
  const pasada = (await sb.rpc("_conta_drive_tomar", { p_carpeta: c.id, p_por: por })).data as string | null;
  if (!pasada) return { carpeta: c.id, ok: true, texto: "Ya se está pasando esta carpeta: espera un momento." };
  try {
    if (!c.automatica && !CLAVE) throw new FalloDrive("sin_clave", SIN_CLAVE);
    const acceso = c.automatica ? await permiso(c.account_id) : await accesoDrive(fetch, CLAVE!);
    const carpeta: Carpeta = { id: c.id, accountId: c.account_id, folderId: c.folder_id, desde: c.desde, ...(c.automatica ? { saltar: porQueNoSeLee } : {}) };
    const r = await pasarCarpeta(carpeta, puerto(sb, acceso, c.automatica), { limite: c.automatica ? TOPE_FICHEROS_AUTOMATICA : TOPE_FICHEROS, hastaMs });
    await sb.rpc("_conta_drive_acabar", { p_pasada: pasada, p: {
      en_drive: r.enDrive, nuevos: r.nuevos, facturas: r.facturas, repetidas: r.repetidas, fuera: r.fuera, otros: r.otros,
      fallos: r.fallos, quedan: r.quedan, texto: r.texto, fallo: null } });
    return { carpeta: c.id, ok: true, texto: r.texto, resumen: r };
  } catch (e) {
    const fallo = (e as Error).message;
    console.error(`conta-drive-gastos · ${c.id} · ${fallo}`);
    await sb.rpc("_conta_drive_acabar", { p_pasada: pasada, p: { texto: `No se ha podido leer la carpeta: ${fallo}`, fallo } });
    return { carpeta: c.id, ok: false, texto: `No se ha podido leer la carpeta: ${fallo}` };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const empezo = Date.now();
  let body: Record<string, unknown> = {};
  try { body = (await req.json()) as Record<string, unknown>; } catch { /* vacío */ }
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });

  // El reloj: todas las carpetas encendidas, por turno, hasta el tope de tiempo.
  if (body.accion === "reloj") {
    if (!CRON || req.headers.get("x-cron-secret") !== CRON) return json({ ok: false, texto: "No." }, 401);
    const permiso = permisos(srv);
    const { data, error } = await srv.from("conta_drive_carpeta").select("id, account_id, folder_id, desde, automatica").eq("activa", true)
      .or(`automatica.eq.false,ultima_pasada_at.is.null,ultima_pasada_at.lt.${new Date(empezo - DESCANSO_AUTOMATICA_MS).toISOString()}`)
      .order("automatica", { ascending: true }).order("ultima_pasada_at", { ascending: true, nullsFirst: true });
    if (error) return json({ ok: false, texto: error.message }, 500);
    const hechas = [];
    const pasarlas = async (cuales: FilaCarpeta[]) => {
      for (const c of cuales) {
        if (Date.now() - empezo > TOPE_MS - 15_000) break;
        hechas.push(await pasar(srv, c, "reloj", empezo + TOPE_MS, permiso));
      }
    };
    const filas = (data ?? []) as FilaCarpeta[];
    await pasarlas(filas.filter((c) => !c.automatica));
    const buscadas = Date.now() - empezo < BUSCAR_HASTA_MS ? await buscarCarpetas(srv, permiso, empezo + BUSCAR_HASTA_MS) : {};
    if (Object.keys(buscadas).length) console.log(`conta-drive-gastos · carpetas de cliente: ${JSON.stringify(buscadas)}`);
    await pasarlas(filas.filter((c) => c.automatica));
    return json({ ok: true, carpetas: hechas.length, hechas, buscadas });
  }

  // Una persona, con su token.
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return json({ ok: false, texto: "Entra en Sumied para hacer esto." }, 401);
  const usr = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: quien } = await usr.auth.getUser(auth.slice(7));
  if (!quien?.user) return json({ ok: false, texto: "Entra en Sumied para hacer esto." }, 401);

  if (body.accion === "lector") {
    return CLAVE ? json({ ok: true, correo: CLAVE.correo }) : json({ ok: false, texto: SIN_CLAVE });
  }

  if (body.accion === "comprobar") {
    const company = typeof body.company_id === "string" ? body.company_id : "";
    const { error: noPuede } = await usr.rpc("conta_drive_carpetas", { p_company: company });
    if (noPuede) return json({ ok: false, texto: "Solo un administrador o un encargado de la cuenta." }, 403);
    const id = carpetaDelEnlace(typeof body.enlace === "string" ? body.enlace : "");
    if (!id) return json({ ok: false, texto: "Eso no es el enlace de una carpeta de Drive. Cópialo de la barra del navegador, con la carpeta abierta." });
    if (!CLAVE) return json({ ok: false, texto: SIN_CLAVE });
    try {
      const nombre = await nombreDeCarpeta(fetch, await accesoDrive(fetch, CLAVE), id);
      return json({ ok: true, folder_id: id, nombre, texto: `Veo la carpeta «${nombre}».` });
    } catch (e) {
      const m = (e as Error).message;
      return json({ ok: false, folder_id: id, texto: e instanceof FalloDrive && e.tipo !== "otro" ? `${m} El correo del lector es ${CLAVE.correo}.` : `No se ha podido comprobar: ${m}` });
    }
  }

  if (body.accion === "pasar") {
    const carpeta = typeof body.carpeta === "string" ? body.carpeta : "";
    const { data: puede } = await usr.rpc("conta_drive_puede_pasar", { p_carpeta: carpeta });
    if (puede !== true) return json({ ok: false, texto: "Solo un administrador o un encargado de la cuenta." }, 403);
    const { data: c } = await srv.from("conta_drive_carpeta").select("id, account_id, folder_id, desde, activa, automatica").eq("id", carpeta).single();
    if (!c?.activa) return json({ ok: false, texto: "La carpeta está apagada: enciéndela para que se lea." });
    return json(await pasar(srv, c as FilaCarpeta, "persona", empezo + TOPE_MS, permisos(srv)));
  }

  return json({ ok: false, texto: "No sé qué hacer con esto." }, 400);
});
