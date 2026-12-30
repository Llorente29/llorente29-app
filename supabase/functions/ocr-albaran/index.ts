// supabase/functions/ocr-albaran/index.ts
//
// OCR DE ALBARÁN — Edge Function de visión (clon de extract-recipe).
// Recibe una o varias imágenes/PDF de un albarán o factura de proveedor y extrae
// cabecera + líneas + impuestos con Claude Opus visión. NO materializa recepción
// (eso es C2.2.a-2): crea una goods_receipt_ai_session (pending_review) con lo
// leído y una VALIDACIÓN por base imponible (Σlíneas ≈ base). El humano revisa.
//
// Diseñado contra muestra real (Makro multipágina, Coheldi con descuentos,
// Europastry PDF, Nobleza manuscrito, Bidfood con lote/caducidad):
//   · Acepta VARIAS imágenes (multipágina, en cualquier orden).
//   · Captura supplier_code por línea (ancla de casado fuerte para C2.2.b).
//   · Captura precio NETO (tras descuento), lote y caducidad (hueco FEFO).
//   · Detecta manuscrito y baja la confianza.
//   · Valida por BASE IMPONIBLE, no por total con IVA.
//
// Tramo A (07/06) — recepción "0 errores en paso de datos":
//   · Mejora 1: captura CONTACTO del proveedor (teléfono/email/dirección/registro
//     sanitario) para volcar el proveedor completo, no solo nombre+CIF.
//   · Mejora 3: por línea, una PISTA DE FORMATO de compra (format_name + contenido
//     pack_size/pack_unit) leída del texto. La IA NO convierte a base (no conoce
//     la unidad base del artículo, que puede no existir aún): solo propone lo que
//     ve. El front, cuando ya sabe el artículo y su unidad base, calcula el
//     qty_in_base y el humano confirma (anti-invención: si no cuadra, needs_review).
//
// Compras (10/10) — el NIF del DESTINATARIO (bill_to_tax_id), campo nuevo. Los
// demás campos no cambian. Sirve para decidir con seguridad si un papel va a
// nombre de la empresa, del proveedor que liquida o de otro (goods_receipt_path).
// El NIF del EMISOR (supplier_tax_id) nunca se aplica solo a la ficha: se ofrece.
//
// MEDIR (10/10): con { account_id, medir_sesiones: [ids] } no guarda nada.
// Relee los ficheros de esas sesiones DOS VECES en la misma llamada, con el
// prompt de antes y con el de ahora, y devuelve campo a campo qué cambia. La
// misma vara a los dos lados (regla 31): mismo modelo, mismo día, mismas fotos.
// Lo lanza el workflow «Medir el NIF del destinatario (ocr-albaran)».
//
// D01 (13/10) · MODO FACTURA: con { modo: 'factura' } el prompt de siempre
// lleva al final PROMPT_FACTURA y la respuesta, la lectura comprobada
// («factura»: proveedor, número y su clave, bases y cuotas por tipo, recargo,
// retención, vencimiento, rectificativa; con su confianza y su porqué). Lo
// puro está en _shared/ocrAlbaranNucleo.ts (sacado tal cual) y
// _shared/lecturaFactura.ts. Sin modo, lo que devuelve a Cocina no cambia.
//
// E10 (23/11) · LA FACTURA LARGA SE LEE ENTERA. En modo factura, si la respuesta llega
// CORTADA (stop_reason max_tokens: la factura trae más líneas de las que caben), se lee en
// dos pasos (_shared/lecturaPorPartes.ts): primero la cabecera, siempre corta, y se guarda
// la sesión como siempre (la factura entra con sus bases); después, sin esperar, las líneas
// página a página, que se guardan en la misma sesión y en la factura
// (conta_lectura_lineas_guardar). Con { releer_lineas: sesión } se leen las páginas que
// faltan («Leer las que faltan»). Lo que hoy no llega cortado no cambia en nada.
// E10b (23/11) · Las líneas son de Folvy, no de Sumied: el paso 2 solo se hace si la empresa recibe la
// mercancía con Folvy (company_purchase_setting.receives_goods). Si no, la factura entra con la cabecera
// y sus líneas quedan sin leer («Leer las que faltan», en Folvy, si un día empieza a usarlo).
//
// H55 (09/12) · COMPARAR MODELOS. Con { account_id, comparar: { sesiones, modelo, repaso? } } (solo
// llamada interna, no guarda nada) relee esas sesiones con `modelo` igual que la lectura de verdad (modo
// factura si tienen factura; la larga, por partes) y, si falla una comprobación (lecturaEscalado.ts),
// con `repaso`. Compara con lo que validó la persona (o, si no, con lo guardado) y devuelve SOLO aciertos
// por campo, tokens, coste y tiempo: nada de lo leído. Lo lanza «H55 · Comparar modelos de lectura».
// Lo que hace hoy la función, sin ese campo, no cambia.
//
// Auth: usuario autenticado (JWT, respeta RLS) o llamada interna (x-internal-key).
// Patrón calcado de extract-recipe. Deploy NORMAL (no es webhook externo).

import { corsHeaders } from '../_shared/cors.ts';
import { createClient } from '@supabase/supabase-js';
import { MODELO_FACTURA, MODELO_FACTURA_REPASO, MODELO_VISION, buildPrompt, extractJson, validate, type ParsedDoc } from '../_shared/ocrAlbaranNucleo.ts';
import { PROMPT_CUADRO, comprobarCuadro } from '../_shared/lecturaCuadro.ts';
import { leerFactura, PROMPT_FACTURA, type LecturaModelo } from '../_shared/lecturaFactura.ts';
import { falloDeContenido, falloDeExcepcion, falloDeRespuesta, paraGuardar, type FalloLectura } from '../_shared/lecturaFallo.ts';
import { baseDeLaCabecera, esCortada, estadoVisto, leerCabecera, leerLasLineas, lineasSinLeer, seLeenLasLineas, type EstadoLineas, type Fichero, type LineaLeida } from '../_shared/lecturaPorPartes.ts';
import { revisarClave } from '../conta-bitrix-leer/clave.ts';
import { costeDe, modelosDeLectura, motivosDeRepaso, PRECIOS, type Uso } from '../_shared/lecturaEscalado.ts';
import { conLoNoConfirmado, leerConRepaso, type Leida, type Que, type Resultado } from '../_shared/lecturaConRepaso.ts';
import { borrarLotes, EsperaLote, estadoValido, mandarLote, preguntas, recogerLote, type CuerpoIa, type EstadoLote } from '../_shared/lecturaLote.ts';
import { comparar, referenciaDeFactura, referenciaDeLectura, type Aciertos, type Referencia } from '../_shared/lecturaComparar.ts';
import { enBase64, ficheroReal } from '../_shared/ficheroReal.ts';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { entenderPartes, PROMPT_PARTIR } from '../_shared/variasFacturas.ts';

