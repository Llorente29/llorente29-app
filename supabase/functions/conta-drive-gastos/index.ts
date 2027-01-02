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
// lee con el permiso de Drive del despacho (conta_drive_conexion); aquí ese permiso se usa para leer y para la marca del nombre. Las que alguien puso van primero.
//
// LOT1 (23/12): las carpetas que encontró Sumied se leen por lotes, a mitad de precio (./lotes.ts). Cada vuelta del reloj recoge primero lo que ha
// llegado y después manda más. Para volver a leerlas en el acto, sin desplegar: DRIVE_SIN_LOTES = 1 (lo ya mandado se sigue recogiendo).
//
// DRV2 (24/12): si hay un rastreo pedido (conta_drive_rastreo), esa vuelta del reloj es para él: mira los nombres de todas las carpetas que alcanza el
// permiso del despacho y apunta las que pueden ser de los clientes sin carpeta (_shared/drive/rastreo.ts). No enciende ninguna lectura.
//
// DRV3 (25/12): antes de cada carpeta encontrada por Sumied se mira el gasto del mes (_conta_drive_gasto); en el tope no se manda más. Sin poder mirarlo,
// tampoco. Al acabar la vuelta, _conta_drive_avisar avisa por correo del tope y de los ficheros que se han dejado de intentar.
//
// PAP1 (26/12): «papel», solo del servidor (x-cron-secret): a facturas que ya están y no tienen documento les pone sus páginas de un PDF de su carpeta de
// Drive (./papel.ts). «permiso_de» dice con el Drive de qué despacho se lee; sin él, con la cuenta de servicio.
//
// MIG1b (30/12): en las carpetas que puso una persona (QBO, Anny), la marca del nombre dice cómo está cada fichero en la contabilidad (./marca.ts):
// [CONTABILIZADA], [REPETIDA], [POR REVISAR], [NO ES FACTURA], [ANTERIOR] o [SIN LEER]. Se leen con la cuenta de servicio, que no puede cambiar nombres,
// y se marcan con el permiso de Drive de su despacho. Si no lo hay, se leen igual y se quedan sin marca.
//
// DRV4 (Julio, 30/12: «en el resto de clientes veo facturas sin procesar»): esa misma marca, en todas las carpetas. [LEÍDA] ya no se pone: no decía si estaba
// contabilizada. El rastreo dice además en qué carpetas hay papeles del trimestre que no son de ningún cliente conocido.
//
// VAR1 (30/12): un PDF con varias facturas se separa y cada una entra como un papel propio (./pasada.ts, _shared/variasFacturas.ts). Cómo se separa se pregunta
// una vez a ocr-albaran (modo «partir») y se guarda en conta_drive_reparto. «mirar_leidos», solo del servidor, mira los que ya se leyeron enteros.
//
// DSP1 (01/01): un despacho puede compartir con el lector la carpeta donde tiene las de todos sus clientes, en vez de dar el permiso de su Drive.
// «mirar_despacho» dice qué subcarpeta es de cada empresa (las confirma una persona, conta_drive_carpetas_poner) y esas se leen con el lector, como las
// que encuentra Sumied (lotes, filtro y tope de gasto) y sin marca en el nombre: el lector no puede cambiarlo.
//
// verify_jwt = false (config.toml): el reloj no trae token; a una persona se la comprueba dentro, con su token.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { falloDeLlamada, type ClaseFallo } from "../_shared/lecturaFallo.ts";
import { accesoDrive, bajarDeDrive, carpetaDelEnlace, claveDeServicio, FalloDrive, listarCarpeta, nombreDeCarpeta } from "../_shared/drive/lector.ts";
import { acceso as accesoDespacho, esDelDespacho, renombrar, subcarpetas } from "../_shared/drive/escritor.ts";
import { buscarParaLeer, porQueNoSeLee, repartirCarpetas, type PorBuscar } from "../_shared/drive/aPunto.ts";
import { ficherosDesde, rastrear, sinCliente, todasLasCarpetas, type SinCarpeta } from "../_shared/drive/rastreo.ts";
import { compartidas, hallar, mirarTodas, type PorMirar } from "../_shared/drive/mirada.ts";
import { estadoNuevo, estadoValido, type EstadoLote } from "../_shared/lecturaLote.ts";
import { PDFDocument } from "npm:pdf-lib@1.17.1";
import { partesGuardadas, type Entendido } from "../_shared/variasFacturas.ts";
import { piezasDe, ponerPapeles, type PuertoPapel } from "./papel.ts";
import { esDePaso, recogerPendientes, type FicheroMandado, type Pendiente, type PuertoLotes, type Vuelta } from "./lotes.ts";
import { marcaDePieza, marcaDeVarias, marcasDeLaCarpeta, type FacturaDelFichero, type Marca } from "./marca.ts";
import { clave, demasiadasPaginas, MAX_PAGINAS, pasarCarpeta, permisoParaMarcar, pieza, siSePuedeCortar, type Carpeta, type Contestado, type EstadoFichero, type PdfAbierto, type PuertoDrive, type Reparto, type Visto } from "./pasada.ts";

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
const TOPE_FICHEROS_LOTE = 15; // mandar es rápido: no hay que esperar a que se lea
const RECOGER_HASTA_MS = 45_000;
const RECOGER_CADA_MS = 10 * 60_000;
const POR_LOTES = (Deno.env.get("DRIVE_SIN_LOTES") ?? "").trim() !== "1";
const DESCANSO_AUTOMATICA_MS = 55 * 60_000; // cada carpeta encontrada, una vez por hora
const BUSCAR_HASTA_MS = 40_000;
const SIN_CLAVE = "Falta el lector de Drive de Sumied (secreto GOOGLE_DRIVE_LECTOR): no se puede leer ninguna carpeta.";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

// deno-lint-ignore no-explicit-any
type Sb = any;