const ANTHROPIC_ENDPOINT = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
// D01 R2: el modelo vive en el núcleo, para que la prueba de lectura use el mismo.
const DEFAULT_VISION_MODEL = MODELO_VISION;
const BUCKET = 'receipt-uploads';

interface OcrRequest {
  account_id: string;
  file_paths?: string[];       // rutas dentro de receipt-uploads/{account_id}/...
  medir_sesiones?: string[];   // MEDIR: ids de goods_receipt_ai_session a releer (máx. MEDIR_MAX)
  // D01 (13/10): «factura» añade al prompt de siempre la clave «factura»
  // (vencimiento, cuadro de impuestos, recargo, retención, rectificativa, IBAN)
  // y devuelve la lectura comprobada (_shared/lecturaFactura.ts). Sin modo,
  // todo es exactamente como antes.
  // S01d (30/10): «cuadro» lee un cuadro de amortización o la resolución de
  // un aplazamiento y devuelve sus filas comprobadas (_shared/lecturaCuadro.ts),
  // sin guardar sesión: lo guarda Bancos cuando la persona confirma.
  // VAR1 (30/12): «partir» dice cuántas facturas trae un PDF y en qué páginas («paginas»: las que tiene).
  modo?: 'factura' | 'cuadro' | 'partir';
  paginas?: number;
  // E10: «Leer las que faltan» de una factura larga: la sesión cuyas líneas faltan.
  releer_lineas?: string;
  // LOT1: leer por lotes, a mitad de precio (solo llamada interna y modo factura). El estado de la vuelta anterior; contesta 202
  // con el siguiente mientras falte algo, y lo de siempre cuando la factura está leída.
  lote?: EstadoLote;
  // H55 (09/12): COMPARAR modelos sobre lecturas ya guardadas (solo llamada interna). No guarda nada.
  comparar?: { sesiones: string[]; modelo: string; repaso?: string | null };
}

const MEDIR_MAX = 40;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// deno-lint-ignore no-explicit-any
type Sb = any;

async function bloquesDe(sb: Sb, paths: string[]): Promise<{ blocks: unknown[]; files: { path: string; bucket: string }[]; ficheros: Fichero[] } | { error: string }> {
  const blocks: unknown[] = [];
  const files: { path: string; bucket: string }[] = [];
  const ficheros: Fichero[] = []; // E10: los bytes, para partir una factura larga en páginas
  for (const path of paths) {
    const { data: file, error: dlErr } = await sb.storage.from(BUCKET).download(path);
    if (dlErr || !file) return { error: `No se pudo leer ${path}: ${dlErr?.message ?? 'desconocido'}` };
    const buf = new Uint8Array(await file.arrayBuffer());
    // DRV4 · Lo que es por dentro manda sobre lo que dice ser; si no se reconoce, como antes.
    const real = ficheroReal(buf);
    const mime = real?.tipo ?? (file.type || 'image/jpeg');
    const bytes = real?.bytes ?? buf;
    const b64 = enBase64(bytes);
    ficheros.push({ bytes, mime });
    // PDF como document, imagen como image (la API de visión acepta ambos).
    if (mime === 'application/pdf') {
      blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } });
    } else {
      blocks.push({ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } });
    }
    files.push({ path, bucket: BUCKET });
  }
  return { blocks, files, ficheros };
}

// E02 · Una lectura que falla también deja su sesión (status 'failed'): con qué falló, en
// validation.fallo (clase, causa, código, stop_reason, uso y el principio y el final de lo
// que contestó; sin cabeceras, sin claves y sin el documento). Nadie la enlaza: no sale en
// ninguna lista. Si no se puede guardar, la respuesta es la misma (se dice en el registro).
async function guardarFallo(sb: Sb, x: { account_id: string; files: { path: string; bucket: string }[]; model: string; latencyMs: number | null; fallo: FalloLectura }): Promise<string | null> {
  const kind = x.files.some(f => f.path.toLowerCase().endsWith('.pdf')) ? 'pdf' : 'photo';
  const { data, error } = await sb.from('goods_receipt_ai_session').insert({
    account_id: x.account_id, kind, input_files: x.files as unknown, raw_response: null, parsed_result: null,
    validation: { fallo: paraGuardar(x.fallo) } as unknown, ai_model: x.model, ai_latency_ms: x.latencyMs, status: 'failed',
  }).select('id').single();
  if (error) { console.error('[ocr-albaran] no se ha guardado el fallo:', error.message); return null; }
  return data.id as string;
}

async function leerConIa(anthropicKey: string, model: string, blocks: unknown[], prompt: string):
  Promise<{ parsed: ParsedDoc | null; raw: unknown } | { error: string; status: number }> {
  const r = await preguntarIa(anthropicKey, cuerpoIa(model, blocks, prompt));
  return 'error' in r ? r : { parsed: leidoDe(r.raw), raw: r.raw };
}

const cuerpoIa = (model: string, blocks: unknown[], prompt: string): CuerpoIa => ({
  model, max_tokens: 8192, messages: [{ role: 'user', content: [...blocks, { type: 'text', text: prompt }] }],
});
const pedirIa = (anthropicKey: string) => (url: string, init: { method: string; body?: string }) =>
  fetch(url, { ...init, headers: { 'x-api-key': anthropicKey, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json' } });

async function preguntarIa(anthropicKey: string, cuerpo: CuerpoIa): Promise<{ raw: unknown } | { error: string; status: number }> {
  const aiResp = await pedirIa(anthropicKey)(ANTHROPIC_ENDPOINT, { method: 'POST', body: JSON.stringify(cuerpo) });
  if (!aiResp.ok) {
    const errTxt = await aiResp.text();
    console.error('[ocr-albaran] IA HTTP', aiResp.status, errTxt);
    return { error: errTxt.slice(0, 500), status: aiResp.status };
  }
  return { raw: await aiResp.json() };
}

function leidoDe(raw: unknown): ParsedDoc | null {
  // deno-lint-ignore no-explicit-any
  const textOut = ((raw as any).content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
  return extractJson(textOut);
}

// ── E10 · La factura larga, en dos pasos ────────────────────────────────────

const aB64 = enBase64;

/** Cada página de un PDF, como un PDF de una página. */
async function partirPdf(bytes: Uint8Array): Promise<Uint8Array[]> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out: Uint8Array[] = [];
  for (let i = 0; i < doc.getPageCount(); i++) {
    const una = await PDFDocument.create();
    const [pagina] = await una.copyPages(doc, [i]);
    una.addPage(pagina);
    out.push(await una.save());
  }
  return out;
}

/** Lo que sigue después de contestar (EdgeRuntime.waitUntil). Fuera de Supabase, se espera. */
function enSegundoPlano(p: Promise<unknown>): Promise<unknown> | null {
  const seguro = p.catch((e) => console.error('[ocr-albaran] líneas en segundo plano:', String(e)));
  const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (rt?.waitUntil) { rt.waitUntil(seguro); return null; }
  return seguro;
}

/**
 * Guarda las líneas en la sesión y en su factura (conta_lectura_lineas_guardar). Al leerla
 * por primera vez, la factura se crea justo después de contestar: si aún no está, se espera
 * y se vuelve a guardar (la base las pone de la sesión si la crea después).
 */
async function guardarLineas(sb: Sb, sesion: string, lineas: LineaLeida[], validacion: unknown, esperarFactura: boolean): Promise<{ facturas: number; lineas: number } | null> {
  const veces = esperarFactura ? 4 : 1;
  for (let i = 0; i < veces; i++) {
    const { data, error } = await sb.rpc('conta_lectura_lineas_guardar', { p_session: sesion, p_lineas: lineas, p_validacion: validacion });
    if (error) { console.error('[ocr-albaran] guardar las líneas:', error.message); return null; }
    const r = data as { facturas: number; lineas: number };
    if (r.facturas > 0 || i === veces - 1) return r;
    await new Promise((ok) => setTimeout(ok, 15_000));
  }
  return null;
}

/**
 * E10b · ¿Recibe la mercancía con Folvy la empresa de esta factura? Su empresa, por su llegada
 * (document_inbox con ese fichero: «Subir factura» y el correo la registran antes de leerla), y su
 * ajuste de compras (company_purchase_setting.receives_goods: lo mismo que dice conta_recibe_mercancia,
 * que solo puede llamar una sesión). Sin llegada, sin empresa o sin ajuste: null (no se leen).
 */
async function recibeMercancia(sb: Sb, accountId: string, rutas: string[]): Promise<boolean | null> {
  const { data: l, error } = await sb.from('document_inbox').select('company_id').eq('account_id', accountId).in('file_path', rutas).not('company_id', 'is', null).limit(1);
  const empresa = !error ? (l as { company_id: string }[] | null)?.[0]?.company_id : null;
  if (!empresa) return null;
  const { data: a, error: e2 } = await sb.from('company_purchase_setting').select('receives_goods').eq('account_id', accountId).eq('company_id', empresa).limit(1);
  if (e2) { console.error('[ocr-albaran] el ajuste de compras:', e2.message); return null; }
  return (a as { receives_goods: boolean }[] | null)?.[0]?.receives_goods ?? null;
}

type Base = { sb: Sb; anthropicKey: string; model: string; accountId: string };
const llamarCon = (x: Base) => (bloques: unknown[], prompt: string) => leerConIa(x.anthropicKey, x.model, bloques, prompt);

/** Paso 2: las líneas por páginas, juntas, a la sesión y a su factura. Devuelve su estado. */
async function completarLineas(x: Base & {
  sesion: string; ficheros: Fichero[]; parsed: ParsedDoc; factura: unknown; esperadas: number | null; paginas: number | null
  faltan?: { paginas: number[]; lineas: LineaLeida[]; porPagina: { pagina: number; lineas: number }[] } | null; esperarFactura: boolean
}): Promise<EstadoLineas> {
  const desde = new Date().toISOString();
  const base = baseDeLaCabecera(x.parsed as unknown as Parameters<typeof baseDeLaCabecera>[0]);
  let r: { lineas: LineaLeida[]; estado: EstadoLineas };
  try {
    r = await leerLasLineas({ llamar: llamarCon(x), ficheros: x.ficheros, partirPdf, aB64, esperadas: x.esperadas, base, desde, faltan: x.faltan });
  } catch (e) {
    // No se ha podido partir: no se ha leído ninguna página nueva.
    console.error('[ocr-albaran] partir en páginas:', String(e));
    const previas = x.faltan?.lineas ?? [];
    const sinLeer = x.faltan?.paginas ?? Array.from({ length: x.paginas ?? 1 }, (_, i) => i + 1);
    r = { lineas: previas, estado: { estado: 'faltan', leidas: previas.length, esperadas: x.esperadas, paginas: x.paginas, sin_leer: sinLeer, por_pagina: x.faltan?.porPagina ?? [], cuadre: null, desde } };
  }
  const conLineas = { ...x.parsed, lines: r.lineas } as ParsedDoc;
  await guardarLineas(x.sb, x.sesion, r.lineas, { ...validate(conLineas), factura: x.factura, lineas: r.estado }, x.esperarFactura);
  return r.estado;
}

/** MIG1d · Una lectura de una factura: entera, o solo su cabecera. */
type Preguntar = (que: Que, cuerpo: CuerpoIa) => Promise<{ raw: unknown } | { error: string; status: number }>;
const leerUna = (preguntar: Preguntar, bloques: unknown[], esFactura: boolean) => (modelo: string, que: Que): Promise<Leida> => {
  const llamar = async (b: unknown[], p: string) => {
    const r = await preguntar(que, cuerpoIa(modelo, b, p));
    return 'error' in r ? r : { parsed: leidoDe(r.raw), raw: r.raw };
  };
  return que === 'cabecera' ? leerCabecera(llamar, bloques) : llamar(bloques, esFactura ? buildPrompt() + PROMPT_FACTURA : buildPrompt());
};
const enElActo = (anthropicKey: string): Preguntar => (_que, cuerpo) => preguntarIa(anthropicKey, cuerpo);
const cabeceraDe = (d: Resultado): Awaited<ReturnType<typeof leerCabecera>> => ('error' in d.r ? d.r : { parsed: d.r.parsed, raw: d.r.raw, esperadas: d.r.esperadas ?? null, paginas: d.r.paginas ?? null });
/** Lo que se guarda en la sesión de las lecturas hechas: qué modelos, cuánto gastaron y por qué subió al repaso. */
const apunteDe = (d: Resultado) => ({ llamadas: d.llamadas, motivos: d.motivos, distintos: d.distintos, sin_confirmar: d.sinConfirmar });

/**
 * Llegó cortada: la cabecera (siempre corta) y la sesión como siempre, para que la factura
 * entre ya con sus bases; las líneas, después de contestar.
 */
async function facturaLarga(x: Base & { esFactura: boolean; inputFiles: { path: string; bucket: string }[]; contentBlocks: unknown[]; ficheros: Fichero[]; t0: number; primera: unknown; doble: Resultado | null; lote: EstadoLote | null }): Promise<Response> {
  let cab: Awaited<ReturnType<typeof leerCabecera>>;
  try {
    // MIG1d · Con doble lectura, la cabecera ya viene leída y confirmada.
    cab = x.doble ? cabeceraDe(x.doble) : await leerCabecera(llamarCon(x), x.contentBlocks);
  } catch (e) {
    const fallo = falloDeExcepcion(e);
    const sesion_fallo = await guardarFallo(x.sb, { account_id: x.accountId, files: x.inputFiles, model: x.model, latencyMs: Date.now() - x.t0, fallo });
    return jsonResponse(502, { error: 'Fallo llamando a la IA', clase: fallo.clase, causa: fallo.causa, sesion_fallo });
  }
  if ('error' in cab) {
    const fallo = falloDeRespuesta(cab.status, cab.error);
    const sesion_fallo = await guardarFallo(x.sb, { account_id: x.accountId, files: x.inputFiles, model: x.model, latencyMs: Date.now() - x.t0, fallo });
    return jsonResponse(502, { error: 'Error del servicio de IA', detail: cab.error, clase: fallo.clase, causa: fallo.causa, sesion_fallo });
  }
  const latencyMs = Date.now() - x.t0;
  if (!cab.parsed || !cab.parsed.document || esCortada(cab.raw)) {
    const fallo = falloDeContenido(cab.raw, esCortada(cab.raw) ? null : cab.parsed) ?? falloDeContenido(x.primera, null)!;
    const sesion_fallo = await guardarFallo(x.sb, { account_id: x.accountId, files: x.inputFiles, model: x.model, latencyMs, fallo });
    return jsonResponse(422, { error: 'La IA no devolvió un albarán legible', raw: cab.raw, clase: fallo.clase, causa: fallo.causa, sesion_fallo });
  }
  const parsed = cab.parsed;
  const validation = validate(parsed);
  // Solo en modo factura (la guarda del E2b: Cocina, sin modo, nunca pasa por la lectura de facturas).
  const leida = x.esFactura ? leerFactura(parsed as unknown as LecturaModelo, { hoy: new Date().toISOString().slice(0, 10) }) : null;
  const factura = leida && x.doble ? conLoNoConfirmado(leida, x.doble) : leida;
  // E10b · Las líneas solo se leen si la empresa recibe la mercancía con Folvy: son de Folvy, no de Sumied.
  const conFolvy = seLeenLasLineas(await recibeMercancia(x.sb, x.accountId, x.inputFiles.map((f) => f.path)));
  const desde = new Date().toISOString();
  const lineas: EstadoLineas = conFolvy
    ? { estado: 'leyendo', leidas: 0, esperadas: cab.esperadas, paginas: cab.paginas, sin_leer: [], por_pagina: [], cuadre: null, desde }
    : lineasSinLeer({ esperadas: cab.esperadas, paginas: cab.paginas, desde });
  const p1 = x.primera as { stop_reason?: unknown; usage?: unknown } | null;
  const kind = x.inputFiles.some(f => f.path.toLowerCase().endsWith('.pdf')) ? 'pdf' : 'photo';
  const { data: session, error: sessErr } = await x.sb.from('goods_receipt_ai_session').insert({
    account_id: x.accountId,
    kind,
    input_files: x.inputFiles as unknown,
    // La cabecera, y de la primera (la cortada) solo por qué paró y lo que gastó.
    raw_response: { ...(cab.raw as Record<string, unknown>), e10_primera: { stop_reason: p1?.stop_reason ?? null, usage: p1?.usage ?? null }, ...(x.doble ? { lecturas: apunteDe(x.doble) } : {}) } as unknown,
    parsed_result: parsed as unknown,
    validation: { ...validation, factura, lineas } as unknown,
    ai_model: x.model,
    ai_latency_ms: latencyMs,
    status: 'pending_review',
  }).select('id').single();
  if (sessErr) {
    console.error('[ocr-albaran] insert sesión:', sessErr.message);
    return jsonResponse(500, { error: 'No se pudo guardar la sesión', detail: sessErr.message });
  }
  if (x.lote) await enSegundoPlano(borrarLotes(pedirIa(x.anthropicKey), x.lote));
  if (conFolvy) {
    const espera = enSegundoPlano(completarLineas({ ...x, sesion: session.id, parsed, factura, esperadas: cab.esperadas, paginas: cab.paginas, esperarFactura: true }));
    if (espera) await espera;
  }
  return jsonResponse(200, {
    session_id: session.id, status: 'pending_review', parsed, validation, lines_extracted: 0, ai_model: x.model, ai_latency_ms: latencyMs, factura, lineas,
  });
}

/** «Leer las que faltan»: las páginas que no se leyeron (o todas, si la lectura se paró). */
async function releerLineas(x: Base & { sesion: string }): Promise<Response> {
  const { data: s, error } = await x.sb.from('goods_receipt_ai_session').select('id, input_files, parsed_result, validation')
    .eq('account_id', x.accountId).eq('id', x.sesion).maybeSingle();
  if (error) return jsonResponse(500, { error: error.message });
  if (!s) return jsonResponse(404, { error: 'Esa lectura no está.' });
  const v = (s.validation ?? {}) as { lineas?: EstadoLineas; factura?: unknown };
  const e = estadoVisto(v.lineas as EstadoLineas | undefined);
  if (!e) return jsonResponse(200, { lineas: null, texto: 'Esta factura se leyó entera de una vez: no le falta ninguna línea.' });
  if (e.estado === 'completas') return jsonResponse(200, { lineas: e });
  if (e.estado === 'leyendo') return jsonResponse(409, { error: 'Aún se están leyendo sus líneas: en un momento aparecen.' });
  const paths = ((s.input_files ?? []) as { path: string }[]).map((f) => f.path);
  const b = await bloquesDe(x.sb, paths);
  if ('error' in b) return jsonResponse(400, { error: b.error });
  const previas = ((s.parsed_result?.lines ?? []) as LineaLeida[]);
  const faltan = e.sin_leer.length > 0 ? { paginas: e.sin_leer, lineas: previas, porPagina: e.por_pagina } : null;
  const estado = await completarLineas({ ...x, ficheros: b.ficheros, parsed: s.parsed_result as ParsedDoc, factura: v.factura ?? null, esperadas: e.esperadas, paginas: e.paginas, faltan, esperarFactura: false });
  return jsonResponse(200, { lineas: estado });
}

// MEDIR: lo que se compara entre el prompt de antes y el de ahora. Ni nombres
// ni NIF salen de aquí: solo si coinciden (el informe va a un repositorio
// público). Del NIF del destinatario se dice si se leyó y a quién corresponde.
function huella(p: ParsedDoc | null) {
  const d = p?.document;
  const lineas = p?.lines ?? [];
  const suma = lineas.reduce((a, l) => a + (typeof l.line_amount === 'number' ? l.line_amount : 0), 0);
  return {
    doc_type: d?.doc_type ?? null,
    doc_number: d?.doc_number ?? null,
    doc_date: d?.doc_date ?? null,
    supplier_tax_id: (d?.supplier_tax_id ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '') || null,
    bill_to_name: (d?.bill_to_name ?? '').trim().toUpperCase() || null,
    tax_base_total: d?.tax_base_total ?? null,
    tax_total: d?.tax_total ?? null,
    grand_total: d?.grand_total ?? null,
    lineas: lineas.length,
    suma_lineas: Number(suma.toFixed(2)),
    tipos_iva: [...new Set(lineas.map(l => l.vat_pct).filter(v => v != null))].sort().join(','),
  };
}

async function medir(sb: Sb, anthropicKey: string, model: string, accountId: string, ids: string[]): Promise<Response> {
  if (ids.length > MEDIR_MAX) return jsonResponse(400, { error: `Como mucho ${MEDIR_MAX} sesiones por llamada` });
  const { data: sesiones, error } = await sb.from('goods_receipt_ai_session')
    .select('id, input_files').eq('account_id', accountId).in('id', ids);
  if (error) return jsonResponse(500, { error: error.message });
  const { data: empresas } = await sb.from('company').select('tax_id').eq('account_id', accountId);
  const { data: proveedores } = await sb.from('supplier').select('tax_id, invoicing_mode').eq('account_id', accountId).is('archived_at', null);
  const norm = (x: string | null | undefined) => (x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^ES(?=[A-Z0-9]{9}$)/, '');
  const nifEmpresas = new Set(((empresas ?? []) as { tax_id: string | null }[]).map(e => norm(e.tax_id)).filter(Boolean));
  const nifProveedores = new Map(((proveedores ?? []) as { tax_id: string | null; invoicing_mode: string | null }[])
    .filter(p => p.tax_id).map(p => [norm(p.tax_id), p.invoicing_mode]));

  const resultados = [];
  for (const s of (sesiones ?? []) as { id: string; input_files: { path: string }[] | null }[]) {
    const paths = (s.input_files ?? []).map(f => f.path);
    if (paths.length === 0) { resultados.push({ sesion: s.id, error: 'sin ficheros' }); continue; }
    const b = await bloquesDe(sb, paths);
    if ('error' in b) { resultados.push({ sesion: s.id, error: b.error }); continue; }
    const antes = await leerConIa(anthropicKey, model, b.blocks, buildPrompt(false));
    const ahora = await leerConIa(anthropicKey, model, b.blocks, buildPrompt(true));
    if ('error' in antes || 'error' in ahora) { resultados.push({ sesion: s.id, error: 'la IA no contestó' }); continue; }
    const ha = huella(antes.parsed);
    const hn = huella(ahora.parsed);
    const distintos = (Object.keys(ha) as (keyof typeof ha)[]).filter(k => JSON.stringify(ha[k]) !== JSON.stringify(hn[k]));
    const nif = norm(ahora.parsed?.document?.bill_to_tax_id ?? null);
    resultados.push({
      sesion: s.id,
      campos_distintos: distintos,
      nif_destinatario: !nif ? 'no leído'
        : nifEmpresas.has(nif) ? 'es el de una empresa de la cuenta'
        : nifProveedores.has(nif) ? `es el de un proveedor (${nifProveedores.get(nif) ?? 'sin forma'})`
        : nif === hn.supplier_tax_id ? 'es el del emisor (mal leído)'
        : 'no es de nadie conocido',
    });
  }
  return jsonResponse(200, { model, medidas: resultados });
}

// ── H55 · Comparar modelos de lectura ────────────────────────────────────────

const COMPARAR_MAX = 40;
type Intento = { modelo: string; tokens_entrada: number; tokens_salida: number; coste_usd: number | null; ms: number; llamadas: number; cortada: boolean; motivos: string[]; aciertos: Aciertos | null };

/** Una lectura como la de verdad (cortada → cabecera + líneas por partes), con su uso sumado. */
async function leerComoDeVerdad(anthropicKey: string, model: string, b: { blocks: unknown[]; ficheros: Fichero[] }, esFactura: boolean):
  Promise<{ parsed: ParsedDoc | null; uso: { input_tokens: number; output_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number }; llamadas: number; cortada: boolean; ms: number }> {
  const t0 = Date.now();
  const uso = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  let llamadas = 0;
  const llamar = async (bloques: unknown[], prompt: string) => {
    const r = await leerConIa(anthropicKey, model, bloques, prompt);
    llamadas++;
    const u = ('raw' in r ? (r.raw as { usage?: Uso })?.usage : null) ?? {};
    uso.input_tokens += u.input_tokens ?? 0; uso.output_tokens += u.output_tokens ?? 0;
    uso.cache_creation_input_tokens += u.cache_creation_input_tokens ?? 0; uso.cache_read_input_tokens += u.cache_read_input_tokens ?? 0;
    return r;
  };
  const r = await llamar(b.blocks, esFactura ? buildPrompt() + PROMPT_FACTURA : buildPrompt());
  let parsed: ParsedDoc | null = 'error' in r ? null : r.parsed;
  const cortada = !('error' in r) && esCortada(r.raw);
  if (cortada && esFactura) {
    const cab = await leerCabecera(llamar, b.blocks);
    parsed = 'error' in cab ? null : cab.parsed;
    if (parsed && !('error' in cab)) {
      const base = baseDeLaCabecera(parsed as unknown as Parameters<typeof baseDeLaCabecera>[0]);
      try {
        const l = await leerLasLineas({ llamar, ficheros: b.ficheros, partirPdf, aB64, esperadas: cab.esperadas, base, desde: new Date().toISOString() });
        parsed = { ...parsed, lines: l.lineas } as ParsedDoc;
      } catch { /* sin partir: se compara solo la cabecera */ }
    }
  }
  return { parsed, uso, llamadas, cortada, ms: Date.now() - t0 };
}

/** La doble lectura, medida: el coste de cada modelo, los aciertos y si lo que sale se guardaría solo («segura»). */
async function intentoDoble(anthropicKey: string, bloques: unknown[], esFactura: boolean, m: { primero: string; repaso: string }, ref: Referencia, hoy: string) {
  const t0 = Date.now();
  let l: Resultado;
  try { l = await leerConRepaso({ leer: leerUna(enElActo(anthropicKey), bloques, esFactura), ...m, hoy }); } catch { return { error: 'la lectura ha fallado' }; }
  const ms = Date.now() - t0;
  const parsed = 'error' in l.r || !l.r.parsed?.document ? null : l.r.parsed;
  const leida = parsed && esFactura ? leerFactura(parsed as unknown as LecturaModelo, { hoy }) : null;
  const lectura = leida ? conLoNoConfirmado(leida, l) : null;
  const aciertos = parsed ? comparar(referenciaDeLectura(parsed, lectura), ref) : null;
  const de = (modelo: string): Intento | null => {
    const us = l.llamadas.filter((x) => x.modelo === modelo);
    if (!us.length) return null;
    const suma = (k: 'input_tokens' | 'output_tokens') => us.reduce((t, x) => t + (x.usage?.[k] ?? 0), 0);
    return {
      modelo, tokens_entrada: suma('input_tokens'), tokens_salida: suma('output_tokens'), coste_usd: us.reduce((t, x) => t + (costeDe(modelo, x.usage) ?? 0), 0),
      ms: modelo === l.modelo ? ms : 0, llamadas: us.length, cortada: !!l.cortada, motivos: modelo === m.primero ? l.motivos : [], aciertos: modelo === l.modelo ? aciertos : null,
    };
  };
  return { primero: de(m.primero), repaso: de(m.repaso), aciertos, segura: lectura?.confianza === 'seguro', distintos: l.distintos };
}

async function compararModelos(sb: Sb, anthropicKey: string, accountId: string, c: { sesiones: string[]; modelo: string; repaso?: string | null }): Promise<Response> {
  const ids = c.sesiones ?? [];
  if (!ids.length || ids.length > COMPARAR_MAX) return jsonResponse(400, { error: `Entre 1 y ${COMPARAR_MAX} sesiones por llamada` });
  // Solo modelos con precio conocido: que nadie pida por aquí un modelo que no sabemos lo que cuesta.
  for (const m of [c.modelo, c.repaso].filter(Boolean) as string[]) if (!PRECIOS[m]) return jsonResponse(400, { error: `Modelo sin precio conocido: ${m}` });
  const { data: sesiones, error } = await sb.from('goods_receipt_ai_session').select('id, input_files, parsed_result').eq('account_id', accountId).in('id', ids);
  if (error) return jsonResponse(500, { error: error.message });
  const hoy = new Date().toISOString().slice(0, 10);
  const resultados = [];
  for (const s of (sesiones ?? []) as { id: string; input_files: { path: string }[] | null; parsed_result: ParsedDoc | null }[]) {
    const paths = (s.input_files ?? []).map((f) => f.path);
    if (!paths.length) { resultados.push({ sesion: s.id, error: 'sin ficheros' }); continue; }
    const b = await bloquesDe(sb, paths);
    if ('error' in b) { resultados.push({ sesion: s.id, error: 'no se pudo leer el fichero' }); continue; }
    // La referencia: la factura aprobada por la persona; si no, lo guardado.
    const { data: fs } = await sb.from('supplier_invoice')
      .select('id, approved_at, supplier_id, issuer_tax_id, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, surcharge_total')
      .eq('account_id', accountId).eq('ai_session_id', s.id).is('discarded_at', null).limit(1);
    const f = (fs ?? [])[0] as Record<string, unknown> | undefined;
    const esFactura = !!f;
    let referencia = 'guardada';
    let ref = referenciaDeLectura(s.parsed_result, esFactura ? (s.parsed_result?.document ? leerFactura(s.parsed_result as unknown as LecturaModelo, { hoy }) : null) : null);
    if (f?.approved_at) {
      const [{ data: tipos }, { data: lineas }] = await Promise.all([
        sb.from('supplier_invoice_tax').select('vat_pct, base, vat_amount').eq('supplier_invoice_id', f.id),
        sb.from('supplier_invoice_line').select('raw_text, qty, unit_price, line_amount').eq('supplier_invoice_id', f.id).order('position'),
      ]);
      // El NIF de una factura aprobada está en la ficha de su proveedor cuando la factura no lo lleva.
      if (!f.issuer_tax_id && f.supplier_id) {
        const { data: p } = await sb.from('supplier').select('tax_id').eq('account_id', accountId).eq('id', f.supplier_id).limit(1);
        f.issuer_tax_id = (p as { tax_id: string | null }[] | null)?.[0]?.tax_id ?? null;
      }
      const validada = referenciaDeFactura(f as Parameters<typeof referenciaDeFactura>[0], tipos ?? [], lineas ?? []);
      // Si la persona no tocó las líneas (no hay), las de lo guardado.
      ref = { ...validada, lineas: validada.lineas.length ? validada.lineas : ref.lineas };
      referencia = 'validada';
    }
    const intento = async (modelo: string): Promise<Intento> => {
      const r = await leerComoDeVerdad(anthropicKey, modelo, b, esFactura);
      const lectura = esFactura ? (r.parsed?.document ? leerFactura(r.parsed as unknown as LecturaModelo, { hoy }) : null) : null;
      return {
        modelo, tokens_entrada: r.uso.input_tokens, tokens_salida: r.uso.output_tokens, coste_usd: costeDe(modelo, r.uso), ms: r.ms, llamadas: r.llamadas, cortada: r.cortada,
        motivos: motivosDeRepaso(r.parsed?.document ? r.parsed : null, r.parsed?.document ? validate(r.parsed) : null, lectura?.confianza ?? null),
        aciertos: r.parsed?.document ? comparar(referenciaDeLectura(r.parsed, lectura), ref) : null,
      };
    };
    // MIG1d · Una factura con repaso se compara como se lee de verdad: dos lecturas baratas y el repaso si hace falta.
    if (esFactura && c.repaso) { resultados.push({ sesion: s.id, referencia, factura: true, ...await intentoDoble(anthropicKey, b.blocks, esFactura, { primero: c.modelo, repaso: c.repaso }, ref, hoy) }); continue; }
    const primero = await intento(c.modelo);
    const repaso = c.repaso && primero.motivos.length ? await intento(c.repaso) : null;
    // Lo que se guardaría: lo del repaso si leyó algo; si no, lo primero.
    const final = repaso?.aciertos ? repaso.aciertos : primero.aciertos;
    resultados.push({ sesion: s.id, referencia, factura: esFactura, primero, repaso, aciertos: final });
  }
  return jsonResponse(200, { modelo: c.modelo, repaso: c.repaso ?? null, medidas: resultados });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse(405, { error: 'Method not allowed' });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return jsonResponse(401, { error: 'Missing Authorization header' });
  // H55b (09/12): la clave de servicio en cualquiera de sus dos formatos, la antigua (JWT, la de
  // SUPABASE_SERVICE_ROLE_KEY) o la nueva (sb_secret_…, en SUPABASE_SECRET_KEYS), como conta-bitrix-leer
  // desde el 07/11: el workflow «Comparar modelos» la pide a la API de Supabase y le llega la nueva, y
  // con solo la antigua el modo «comparar» contestaba 403. Con la antigua, todo es como antes.
  const internalKey = req.headers.get('x-internal-key') ?? '';
  const clave = revisarClave(internalKey, { antigua: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', nuevas: Deno.env.get('SUPABASE_SECRET_KEYS') ?? '' });
  const isInternalCall = clave.vale;
  // H55c: el cliente, con la clave de servicio de la función (como antes del H55b y como conta-cegid-ver);
  // la que ha llegado, solo si la función no tiene la antigua.
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || internalKey.trim();
  if (!isInternalCall && internalKey) console.error('[ocr-albaran] x-internal-key que no es del proyecto:', 'porque' in clave ? clave.porque : '');

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const sb = isInternalCall
    ? createClient(supabaseUrl, serviceKey)
    : createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
        global: { headers: { Authorization: authHeader } },
      });

  let body: OcrRequest;
  try { body = await req.json(); } catch { return jsonResponse(400, { error: 'Body JSON inválido' }); }

  const { account_id, file_paths, medir_sesiones, modo } = body;
  const esFactura = modo === 'factura';
  if (!account_id) return jsonResponse(400, { error: 'Falta account_id' });

  const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!anthropicKey) return jsonResponse(500, { error: 'Servicio de IA no configurado' });
  const model = Deno.env.get('VISION_MODEL') ?? DEFAULT_VISION_MODEL;

  // H55: comparar modelos, solo llamada interna (cada lectura cuesta y no la pide un usuario).
  if (body.comparar) {
    if (!isInternalCall) return jsonResponse(403, { error: 'Solo llamada interna', porque: 'porque' in clave ? clave.porque : null });
    return await compararModelos(sb, anthropicKey, account_id, body.comparar);
  }
  if (medir_sesiones && medir_sesiones.length > 0) {
    return await medir(sb, anthropicKey, model, account_id, medir_sesiones);
  }
  // E10 · «Leer las que faltan» de una factura larga.
  if (esFactura && body.releer_lineas) {
    return await releerLineas({ sb, anthropicKey, model, accountId: account_id, sesion: body.releer_lineas });
  }
  if (!file_paths || file_paths.length === 0) return jsonResponse(400, { error: 'Faltan file_paths' });

  // LOT1 · Por lotes: si el que se espera no ha acabado, se dice y no se hace nada más.
  let lote: EstadoLote | null = null;
  if (body.lote !== undefined) {
    if (!isInternalCall || !esFactura) return jsonResponse(403, { error: 'Leer por lotes es solo para llamadas internas, en modo factura' });
    const llega = estadoValido(body.lote);
    if (!llega) return jsonResponse(400, { error: 'El estado del lote no vale' });
    try { lote = await recogerLote(pedirIa(anthropicKey), llega); } catch (e) {
      console.error('[ocr-albaran] recoger el lote:', String(e));
      return jsonResponse(503, { error: 'No se ha podido mirar el lote', lote: llega });
    }
    if (!lote) return jsonResponse(202, { lote: llega });
  }

  // ── 1) Leer fichero(s) de Storage como base64 ──
  const b = await bloquesDe(sb, file_paths);
  if ('error' in b) return jsonResponse(400, { error: b.error });
  const contentBlocks = b.blocks;
  const inputFiles = b.files;

  // VAR1 · ¿Cuántas facturas trae este PDF y en qué páginas está cada una? Solo llamada interna, y no guarda nada: contesta una, varias o duda, con lo gastado.
  // Con el modelo de repaso y no con el barato: el que se equivoque aquí pierde facturas sin que nadie lo vea, y es una sola pregunta corta.
  if (modo === 'partir') {
    if (!isInternalCall) return jsonResponse(403, { error: 'Solo llamada interna' });
    const pdf = b.ficheros[0];
    if (b.ficheros.length !== 1 || pdf.mime !== 'application/pdf') return jsonResponse(400, { error: 'Hace falta un PDF, y solo uno' });
    const paginas = Number(body.paginas); // las cuenta quien llama, que es quien lo parte: aquí no se abre otra vez
    if (!Number.isInteger(paginas) || paginas < 2) return jsonResponse(400, { error: 'Faltan sus páginas' });
    let r: Awaited<ReturnType<typeof leerConIa>>;
    try { r = await leerConIa(anthropicKey, MODELO_FACTURA_REPASO, contentBlocks, PROMPT_PARTIR.replace('{N}', String(paginas))); } catch (e) {
      const f = falloDeExcepcion(e);
      return jsonResponse(502, { error: 'Fallo llamando a la IA', clase: f.clase, causa: f.causa });
    }
    if ('error' in r) {
      const f = falloDeRespuesta(r.status, r.error);
      return jsonResponse(502, { error: 'Error del servicio de IA', detail: r.error, clase: f.clase, causa: f.causa });
    }
    const usage = (r.raw as { usage?: unknown } | null)?.usage ?? null;
    return jsonResponse(200, { paginas, ...entenderPartes(r.parsed, paginas), uso: { modelo: MODELO_FACTURA_REPASO, usage } });
  }

  // S01d · Modo cuadro: las filas y si el capital suma lo aplazado; nada se guarda aquí.
  if (modo === 'cuadro') {
    const r = await leerConIa(anthropicKey, model, contentBlocks, PROMPT_CUADRO);
    if ('error' in r) return jsonResponse(502, { error: 'Error del servicio de IA', detail: r.error });
    const cuadro = comprobarCuadro(r.parsed);
    if ('error' in cuadro) return jsonResponse(422, { error: cuadro.error });
    return jsonResponse(200, { cuadro, ai_model: model });
  }

  // ── 2) Leer: una factura, con el modelo barato y su repaso (MIG1d); lo demás, con el de siempre ──
  // Para volver al de antes sin desplegar: LECTURA_FACTURA_MODELO = claude-opus-4-8 (sin LECTURA_FACTURA_REPASO, una sola lectura).
  const elegido = Deno.env.get('LECTURA_FACTURA_MODELO')?.trim();
  const modelos = !esFactura ? { primero: model, repaso: null }
    : modelosDeLectura({ primero: elegido, repaso: Deno.env.get('LECTURA_FACTURA_REPASO') ?? (elegido ? null : MODELO_FACTURA_REPASO) }, MODELO_FACTURA);
  const hoy = new Date().toISOString().slice(0, 10);
  let usado = modelos.repaso ?? modelos.primero;
  let doble: Resultado | null = null;
  const porLote = lote ? preguntas(lote, (c) => preguntarIa(anthropicKey, c)) : null;
  const t0 = Date.now();
  let parsed: ParsedDoc | null = null;
  let rawResponse: unknown = null;
  try {
    // MIG1d · Una factura con modelo de repaso se lee dos veces con el barato; lo demás, una, como siempre.
    if (esFactura && modelos.repaso) {
      doble = await leerConRepaso({ leer: leerUna(porLote ? porLote.preguntar : enElActo(anthropicKey), contentBlocks, esFactura), primero: modelos.primero, repaso: modelos.repaso, hoy });
      usado = doble.modelo;
    }
    const r = doble ? doble.r : await leerConIa(anthropicKey, modelos.primero, contentBlocks, esFactura ? buildPrompt() + PROMPT_FACTURA : buildPrompt());
    if ('error' in r) {
      // E02 · La clase y la causa (caída o este documento), y la sesión con qué falló.
      const fallo = falloDeRespuesta(r.status, r.error);
      const sesion_fallo = await guardarFallo(sb, { account_id, files: inputFiles, model: usado, latencyMs: Date.now() - t0, fallo });
      return jsonResponse(502, { error: 'Error del servicio de IA', detail: r.error, clase: fallo.clase, causa: fallo.causa, sesion_fallo });
    }
    parsed = r.parsed;
    rawResponse = r.raw;
  } catch (e) {
    if (e instanceof EsperaLote && lote && porLote) {
      const m = await mandarLote(pedirIa(anthropicKey), lote, porLote.faltan);
      if ('estado' in m) return jsonResponse(202, { lote: m.estado });
      // No se ha podido mandar: es un fallo como los demás, sin sesión (no se ha leído nada).
      console.error('[ocr-albaran] mandar el lote:', m.status, m.error);
      const f = falloDeRespuesta(m.status, m.error);
      return jsonResponse(502, { error: 'Error del servicio de IA', detail: m.error, clase: f.clase, causa: f.causa });
    }
    console.error('[ocr-albaran] error IA:', String(e));
    const fallo = falloDeExcepcion(e);
    const sesion_fallo = await guardarFallo(sb, { account_id, files: inputFiles, model: usado, latencyMs: Date.now() - t0, fallo });
    return jsonResponse(502, { error: 'Fallo llamando a la IA', clase: fallo.clase, causa: fallo.causa, sesion_fallo });
  }
  const latencyMs = Date.now() - t0;

  // E10 · Cortada en modo factura (trae más líneas de las que caben en una respuesta): la
  // cabecera ahora y las líneas por páginas después. Lo que no llega cortado sigue igual.
  const cortada = doble ? doble.cortada : esCortada(rawResponse) ? rawResponse : null;
  if (esFactura && cortada) {
    return await facturaLarga({ sb, anthropicKey, model: usado, accountId: account_id, esFactura, inputFiles, contentBlocks, ficheros: b.ficheros, t0, primera: cortada, doble, lote });
  }

  if (!parsed || !parsed.document) {
    // E02 · Cortada (max_tokens), rechazada, sin JSON o sin el documento: este documento no se ha podido leer.
    // La condición es la de siempre: una lectura que hoy sale bien sigue saliendo igual.
    const fallo = falloDeContenido(rawResponse, parsed) ?? falloDeContenido(rawResponse, null)!;
    if (lote) await enSegundoPlano(borrarLotes(pedirIa(anthropicKey), lote));
    const sesion_fallo = await guardarFallo(sb, { account_id, files: inputFiles, model: usado, latencyMs, fallo });
    return jsonResponse(422, { error: 'La IA no devolvió un albarán legible', raw: rawResponse, clase: fallo.clase, causa: fallo.causa, sesion_fallo });
  }

  // ── 3) Validación por base imponible ──
  const validation = validate(parsed);
  // D01 · modo factura: la lectura comprobada va dentro de la validación de la sesión.
  const leida = esFactura ? leerFactura(parsed as unknown as LecturaModelo, { hoy }) : null;
  const lecturaFactura = leida && doble ? conLoNoConfirmado(leida, doble) : leida;
  const validacionGuardada = lecturaFactura ? { ...validation, factura: lecturaFactura } : validation;

  // ── 4) Guardar la sesión IA (pending_review) ──
  const kind = inputFiles.some(f => f.path.toLowerCase().endsWith('.pdf')) ? 'pdf' : 'photo';
  const { data: session, error: sessErr } = await sb.from('goods_receipt_ai_session').insert({
    account_id,
    kind,
    input_files: inputFiles as unknown,
    raw_response: (doble ? { ...(rawResponse as Record<string, unknown>), lecturas: apunteDe(doble) } : rawResponse) as unknown,
    parsed_result: parsed as unknown,
    validation: validacionGuardada as unknown,
    ai_model: usado,
    ai_latency_ms: latencyMs,
    status: 'pending_review',
  }).select('id').single();
  if (sessErr) {
    console.error('[ocr-albaran] insert sesión:', sessErr.message);
    return jsonResponse(500, { error: 'No se pudo guardar la sesión', detail: sessErr.message });
  }

  if (lote) await enSegundoPlano(borrarLotes(pedirIa(anthropicKey), lote));

  // ── 5) Devolver lo leído + validación para la pantalla de revisión ──
  return jsonResponse(200, {
    session_id: session.id,
    status: 'pending_review',
    parsed,
    validation,
    lines_extracted: (parsed.lines ?? []).length,
    ai_model: usado,
    ai_latency_ms: latencyMs,
    ...(lecturaFactura ? { factura: lecturaFactura } : {}),
  });
});