/** Una llamada a ocr-albaran por esa llegada: en el acto (sin estado) o una vuelta más del lote. */
async function leerInbox(sb: Sb, inboxId: string, lote: EstadoLote | null): Promise<Vuelta> {
  const { data: l } = await sb.from("document_inbox").select("account_id, file_path").eq("id", inboxId).single();
  let http: number | null;
  let j: { session_id?: string; lote?: unknown } = {};
  try {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/ocr-albaran`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICIO}`, "x-internal-key": SERVICIO },
      body: JSON.stringify({ account_id: l!.account_id, file_paths: [l!.file_path], modo: "factura", ...(lote ? { lote } : {}) }),
    });
    http = r.status;
    j = await r.json().catch(() => ({})) as typeof j;
  } catch { http = null; }
  const sigue = estadoValido(j.lote);
  if (http === 202 && sigue) return { que: "espera", estado: sigue };
  if (http != null && http < 300 && j.session_id) return { que: "leida", sesion: j.session_id };
  // Con un lote en marcha, un fallo de paso no tira lo que ya está pagado: se vuelve a mirar.
  if (lote?.lotes.length && esDePaso(http, j)) return { que: "otra_vez" };
  return { que: "fallo", http, cuerpo: j };
}

async function aFactura(sb: Sb, carpetaId: string, inboxId: string, sesion: string): Promise<{ estado: string; texto: string }> {
  const { data, error } = await sb.rpc("_conta_drive_factura_desde_lectura", { p_carpeta: carpetaId, p_inbox: inboxId, p_session: sesion });
  if (error) throw new Error(`_conta_drive_factura_desde_lectura: ${error.message}`);
  return { estado: data.estado, texto: data.texto };
}

async function apuntarFallo(sb: Sb, inboxId: string, http: number | null, cuerpo: unknown): Promise<{ texto: string; caida: boolean }> {
  const f = falloDeLlamada(http, cuerpo);
  const motivo: Record<ClaseFallo, string> = {
    caida: "No se ha podido leer: en ese momento no se podía leer ninguna factura. Está guardada.",
    documento: "No se ha podido leer este documento.",
  };
  await sb.from("document_inbox").update({
    status: "error", reason: motivo[f.clase], read_failure: f.clase, read_failure_cause: f.causa, read_failure_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("id", inboxId);
  return { texto: motivo[f.clase], caida: f.clase === "caida" };
}

/** VAR1 · Un PDF abierto. Las páginas se sacan de una factura en una, y sin fecha dentro: el mismo corte da siempre el mismo fichero. */
async function abrirPdf(bytes: Uint8Array): Promise<PdfAbierto | null> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
    if (!doc.getPageCount()) return null;
  } catch { return null; }
  return {
    paginas: doc.getPageCount(),
    protegido: doc.isEncrypted,
    cortar: async (paginas) => {
      if (doc.isEncrypted) throw new Error("El PDF está protegido: no se pueden sacar sus facturas.");
      const nuevo = await PDFDocument.create({ updateMetadata: false });
      for (const h of await nuevo.copyPages(doc, paginas.map((k) => k - 1))) nuevo.addPage(h);
      return await nuevo.save();
    },
  };
}

type FilaReparto = { id: string; drive_id: string; md5: string; paginas: number; estado: Reparto["estado"]; partes: unknown };

/** Un reparto de la base. Si sus partes no valen, es una duda: nunca se separa con algo que no cuadra. */
function repartoDe(x: FilaReparto): Reparto {
  const partes = x.estado === "una" || x.estado === "duda" ? [] : partesGuardadas(x.partes, x.paginas);
  return { id: x.id, estado: partes ? x.estado : "duda", partes: partes ?? [] };
}

/** VAR1 · Cuántas facturas trae un PDF ya subido. Si otro fichero igual ya se miró en ese despacho, vale lo de entonces: los dos se separan igual. */
async function preguntarReparto(sb: Sb, accountId: string, x: { ruta: string; md5: string | null; paginas: number }): Promise<Contestado> {
  if (x.md5) {
    const { data, error } = await sb.from("conta_drive_reparto").select("id, drive_id, md5, paginas, estado, partes").eq("account_id", accountId).eq("md5", x.md5).neq("estado", "duda").limit(1);
    if (error) throw new Error(`lo que se sabe de un PDF igual: ${error.message}`);
    const igual = (data ?? [])[0] as FilaReparto | undefined;
    if (igual?.estado === "una") return { que: "contesta", entendido: { que: "una" }, uso: null };
    const partes = igual ? partesGuardadas(igual.partes, x.paginas) : null;
    if (partes) return { que: "contesta", entendido: { que: "varias", partes }, uso: null };
  }
  let http: number | null;
  let j: { que?: unknown; partes?: unknown; motivo?: unknown; uso?: unknown } = {};
  try {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/ocr-albaran`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICIO}`, "x-internal-key": SERVICIO },
      body: JSON.stringify({ account_id: accountId, file_paths: [x.ruta], modo: "partir", paginas: x.paginas }),
    });
    http = r.status;
    j = await r.json().catch(() => ({})) as typeof j;
  } catch { http = null; }
  if (http === 200) {
    if (j.que === "una") return { que: "contesta", entendido: { que: "una" }, uso: j.uso };
    if (j.que === "duda") return { que: "contesta", entendido: { que: "duda", motivo: typeof j.motivo === "string" ? j.motivo : "" }, uso: j.uso };
    const partes = j.que === "varias" ? partesGuardadas(j.partes, x.paginas) : null;
    if (partes) return { que: "contesta", entendido: { que: "varias", partes }, uso: j.uso };
    if (j.que === "varias") return { que: "contesta", entendido: { que: "duda", motivo: "las páginas de cada factura no cuadran" }, uso: j.uso }; // ha contestado y se ha pagado: no es una caída
  }
  return { que: "fallo", ...falloDeLlamada(http === 200 ? null : http, j) };
}

/** VAR1 · Guarda lo contestado; devuelve lo que queda en la base, que es lo que manda. */
async function guardarReparto(sb: Sb, carpetaId: string, f: { driveId: string; md5: string | null; nombre: string; ruta: string; creado: string | null }, paginas: number, x: Entendido, uso: unknown): Promise<Reparto> {
  const { data, error } = await sb.rpc("_conta_drive_reparto_guardar", { p_carpeta: carpetaId, p: {
    drive_id: f.driveId, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado, paginas, uso: uso ?? null,
    estado: x.que === "varias" ? "propuesto" : x.que, partes: x.que === "varias" ? x.partes : null, motivo: x.que === "duda" ? x.motivo : null } });
  if (error) throw new Error(`_conta_drive_reparto_guardar: ${error.message}`);
  return repartoDe(data as FilaReparto);
}

/** VAR1 · Lo que se sabe de los PDF de una carpeta, por su clave. */
async function repartosDe(sb: Sb, carpetaId: string): Promise<Map<string, Reparto>> {
  const out = new Map<string, Reparto>();
  for (let d = 0; ; d += 1000) {
    const { data, error } = await sb.from("conta_drive_reparto").select("id, drive_id, md5, paginas, estado, partes").eq("carpeta_id", carpetaId).order("id").range(d, d + 999);
    if (error) throw new Error(`los repartos: ${error.message}`);
    for (const x of (data ?? []) as FilaReparto[]) out.set(`${x.drive_id}:${x.md5}`, repartoDe(x));
    if ((data ?? []).length < 1000) return out;
  }
}

/**
 * VAR1 · Los PDF ya leídos enteros, por si traen más facturas: solo se mira y se guarda lo que traen (conta_drive_reparto, «propuesto»). No se lee ni se crea
 * ninguna factura ni cambia ningún fichero: eso empieza cuando se activa, uno a uno, con _conta_drive_reparto_activar.
 */
async function mirarLeidos(sb: Sb, limite: number, hastaMs: number): Promise<Record<string, number>> {
  const r: Record<string, number> = { mirados: 0, de_una_pagina: 0, una: 0, varias: 0, duda: 0, fallo: 0, frenados: 0, despues: 0 };
  const gasto = freno(sb);
  const enCurso = new Set<string>(); // dos copias del mismo PDF, una detrás de otra: la segunda ya sabe lo de la primera
  const { data, error } = await sb.rpc("_conta_drive_repartos_por_mirar", { p_limite: limite });
  if (error) throw new Error(`por mirar: ${error.message}`);
  const cola = [...(data ?? [])] as { carpeta_id: string; account_id: string; drive_id: string; md5: string; nombre: string; ruta: string; creado: string | null; file_path: string }[];
  const uno = async () => {
    for (let x = cola.shift(); x && Date.now() < hastaMs; x = cola.shift()) {
      if (enCurso.has(x.md5)) { r.despues++; continue; }
      enCurso.add(x.md5);
      try {
        gasto.olvidar(x.account_id);
        if (!await gasto.puede(x.account_id)) { r.frenados++; continue; }
        const { data: b, error: e } = await sb.storage.from(BUCKET).download(x.file_path);
        if (e || !b) throw new Error(e?.message ?? "no está en el almacén");
        const pdf = await abrirPdf(new Uint8Array(await b.arrayBuffer()));
        const paginas = pdf?.paginas ?? 1;
        const f = { driveId: x.drive_id, md5: x.md5, nombre: x.nombre, ruta: x.ruta, creado: x.creado };
        r.mirados++;
        if (!pdf || paginas > MAX_PAGINAS) { await guardarReparto(sb, x.carpeta_id, f, paginas, pdf ? demasiadasPaginas(paginas) : { que: "duda", motivo: "no se puede abrir para mirar cuántas trae" }, null); r.duda++; continue; }
        if (paginas < 2) { await guardarReparto(sb, x.carpeta_id, f, paginas, { que: "una" }, null); r.de_una_pagina++; continue; }
        const c = await preguntarReparto(sb, x.account_id, { ruta: x.file_path, md5: x.md5, paginas });
        if (c.que === "fallo") { r.fallo++; continue; }
        const g = await guardarReparto(sb, x.carpeta_id, f, paginas, siSePuedeCortar(c.entendido, pdf), c.uso);
        r[g.estado === "una" || g.estado === "duda" ? g.estado : "varias"]++;
      } catch (e) {
        r.fallo++;
        console.error(`conta-drive-gastos · mirar ${x.drive_id} · ${(e as Error).message}`);
      } finally { enCurso.delete(x.md5); }
    }
  };
  await Promise.all([uno(), uno(), uno()]);
  return r;
}

/** LOT1 · La base y la lectura de ./lotes.ts. */
function puertoLotes(sb: Sb): PuertoLotes {
  const bien = ({ error }: { error: { message: string } | null }, que: string) => { if (error) throw new Error(`${que}: ${error.message}`); };
  return {
    tomar: async (limite) => {
      const { data, error } = await sb.rpc("_conta_drive_lotes_tomar", { p_limite: limite, p_descanso_ms: RECOGER_CADA_MS });
      if (error) throw new Error(`tomar los lotes: ${error.message}`);
      return ((data ?? []) as { inbox_id: string; carpeta_id: string; fichero: FicheroMandado; estado: unknown }[])
        .map((x): Pendiente => ({ inboxId: x.inbox_id, carpetaId: x.carpeta_id, fichero: x.fichero, estado: estadoValido(x.estado) ?? estadoNuevo() }));
    },
    yaEsta: async (inboxId) => {
      const { data, error } = await sb.from("document_inbox").select("status, supplier_invoice_id").eq("id", inboxId).single();
      if (error) throw new Error(`la llegada: ${error.message}`);
      if (data.supplier_invoice_id) return "factura";
      const como: Record<string, EstadoFichero> = { repetida: "repetida", no_es_factura: "no_es_factura", error: "error", descartado: "fuera" };
      return como[data.status] ?? null;
    },
    avanzar: (p) => leerInbox(sb, p.inboxId, p.estado),
    guardar: async (inboxId, estado) => bien(await sb.from("conta_drive_lote").update({ estado }).eq("inbox_id", inboxId), "guardar el lote"),
    aFactura: (p, sesion) => aFactura(sb, p.carpetaId, p.inboxId, sesion),
    fallo: async (p, http, cuerpo) => (await apuntarFallo(sb, p.inboxId, http, cuerpo)).texto,
    apuntar: async (p, estado, texto) => {
      const f = p.fichero;
      bien(await sb.rpc("_conta_drive_apuntar", { p_carpeta: p.carpetaId, p: { drive_id: f.driveId, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado, inbox_id: p.inboxId, estado, texto } }), "apuntar");
    },
    quitar: async (inboxId) => bien(await sb.from("conta_drive_lote").delete().eq("inbox_id", inboxId), "quitar el lote"),
    ahora: () => Date.now(),
  };
}

/** MIG1b · Cómo está cada fichero de esa carpeta en la contabilidad: su factura (o la que repite), si está en los libros y por qué se apartó. */
async function marcasContables(sb: Sb, carpetaId: string, presentes: ReadonlySet<string>, repasada: boolean): Promise<Map<string, Marca>> {
  const bien = <T>({ data, error }: { data: T[] | null; error: { message: string } | null }, que: string): T[] => { if (error) throw new Error(`${que}: ${error.message}`); return data ?? []; };
  /** De cien en cien: la lista va en la dirección, y mil no caben. */
  const porIds = async <T>(tabla: string, columnas: string, campo: string, ids: string[], mas: (q: Sb) => Sb = (q) => q): Promise<T[]> => {
    const out: T[] = [];
    for (let i = 0; i < ids.length; i += 100) out.push(...bien<T>(await mas(sb.from(tabla).select(columnas).in(campo, ids.slice(i, i + 100))), tabla));
    return out;
  };
  const ficheros: { drive_id: string; md5: string; estado: EstadoFichero; texto: string | null; creado_en_drive: string | null; inbox_id: string | null }[] = [];
  for (let d = 0; ; d += 1000) {
    const x = bien<(typeof ficheros)[number]>(await sb.from("conta_drive_fichero").select("drive_id, md5, estado, texto, creado_en_drive, inbox_id").eq("carpeta_id", carpetaId).order("id").range(d, d + 999), "los ficheros");
    ficheros.push(...x);
    if (x.length < 1000) break;
  }
  const unicos = (x: (string | null)[]) => [...new Set(x.filter((y): y is string => !!y))];
  const llegadas = new Map((await porIds<{ id: string; supplier_invoice_id: string | null; duplicate_of_invoice_id: string | null }>("document_inbox", "id, supplier_invoice_id, duplicate_of_invoice_id", "id", unicos(ficheros.map((f) => f.inbox_id))))
    .map((l) => [l.id, l.supplier_invoice_id ?? l.duplicate_of_invoice_id]));
  const filas = await porIds<{ id: string; status: string; discard_reason: string | null; journal_entry_id: string | null }>("supplier_invoice", "id, status, discard_reason, journal_entry_id", "id", unicos([...llegadas.values()]));
  const validados = new Set((await porIds<{ id: string }>("journal_entry", "id", "id", unicos(filas.map((f) => f.journal_entry_id)), (q) => q.eq("status", "validado"))).map((e) => e.id));
  const apuntadas = new Set((await porIds<{ documento_id: string }>("conta_estimacion_grupo", "documento_id", "documento_id", filas.map((f) => f.id), (q) => q.eq("documento", "recibida"))).map((g) => g.documento_id));
  const facturas = new Map(filas.map((f): [string, FacturaDelFichero] => [f.id, { estado: f.status, motivo: f.discard_reason, enLibros: apuntadas.has(f.id) || (!!f.journal_entry_id && validados.has(f.journal_entry_id)) }]));
  // VAR1 · Un PDF con varias facturas se marca por cómo están todas las que trae, también las que aún no se han visto.
  const conVarias = [...await repartosDe(sb, carpetaId)].filter(([k, x]) => presentes.has(k) && x.estado !== "una");
  const piezasDelPdf = (k: string, x: Reparto) => { const i = k.indexOf(":"); return x.partes.map((_, n) => clave(pieza({ id: k.slice(0, i), md5: k.slice(i + 1) }, n + 1))); };
  const piezas = new Set(conVarias.flatMap(([k, x]) => (x.estado === "varias" ? piezasDelPdf(k, x) : [])));
  const papeles = ficheros.map((f) => {
    const facturaId = llegadas.get(f.inbox_id ?? "") ?? null;
    return { clave: `${f.drive_id}:${f.md5 ?? ""}`, md5: f.md5 ?? "", estado: f.estado, texto: f.texto, creado: f.creado_en_drive, facturaId, factura: facturas.get(facturaId ?? "") ?? null };
  });
  const marcas = marcasDeLaCarpeta(papeles, new Set([...presentes, ...piezas]), repasada);
  const dePieza = new Map(papeles.filter((f) => piezas.has(f.clave)).map((f) => [f.clave, marcaDePieza(f, marcas.get(f.clave) ?? null)]));
  const sinLeer = new Set(ficheros.filter((f) => f.estado === "error").map((f) => `${f.drive_id}:${f.md5 ?? ""}`));
  for (const [k, x] of conVarias) {
    if (x.estado === "varias") marcas.set(k, marcaDeVarias(piezasDelPdf(k, x).map((y) => dePieza.get(y) ?? null)));
    else if (!sinLeer.has(k)) marcas.set(k, "[POR REVISAR]"); // trae más facturas que la que se leyó, y las demás aún no han entrado
  }
  for (const k of piezas) marcas.delete(k);
  return marcas;
}

function puerto(sb: Sb, acceso: string, marca: string | null, repasada: boolean, porLotes: boolean): PuertoDrive {
  const rpc = async <T>(f: string, a: Record<string, unknown>): Promise<T> => {
    const { data, error } = await sb.rpc(f, a);
    if (error) throw new Error(`${f}: ${error.message}`);
    return data as T;
  };
  return {
    listar: (id) => listarCarpeta(fetch, acceso, id),
    vistos: async (carpetaId) => {
      // De mil en mil: la base no da más filas por consulta, y una que faltara se volvería a bajar.
      const filas: { drive_id: string; md5: string; estado: Visto["estado"]; intentos: number; agotado: boolean }[] = [];
      for (let d = 0; ; d += 1000) {
        const { data, error } = await sb.rpc("_conta_drive_vistos", { p_carpeta: carpetaId }).order("drive_id").order("md5").range(d, d + 999);
        if (error) throw new Error(`vistos: ${error.message}`);
        filas.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      // LOT1 · Lo mandado y aún sin leer: visto también, y manda sobre lo apuntado (un fallo que se está reintentando).
      const mandados: Visto[] = [];
      for (let d = 0; ; d += 1000) {
        const { data, error } = await sb.from("conta_drive_lote").select("fichero").eq("carpeta_id", carpetaId).order("inbox_id").range(d, d + 999);
        if (error) throw new Error(`mandados: ${error.message}`);
        mandados.push(...((data ?? []) as { fichero: FicheroMandado }[]).map((x) => ({ clave: `${x.fichero.driveId}:${x.fichero.md5 ?? ""}`, estado: "enviado" as const, intentos: 0 })));
        if ((data ?? []).length < 1000) break;
      }
      return [...filas.map((v) => ({ clave: `${v.drive_id}:${v.md5 ?? ""}`, estado: v.estado, intentos: v.intentos, agotado: v.agotado })), ...mandados];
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
    enLote: async (inboxId) => {
      const { data, error } = await sb.from("conta_drive_lote").select("inbox_id").eq("inbox_id", inboxId).maybeSingle();
      if (error) throw new Error(`en lote: ${error.message}`);
      return !!data;
    },
    // La misma lectura que conta-facturas-entrada (ocr-albaran en modo factura); el paso a factura, por la de Drive.
    leer: async (carpetaId, inboxId, fichero) => {
      const v = await leerInbox(sb, inboxId, porLotes ? estadoNuevo() : null);
      if (v.que === "espera") {
        const { data: l } = await sb.from("document_inbox").select("account_id").eq("id", inboxId).single();
        const { error } = await sb.from("conta_drive_lote").insert({ inbox_id: inboxId, account_id: l!.account_id, carpeta_id: carpetaId, fichero: { ...fichero, mandado: Date.now() }, estado: v.estado });
        if (error) throw new Error(`apuntar el lote: ${error.message}`);
        await sb.from("document_inbox").update({ status: "leyendo", reason: "La estoy leyendo: puede tardar unas horas.", updated_at: new Date().toISOString() }).eq("id", inboxId);
        return { estado: "enviado", texto: "Mandada a leer." };
      }
      if (v.que !== "leida") return { estado: "error", ...await apuntarFallo(sb, inboxId, v.que === "fallo" ? v.http : null, v.que === "fallo" ? v.cuerpo : null) };
      return await aFactura(sb, carpetaId, inboxId, v.sesion);
    },
    apuntar: async (carpetaId, x) => {
      await rpc("_conta_drive_apuntar", {
        p_carpeta: carpetaId,
        p: { drive_id: x.driveId, md5: x.md5, nombre: x.nombre, ruta: x.ruta, creado: x.creado, inbox_id: x.inboxId, estado: x.estado, texto: x.texto },
      });
    },
    repartos: (carpetaId) => repartosDe(sb, carpetaId),
    abrir: abrirPdf,
    preguntar: (c, x) => preguntarReparto(sb, c.accountId, x),
    guardarReparto: (carpetaId, f, paginas, x, uso) => guardarReparto(sb, carpetaId, { driveId: f.id, md5: f.md5, nombre: f.nombre, ruta: f.ruta, creado: f.creado }, paginas, x, uso),
    activarReparto: async (id, sha) => ({ hechas: [], ...await rpc<{ estado: "varias" | "a_mano" | "leyendo"; texto: string; hechas?: number[] }>("_conta_drive_reparto_activar", { p_id: id, p_sha256: sha }) }),
    ...(marca ? { renombrar: (id: string, nombre: string) => renombrar(fetch, marca, id, nombre) } : {}),
    marcas: (id: string, presentes: ReadonlySet<string>) => marcasContables(sb, id, presentes, repasada),
    ahora: () => Date.now(),
  };
}

/** PAP1 · Drive, el almacén y la base de ./papel.ts. */
function puertoPapel(sb: Sb, acceso: string): PuertoPapel {
  const leido = new Map<Uint8Array, PDFDocument>();
  return {
    factura: async (id) => {
      const { data, error } = await sb.from("supplier_invoice").select("id, account_id, company_id, raw_document_url").eq("id", id).maybeSingle();
      if (error) throw new Error(`la factura: ${error.message}`);
      if (!data) return null;
      const { data: c, error: e } = await sb.from("conta_drive_carpeta").select("folder_id").eq("company_id", data.company_id).eq("account_id", data.account_id).order("automatica").limit(1);
      if (e) throw new Error(`la carpeta: ${e.message}`);
      return { id: data.id, accountId: data.account_id, folderId: c?.[0]?.folder_id ?? null, documento: data.raw_document_url };
    },
    listar: (id) => listarCarpeta(fetch, acceso, id),
    bajar: (id) => bajarDeDrive(fetch, acceso, id),
    recortar: async (pdf, paginas) => {
      if (!leido.has(pdf)) leido.set(pdf, await PDFDocument.load(pdf));
      const de = leido.get(pdf)!;
      if (paginas.some((n) => n > de.getPageCount())) return null;
      const a = await PDFDocument.create();
      for (const h of await a.copyPages(de, paginas.map((n) => n - 1))) a.addPage(h);
      return await a.save();
    },
    subir: async (ruta, bytes) => {
      const { error } = await sb.storage.from(BUCKET).upload(ruta, bytes, { contentType: "application/pdf", upsert: true });
      if (error) throw new Error(`No se ha podido guardar el fichero: ${error.message}`);
    },
    poner: async (f, ruta, fichero, paginas) => {
      const { data, error } = await sb.from("supplier_invoice").update({ raw_document_url: ruta, updated_at: new Date().toISOString() })
        .eq("id", f.id).is("raw_document_url", null).select("company_id");
      if (error) throw new Error(`poner el documento: ${error.message}`);
      if (!data?.length) return false;
      const { error: e } = await sb.from("document_activity").insert({
        account_id: f.accountId, company_id: data[0].company_id, supplier_invoice_id: f.id, actor: "folvy", action: "recibida",
        text: `Su documento sale de «${fichero}», de la carpeta de Drive (página ${paginas.join(", ")}).`, detail: { fichero, paginas },
      });
      if (e) console.error(`conta-drive-gastos · apuntar el papel: ${e.message}`);
      return true;
    },
  };
}

type FilaCarpeta = { id: string; account_id: string; folder_id: string; desde: string; automatica: boolean; /** DSP1 · Cuelga de una carpeta compartida con el lector: se lee con él. */ madre_compartida?: string | null };

/** El permiso de Drive de cada despacho, una vez por llamada. */
function permisos(sb: Sb) {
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

/** DRV3 · ¿Se puede leer más en las carpetas encontradas de ese despacho? Se vuelve a mirar después de cada carpeta en la que se ha mandado algo. */
function freno(sb: Sb) {
  const ya = new Map<string, boolean>();
  return {
    puede: async (cuenta: string) => {
      if (!ya.has(cuenta)) {
        const { data, error } = await sb.rpc("_conta_drive_gasto", { p_account: cuenta });
        if (error) console.error(`conta-drive-gastos · mirar el gasto: ${error.code}`);
        ya.set(cuenta, !error && (data as { frenado?: boolean } | null)?.frenado === false);
      }
      return ya.get(cuenta)!;
    },
    olvidar: (cuenta: string) => { ya.delete(cuenta); },
  };
}

/** MIG1 · La carpeta de cada empresa que entra desde ERP10. Una que falla no para a las demás: se vuelve a buscar en la vuelta siguiente. */
async function buscarCarpetas(sb: Sb, permiso: (cuenta: string) => Promise<string>, hastaMs: number): Promise<Record<string, number>> {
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

/** DRV2 · El rastreo pedido, si hay alguno. null: no había. */
async function hacerRastreo(sb: Sb, permiso: (cuenta: string) => Promise<string>, empezo: number): Promise<Record<string, unknown> | null> {
  const { data: t, error } = await sb.rpc("_conta_drive_rastreo_tomar");
  if (error) { console.error(`conta-drive-gastos · tomar el rastreo: ${error.code}`); return null; }
  if (!t) return null;
  const x = t as { id: string; account_id: string; madre: string; desde: string; clientes: SinCarpeta[]; ocupadas: string[] };
  const acabar = async (resumen: unknown, candidatas: unknown, fallo: string | null) => {
    const { error: e } = await sb.rpc("_conta_drive_rastreo_acabar", { p_id: x.id, p_resumen: resumen, p_candidatas: candidatas, p_fallo: fallo });
    if (e) throw new Error(`guardar el rastreo: ${e.message}`);
  };
  try {
    const token = await permiso(x.account_id);
    const carpetas = await todasLasCarpetas(fetch, token, Date.now, empezo + 70_000);
    const ficheros = await ficherosDesde(fetch, token, x.desde, Date.now, empezo + TOPE_MS);
    const candidatas = rastrear({ carpetas: carpetas.filas, ficheros, madre: x.madre, ocupadas: new Set(x.ocupadas), clientes: x.clientes });
    const resumen = {
      carpetas: carpetas.filas.length, carpetas_completas: carpetas.completa, ficheros: ficheros.filas.length, ficheros_completos: ficheros.completa,
      sueltas_en_clientes: carpetas.filas.filter((c) => c.padre === x.madre).length, unidades: new Set(carpetas.filas.map((c) => c.unidad).filter(Boolean)).size,
      clientes: x.clientes.length, con_candidata: new Set(candidatas.map((c) => c.company_id)).size, desde: x.desde,
      sin_cliente: sinCliente({ carpetas: carpetas.filas, ficheros, madre: x.madre, conocidas: new Set([...x.ocupadas, ...candidatas.map((c) => c.folder_id)]), clientes: x.clientes }), ms: Date.now() - empezo,
    };
    await acabar(resumen, candidatas, null);
    return resumen;
  } catch (e) {
    const fallo = (e as Error).message;
    console.error(`conta-drive-gastos · rastreo · ${fallo}`);
    await acabar(null, null, fallo).catch(() => { /* se intenta otra vez dentro de diez minutos */ });
    return { fallo };
  }
}

/**
 * REC4 · La búsqueda de todas las carpetas de los clientes activos, si hay una pedida. Solo lee Drive. Una vuelta busca; las siguientes miran por dentro las halladas.
 * null: no había. Si falla, no se lleva por delante la lectura de facturas: la vuelta sigue.
 */
async function hacerMirada(sb: Sb, permiso: (cuenta: string) => Promise<string>, empezo: number): Promise<Record<string, unknown> | null> {
  const { data: t, error } = await sb.rpc("_conta_drive_mirada_tomar");
  if (error) { console.error(`conta-drive-gastos · tomar la mirada: ${error.code}`); return null; }
  if (!t) return null;
  const x = t as { account_id: string; paso: "buscar" | "mirar"; madre: string; clientes: SinCarpeta[]; puestas: { party_id: string; folder_id: string }[]; ocupadas: string[]; filas: PorMirar[] };
  try {
    const token = await permiso(x.account_id);
    if (x.paso === "mirar") {
      const vistas = await mirarTodas(fetch, token, x.filas, Date.now, empezo + 80_000);
      const { data: quedan, error: e } = await sb.rpc("_conta_drive_mirada_vistas", { p_cuenta: x.account_id, p_filas: vistas });
      if (e) throw new Error(`guardar lo visto: ${e.message}`);
      return { vistas: vistas.length, quedan };
    }
    const carpetas = await todasLasCarpetas(fetch, token, Date.now, empezo + 85_000);
    const filas = hallar({ carpetas: carpetas.filas, madre: x.madre, clientes: x.clientes, puestas: x.puestas, ocupadas: x.ocupadas });
    const resumen = { carpetas: carpetas.filas.length, completa: carpetas.completa, clientes: x.clientes.length, ms: Date.now() - empezo };
    const { error: e } = await sb.rpc("_conta_drive_mirada_buscada", { p_cuenta: x.account_id, p_resumen: resumen, p_filas: filas });
    if (e) throw new Error(`guardar las carpetas: ${e.message}`);
    return { ...resumen, halladas: filas.length };
  } catch (e) {
    const fallo = (e as Error).message;
    console.error(`conta-drive-gastos · mirada · ${fallo}`);
    await sb.rpc("_conta_drive_mirada_buscada", { p_cuenta: x.account_id, p_resumen: null, p_filas: null, p_fallo: fallo });
    return null;
  }
}

/** REC5 · Las carpetas que los clientes comparten con el despacho, si hay una búsqueda pedida. Solo lee Drive, igual que la mirada. null: no había, o ha fallado. */
async function hacerCompartidas(sb: Sb, permiso: (cuenta: string) => Promise<string>, empezo: number): Promise<Record<string, unknown> | null> {
  const { data: t, error } = await sb.rpc("_conta_drive_compartidas_tomar");
  if (error) { console.error(`conta-drive-gastos · tomar las compartidas: ${error.code}`); return null; }
  if (!t) return null;
  const x = t as { account_id: string; paso: "buscar" | "mirar"; filas: PorMirar[] };
  try {
    const token = await permiso(x.account_id);
    if (x.paso === "mirar") {
      const vistas = await mirarTodas(fetch, token, x.filas, Date.now, empezo + 80_000);
      const { data: quedan, error: e } = await sb.rpc("_conta_drive_compartidas_vistas", { p_cuenta: x.account_id, p_filas: vistas });
      if (e) throw new Error(`guardar lo visto: ${e.message}`);
      return { vistas: vistas.length, quedan };
    }
    const carpetas = await todasLasCarpetas(fetch, token, Date.now, empezo + 85_000);
    const { data: halladas, error: e } = await sb.rpc("_conta_drive_compartidas_guardar", { p_cuenta: x.account_id, p_completa: carpetas.completa, p_filas: compartidas(carpetas.filas) });
    if (e) throw new Error(`guardar las carpetas: ${e.message}`);
    return { carpetas: carpetas.filas.length, halladas };
  } catch (e) {
    const fallo = (e as Error).message;
    console.error(`conta-drive-gastos · compartidas · ${fallo}`);
    await sb.rpc("_conta_drive_compartidas_fallo", { p_cuenta: x.account_id, p_fallo: fallo });
    return null;
  }
}

async function pasar(sb: Sb, c: FilaCarpeta, por: "reloj" | "persona", hastaMs: number, permiso: (cuenta: string) => Promise<string>) {
  const pasada = (await sb.rpc("_conta_drive_tomar", { p_carpeta: c.id, p_por: por })).data as string | null;
  if (!pasada) return { carpeta: c.id, ok: true, texto: "Ya se está pasando esta carpeta: espera un momento." };
  try {
    const conLector = !c.automatica || !!c.madre_compartida;
    if (conLector && !CLAVE) throw new FalloDrive("sin_clave", SIN_CLAVE);
    const acceso = !conLector ? await permiso(c.account_id) : await accesoDrive(fetch, CLAVE!);
    const carpeta: Carpeta = { id: c.id, accountId: c.account_id, folderId: c.folder_id, desde: c.desde, ...(c.automatica ? { saltar: porQueNoSeLee } : {}) };
    const porLotes = POR_LOTES && c.automatica && por === "reloj"; // quien pulsa «pasar ahora» está esperando
    const marca = c.madre_compartida ? null : await permisoParaMarcar(c.automatica, acceso, () => permiso(c.account_id), () => esDelDespacho(fetch, acceso, c.folder_id));
    const r = await pasarCarpeta(carpeta, puerto(sb, acceso, marca, !c.automatica, porLotes), { limite: porLotes ? TOPE_FICHEROS_LOTE : c.automatica ? TOPE_FICHEROS_AUTOMATICA : TOPE_FICHEROS, hastaMs });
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
    const rastreo = await hacerRastreo(srv, permiso, empezo);
    if (rastreo) return json({ ok: true, rastreo });
    const mirada = await hacerMirada(srv, permiso, empezo);
    if (mirada) return json({ ok: true, mirada });
    const comp = await hacerCompartidas(srv, permiso, empezo);
    if (comp) return json({ ok: true, compartidas: comp });
    // LOT1 · Primero, lo mandado en vueltas anteriores. Si falla, la pasada sigue.
    let recogidas = null;
    try { recogidas = await recogerPendientes(puertoLotes(srv), { limite: 200, aLaVez: 5, hastaMs: empezo + RECOGER_HASTA_MS }); } catch (e) {
      console.error(`conta-drive-gastos · recoger los lotes · ${(e as Error).message}`);
    }
    const { data, error } = await srv.from("conta_drive_carpeta").select("id, account_id, folder_id, desde, automatica, madre_compartida").eq("activa", true)
      .or(`automatica.eq.false,ultima_pasada_at.is.null,ultima_pasada_at.lt.${new Date(empezo - DESCANSO_AUTOMATICA_MS).toISOString()}`)
      .order("automatica", { ascending: true }).order("ultima_pasada_at", { ascending: true, nullsFirst: true });
    if (error) return json({ ok: false, texto: error.message }, 500);
    const hechas = [];
    const gasto = freno(srv);
    let frenadas = 0;
    const pasarlas = async (cuales: FilaCarpeta[]) => {
      for (const c of cuales) {
        if (Date.now() - empezo > TOPE_MS - 15_000) break;
        if (c.automatica && !await gasto.puede(c.account_id)) { frenadas++; continue; }
        const h = await pasar(srv, c, "reloj", empezo + TOPE_MS, permiso);
        if (c.automatica && "resumen" in h && h.resumen?.nuevos) gasto.olvidar(c.account_id);
        hechas.push(h);
      }
    };
    const filas = (data ?? []) as FilaCarpeta[];
    await pasarlas(filas.filter((c) => !c.automatica));
    const buscadas = Date.now() - empezo < RECOGER_HASTA_MS + BUSCAR_HASTA_MS / 2 ? await buscarCarpetas(srv, permiso, Math.max(Date.now() + 15_000, empezo + BUSCAR_HASTA_MS)) : {};
    if (Object.keys(buscadas).length) console.log(`conta-drive-gastos · carpetas de cliente: ${JSON.stringify(buscadas)}`);
    await pasarlas(filas.filter((c) => c.automatica));
    const { data: avisos, error: eAviso } = await srv.rpc("_conta_drive_avisar");
    if (eAviso) console.error(`conta-drive-gastos · avisar: ${eAviso.code}`);
    return json({ ok: true, carpetas: hechas.length, hechas, buscadas, recogidas, frenadas, avisos });
  }

  // VAR1 · Solo el servidor: mirar los PDF ya leídos, por si traen más facturas. No crea ninguna: guarda lo que trae cada uno, para decidir después.
  if (body.accion === "mirar_leidos") {
    if (!CRON || req.headers.get("x-cron-secret") !== CRON) return json({ ok: false, texto: "No." }, 401);
    try { return json({ ok: true, ...await mirarLeidos(srv, 40, empezo + TOPE_MS - 25_000) }); } catch (e) { return json({ ok: false, texto: (e as Error).message }, 500); }
  }

  // PAP1 · Solo el servidor: el papel de facturas que ya están.
  if (body.accion === "papel") {
    if (!CRON || req.headers.get("x-cron-secret") !== CRON) return json({ ok: false, texto: "No." }, 401);
    const piezas = piezasDe(body.piezas);
    if (!piezas) return json({ ok: false, texto: "Lo pedido no está bien escrito: no se ha hecho nada." }, 400);
    try {
      if (!body.permiso_de && !CLAVE) throw new FalloDrive("sin_clave", SIN_CLAVE);
      const acceso = typeof body.permiso_de === "string" ? await permisos(srv)(body.permiso_de) : await accesoDrive(fetch, CLAVE!);
      const hechas = await ponerPapeles(piezas, puertoPapel(srv, acceso));
      return json({ ok: hechas.every((h) => h.ok), puestos: hechas.filter((h) => h.ok).length, hechas });
    } catch (e) {
      return json({ ok: false, texto: (e as Error).message });
    }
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

  // DSP1 · Qué subcarpeta es de cada empresa del despacho que aún no tiene la suya. No guarda nada. Sin enlace, la carpeta de la última vez.
  if (body.accion === "mirar_despacho") {
    const cuenta = typeof body.cuenta === "string" ? body.cuenta : "";
    const { data: puede } = await usr.rpc("current_user_is_admin_or_manager_of", { p_account_id: cuenta });
    if (puede !== true) return json({ ok: false, texto: "Solo un administrador o un encargado de la cuenta." }, 403);
    if (!CLAVE) return json({ ok: false, texto: SIN_CLAVE });
    const [{ data: empresas, error: e1 }, { data: puestas, error: e2 }] = await Promise.all([
      srv.from("company").select("id, legal_name, trade_name, tax_id").eq("account_id", cuenta).eq("is_active", true).order("legal_name").limit(1000),
      srv.from("conta_drive_carpeta").select("company_id, folder_id, madre_compartida, creada_at").eq("account_id", cuenta).order("creada_at", { ascending: false }).limit(1000),
    ]);
    if (e1 || e2) return json({ ok: false, texto: "No se han podido leer las empresas. Vuelve a intentarlo." }, 500);
    const ya = (puestas ?? []) as { company_id: string; folder_id: string; madre_compartida: string | null }[];
    const enlace = typeof body.enlace === "string" ? body.enlace.trim() : "";
    const madre = enlace ? carpetaDelEnlace(enlace) : ya.find((k) => k.madre_compartida)?.madre_compartida ?? null;
    if (!madre) return json({ ok: false, texto: "Eso no es el enlace de una carpeta de Drive. Cópialo de la barra del navegador, con la carpeta abierta." });
    try {
      const acceso = await accesoDrive(fetch, CLAVE);
      const nombre = await nombreDeCarpeta(fetch, acceso, madre);
      const hijas = await subcarpetas(fetch, acceso, madre);
      const todas = ((empresas ?? []) as { id: string; legal_name: string; trade_name: string | null; tax_id: string | null }[]).map((c) => ({ id: c.id, nombre: c.legal_name || c.trade_name || "", nif: c.tax_id }));
      const conCarpeta = new Set(ya.map((k) => k.company_id));
      return json({ ok: true, madre, nombre, subcarpetas: hijas.length, ya: todas.filter((c) => conCarpeta.has(c.id)).length,
        empresas: repartirCarpetas(cuenta, madre, hijas, todas.filter((c) => !conCarpeta.has(c.id)), new Set(ya.map((k) => k.folder_id)), todas.map((c) => c.nombre)) });
    } catch (e) {
      const m = (e as Error).message;
      return json({ ok: false, texto: e instanceof FalloDrive && e.tipo !== "otro" ? `${m} El correo del lector es ${CLAVE.correo}.` : `No se ha podido mirar la carpeta: ${m}` });
    }
  }

  if (body.accion === "pasar") {
    const carpeta = typeof body.carpeta === "string" ? body.carpeta : "";
    const { data: puede } = await usr.rpc("conta_drive_puede_pasar", { p_carpeta: carpeta });
    if (puede !== true) return json({ ok: false, texto: "Solo un administrador o un encargado de la cuenta." }, 403);
    const { data: c } = await srv.from("conta_drive_carpeta").select("id, account_id, folder_id, desde, activa, automatica, madre_compartida").eq("id", carpeta).single();
    if (!c?.activa) return json({ ok: false, texto: "La carpeta está apagada: enciéndela para que se lea." });
    if (c.automatica && !await freno(srv).puede(c.account_id)) return json({ ok: false, texto: "La lectura de Drive ha llegado a su tope de gasto de este mes. No se pierde nada: se leerá después." });
    return json(await pasar(srv, c as FilaCarpeta, "persona", empezo + TOPE_MS, permisos(srv)));
  }

  return json({ ok: false, texto: "No sé qué hacer con esto." }, 400);
});
