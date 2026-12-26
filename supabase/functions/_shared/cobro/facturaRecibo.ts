// supabase/functions/_shared/cobro/facturaRecibo.ts
//
// G05 · Tarea 4 · LA FACTURA DE UN RECIBO, REMATADA EN EL SERVIDOR (Julio, nº 38
// y nº 40). Cuando el seguimiento del cobro (conta_cobro_seguir) emite la
// factura de un recibo cobrado, nadie la tiene abierta: aquí, justo después,
//   1. su PDF con el modelo «Sumied» (el mismo que la ficha: facturaSumiedDatos),
//      subido al almacén y guardado con conta_venta_pdf_guardar, que lo deja
//      ADJUNTO a la factura y a su asiento (journal_entry_document, el sistema
//      de documentos de siempre: se abre desde la factura, el asiento y el
//      libro diario);
//   2. y la factura, ya cobrada, se manda sola al cliente UNA vez
//      (_shared/facturaVentaEnviar.ts): en una cuenta de demostración, siempre y
//      solo al buzón de pruebas, sin pasar por el freno de los correos (nº 53);
//      en una de verdad, con el freno cerrado no sale y su historial lo dice.
// Lo llaman conta-gocardless-leer y conta-cobro («seguir») después de seguir el
// cobro. Cada factura, aparte: si una falla, las demás siguen y el fallo queda
// en el resultado. Con la clave de servicio, solo la empresa que se le pasa.

/** El cliente de Supabase con la clave de servicio (el de esm.sh o el de npm: aquí da igual cuál). */
// deno-lint-ignore no-explicit-any
type SupabaseClient = any;
import { facturaSumiedPdf } from "../facturaSumiedPdf.ts";
import { facturaQboPdf } from "../facturaQboPdf.ts";
import { emisorQbo } from "../factura/emisorQbo.ts";
import { logoLigero } from "../factura/logoLigero.ts";
import { datosQboDeRecibo } from "./qboDeRecibo.ts";
import { idsDeLinea, montarDatosSumied } from "./facturaSumiedDatos.ts";
import { enviarFacturaVenta, type EntornoCorreo } from "../facturaVentaEnviar.ts";
import { cuentaPuedeSalir } from "../puerta.ts";
import { FALLO_PASAJERO } from "../facturaQboEnviar.ts";

type Fila = Record<string, unknown>;
const BUCKET = "conta-documentos";
const s = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const n = (v: unknown) => Number(v ?? 0);
/**
 * Cuántas facturas se rematan como mucho en UNA llamada: hacer su PDF y mandarla gasta procesador, y una función tiene 2 segundos (las
 * mismas tres que conta-factura-pdf-falta). No es un tope por noche: las que quedan salen seguidas, en la llamada siguiente
 * (pasadaFacturas.ts).
 */
export const TOPE_POR_PASADA = 3;
/** Fallos pasajeros seguidos, de facturas distintas, con los que se da por hecho que ahora no sale ninguna. */
export const PASAJEROS_SEGUIDOS = 3;
/** De cuántas en cuántas se preguntan las facturas por su id (van en la dirección de la petición, que tiene un largo máximo). */
const TROZO = 100;

export interface Herramientas {
  // deno-lint-ignore no-explicit-any
  jsPDF: new (o: { unit: "mm"; format: "a4"; orientation: "portrait" }) => any;
  /** La matriz del QR de una URL de Verifactu. */
  qr: (url: string) => boolean[][];
  correo: EntornoCorreo;
  /**
   * C5 · La factura de una NOTA DE CARGO (recibo con número NC-…) sale por el camino de «Enviar las facturas» (el Gmail de la
   * empresa, su firma, el registro del envío), no por el de arriba. `conectado`: si el envío automático de la empresa está conectado
   * (Ajustes › Ejercicio; nace desconectado y solo lo mueve el administrador de Sumied). `enviar`: manda una factura y dice cómo ha ido.
   */
  notas?: { conectado: (empresa: string) => Promise<boolean>; enviar: (factura: string) => Promise<ResultadoEnvio> };
}
export interface ResultadoEnvio {
  enviado: boolean; texto: string;
  /** Lo que falla es de la empresa (apagado, sin Gmail, límite, Google no contesta): ahora no saldría ninguna. */
  parar?: boolean;
  /** Se arregla solo: se deja para la lectura siguiente y se sigue con las demás; a la tercera seguida, se para. */
  pasajero?: boolean;
  /** Otra pasada la está enviando o ya la ha enviado. */
  yaEsta?: boolean;
}
export interface Opciones {
  /** Cuántas como mucho en esta llamada. */
  tope?: number;
  /** Las que ya han fallado o no han salido en esta misma tanda: no se vuelven a intentar hasta la próxima lectura. */
  saltar?: ReadonlySet<string>;
  /** Hora (ms) a la que se deja de empezar otra. */
  hasta?: number;
  /** En esta tanda ya se ha visto que ahora no sale ninguna (y por qué): solo se hacen los PDF que falten. */
  corte?: string | null;
}
export interface Rematadas {
  pdfs: number; enviadas: number; sinEnviar: string[]; fallos: string[];
  /** Hechas y sin mandar porque el envío automático de la empresa está desconectado. */
  desconectado: number;
  /** Las que quedan para la llamada siguiente. */
  quedan: number;
  /** Las que ha hecho o intentado esta llamada. */
  hechas: number;
  /** Las que en esta llamada han fallado o no han salido (para `saltar`). */
  apartadas: string[];
  /** Por qué ahora no sale ninguna (límite de Gmail, permiso retirado, envío apagado, Google no contesta), o null. */
  corte: string | null;
  /** Las que se quedan sin mandar por ese corte: salen en la lectura siguiente. */
  esperan: number;
}
export const sinRematar = (): Rematadas => ({ pdfs: 0, enviadas: 0, sinEnviar: [], fallos: [], desconectado: 0, quedan: 0, hechas: 0, apartadas: [], corte: null, esperan: 0 });

async function leer(q: PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<Fila[]> {
  const { data, error } = await q;
  if (error) throw new Error(`No se ha podido leer ${que}: ${error.message}`);
  return (data ?? []) as Fila[];
}

async function sha256(b: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", b as BufferSource);
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function base64(bytes: Uint8Array): string {
  let r = "";
  for (let i = 0; i < bytes.length; i += 0x8000) r += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(r);
}

/** El logo de Ajustes para el PDF: PNG o JPEG tal cual. Otro formato (WebP) o un fallo: sin logo (salen las iniciales). */
async function logoDe(db: SupabaseClient, ruta: string | null) {
  if (!ruta) return null;
  const { data, error } = await db.storage.from("company-logos").download(ruta);
  if (error || !data) return null;
  const formato = data.type === "image/png" ? "PNG" as const : data.type === "image/jpeg" ? "JPEG" as const : null;
  return formato ? await logoLigero({ base64: base64(new Uint8Array(await data.arrayBuffer())), formato }, ruta) : null;
}

/** El PDF «Sumied» de una factura de un recibo, subido y guardado (adjunto a la factura y a su asiento). */
export async function pdfDeFacturaDeRecibo(db: SupabaseClient, h: Herramientas, f: Fila, r: Fila): Promise<string> {
  const cuenta = String(f.account_id), empresa = String(f.company_id), id = String(f.id);
  const lineasRecibo = Array.isArray((r.factura as Fila | null)?.lineas) ? ((r.factura as Fila).lineas as Fila[]) : [];
  const asignaciones = lineasRecibo.map((l) => s(l.asignacionId)).filter((x): x is string => !!x);
  const [lineas, [emp], [cc], asig, [vf]] = await Promise.all([
    leer(db.from("customer_invoice_line").select("tax_pct, amount, tax_amount").eq("invoice_id", id).order("position"), "sus líneas"),
    leer(db.from("company").select("legal_name, trade_name, tax_id, fiscal_street_type, fiscal_street, fiscal_number, fiscal_extra, fiscal_postal_code, fiscal_city, fiscal_province, email, phone, logo_path").eq("id", empresa), "la empresa"),
    leer(db.from("conta_cobro_cliente").select("codigo_cliente").eq("company_id", empresa).eq("party_id", String(r.party_id)), "el código del cliente"),
    asignaciones.length ? leer(db.from("conta_consulta_asignacion").select("id, servicio_id, nivel_id, paquete_id").eq("cuenta_id", cuenta).in("id", asignaciones), "las asignaciones") : Promise.resolve([] as Fila[]),
    leer(db.from("verifactu_factura_estado").select("url_qr, entorno").eq("invoice_id", id), "su estado con Hacienda"),
  ]);
  if (!emp) throw new Error("no se ha podido leer la empresa");
  const ids = (k: string) => asig.map((a) => s(a[k])).filter((x): x is string => !!x);
  const mandato = s(r.mandato_gc_id);
  const [niveles, paquetes, servicios, cuentaMandato, logo, sale] = await Promise.all([
    ids("nivel_id").length ? leer(db.from("conta_servicio_nivel").select("id, incluye").eq("account_id", cuenta).in("id", ids("nivel_id")), "los niveles") : Promise.resolve([] as Fila[]),
    ids("paquete_id").length ? leer(db.from("conta_paquete").select("id, descripcion").eq("account_id", cuenta).in("id", ids("paquete_id")), "los paquetes") : Promise.resolve([] as Fila[]),
    ids("servicio_id").length ? leer(db.from("conta_servicio").select("id, clave, incluye").eq("account_id", cuenta).in("id", ids("servicio_id")), "los servicios") : Promise.resolve([] as Fila[]),
    mandato ? leer(db.from("conta_gc_mandato").select("cuenta_final, cuenta_pais").eq("company_id", empresa).eq("gc_id", mandato), "la cuenta del mandato") : Promise.resolve([] as Fila[]),
    logoDe(db, s(emp.logo_path)),
    cuentaPuedeSalir(db, cuenta),
  ]);
  const cli = (f.customer ?? {}) as Fila;
  const url = s(vf?.url_qr);
  const ids_linea = idsDeLinea([...lineasRecibo, ...((Array.isArray(r.lineas) ? r.lineas : []) as Fila[])]);
  const sueltos = ids_linea.length ? (await leer(db.from("conta_linea").select("id").eq("company_id", empresa).eq("tipo", "suelto").in("id", ids_linea), "los cargos sueltos")).map((x) => String(x.id)) : [];
  const datos = montarDatosSumied({
    sueltos,
    factura: { numero: s(f.number_text), fecha: String(f.issue_date), base: n(f.base), iva: n(f.tax), retencion: n(f.withholding_amount), total: n(f.total),
      cliente: { nombre: s(cli.nombre), nif: s(cli.nif), calle: s(cli.calle), cp: s(cli.cp), ciudad: s(cli.ciudad), provincia: s(cli.provincia) },
      lineas: lineas.map((l) => ({ tipo: n(l.tax_pct), importe: n(l.amount), cuota: l.tax_amount == null ? null : n(l.tax_amount) })) },
    recibo: { mes: String(r.mes), factura: (r.factura as Fila | null) ?? null, confirmado_el: s(r.confirmado_el), numero: s(r.numero), periodo: s(r.periodo), formaPago: s(r.formaPago), cargo_el: s(r.cargo_el), lineas: r.lineas },
    empresa: emp, codigoCliente: cc?.codigo_cliente == null ? null : n(cc.codigo_cliente),
    asignaciones: asig, niveles, servicios, paquetes,
    cuenta: cuentaMandato[0] ? { pais: s(cuentaMandato[0].cuenta_pais), final: s(cuentaMandato[0].cuenta_final) } : null,
    logo, demo: !sale, verifactu: url ? { modulos: h.qr(url), prueba: vf?.entorno === "pruebas" } : null,
  });
  // FQM2 · Una empresa que factura su mes con «Facturar el mes» (alguna emitida de verdad en conta_factura_sumied_emitida): TODAS sus
  // facturas con ese modelo, también las de un recibo. Como el cliente (ventasService.pdfDeLaFactura). Las demás, el modelo «Sumied».
  const usaQbo = (await leer(db.from("conta_factura_sumied_emitida").select("invoice_id").eq("account_id", cuenta).eq("company_id", empresa).eq("prueba", false).limit(1), "el modelo de factura de la empresa")).length > 0;
  const pdf = usaQbo ? facturaQboPdf(h.jsPDF, datosQboDeRecibo(datos, emisorQbo(emp, logo), String(r.mes))) : facturaSumiedPdf(h.jsPDF, datos);
  const sha = await sha256(pdf);
  const ruta = `${cuenta}/ventas/${id}/${sha.slice(0, 16)}.pdf`;
  const sub = await db.storage.from(BUCKET).upload(ruta, new Blob([pdf as BlobPart], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
  if (sub.error && !/exists|duplicate/i.test(sub.error.message)) throw new Error(`no se ha podido subir su PDF (${sub.error.message})`);
  const { data: g, error } = await db.rpc("conta_venta_pdf_guardar", { p_id: id, p_ruta: ruta, p_sha256: sha, p_bytes: pdf.length });
  if (error && /ya tiene su PDF/.test(error.message)) {
    // Otra pasada lo ha guardado mientras se hacía este: vale el suyo.
    const [ya] = await leer(db.from("customer_invoice").select("pdf_path").eq("id", id), "su PDF");
    if (ya?.pdf_path) return String(ya.pdf_path);
  }
  if (error) throw new Error(`no se ha podido guardar su PDF (${error.message})`);
  return String((g as Fila | null)?.ruta ?? ruta);
}

/** El correo al que va la factura: el de la factura, el de su cliente en ella o el que tiene GoCardless de ese cliente. */
async function correoDelCliente(db: SupabaseClient, f: Fila): Promise<string | null> {
  const valido = (x: unknown) => (typeof x === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.trim()) ? x.trim() : null);
  const propio = valido(f.email_to) ?? valido((f.customer as Fila | null)?.correo);
  if (propio || !f.party_id) return propio;
  const [gc] = await leer(db.from("conta_gc_cliente").select("correo").eq("company_id", String(f.company_id)).eq("party_id", String(f.party_id)).not("correo", "is", null).limit(1), "el correo del cliente en GoCardless");
  return valido(gc?.correo);
}

/** Todas las filas de una consulta, de quinientas en quinientas (`pagina` la da entera, con su orden, para poder cortarla). */
export async function leerTodas(pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, que: string): Promise<Fila[]> {
  const filas: Fila[] = [];
  for (;;) {
    const x = await leer(pagina(filas.length, filas.length + 499), que);
    filas.push(...x);
    if (x.length < 500) return filas;
  }
}

/** Las facturas de esos ids a las que aún les falta el PDF o el envío, en el mismo orden, de cien en cien. */
export async function leerFacturas(db: SupabaseClient, ids: string[]): Promise<Fila[]> {
  const filas: Fila[] = [];
  for (let i = 0; i < ids.length; i += TROZO) {
    filas.push(...await leer(db.from("customer_invoice").select("id, account_id, company_id, party_id, status, doc_type, number_text, issue_date, due_date, base, tax, withholding_amount, total, customer, email_to, pdf_path, sent_at")
      .in("id", ids.slice(i, i + TROZO)).or("sent_at.is.null,pdf_path.is.null"), "sus facturas"));
  }
  const por = new Map(filas.map((f) => [String(f.id), f]));
  return ids.map((id) => por.get(id)).filter((f): f is Fila => !!f);
}

/** Las que ya se intentó mandar. Lo que solo fue un límite de Gmail o un permiso por renovar no cuenta: se vuelve a intentar. */
async function yaIntentadas(db: SupabaseClient, ids: string[]): Promise<Set<string>> {
  const r = new Set<string>();
  for (let i = 0; i < ids.length; i += TROZO) {
    for (const e of await leer(db.from("customer_invoice_event").select("invoice_id, kind, text").in("invoice_id", ids.slice(i, i + TROZO)).in("kind", ["enviada", "correo_no"]), "sus envíos")) {
      if (e.kind === "enviada" || !FALLO_PASAJERO.test(String(e.text ?? ""))) r.add(String(e.invoice_id));
    }
  }
  return r;
}

/** Una factura por rematar: lo que pinta su PDF y, si es de una nota, cómo se llama («nota NC-…»). */
export interface PorRematar { factura: Fila; recibo: Fila; nota: string | null }

/**
 * El PDF y el envío de cada una, sin pasar del tope ni de la hora. Idempotente: lo hecho no se rehace (el PDF ya guardado, o un envío ya
 * apuntado en su historial). La factura de una nota de cargo, en una cuenta de verdad, solo sale con el envío automático conectado; si no,
 * se queda hecha, sin mandar y sin apuntar nada: sale cuando se conecte, o a mano.
 */
export async function rematarLista(db: SupabaseClient, empresa: string, h: Herramientas, lista: PorRematar[], o: Opciones = {}): Promise<Rematadas> {
  const out = sinRematar();
  const emitidas = lista.filter((x) => x.factura.status === "emitida");
  const intentadas = await yaIntentadas(db, emitidas.filter((x) => !x.factura.sent_at).map((x) => String(x.factura.id)));
  const porMandar = (x: PorRematar) => !x.factura.sent_at && !intentadas.has(String(x.factura.id));
  let abierto = true;
  const deNota = emitidas.filter((x) => x.nota && porMandar(x));
  if (deNota.length && await cuentaPuedeSalir(db, String(deNota[0].factura.account_id))) {
    try { abierto = h.notas ? await h.notas.conectado(empresa) : false; } catch (e) {
      // Si no se puede saber, no sale nada, y se dice.
      abierto = false;
      out.fallos.push(`No se ha podido leer si el envío automático está conectado, así que no ha salido ninguna: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  out.corte = o.corte ?? null;
  const enviadas = new Set<string>(), apartada = (x: PorRematar) => !!o.saltar?.has(String(x.factura.id)) || out.apartadas.includes(String(x.factura.id));
  const sale = (x: PorRematar) => porMandar(x) && !enviadas.has(String(x.factura.id)) && (!x.nota || (abierto && !out.corte));
  const falta = (x: PorRematar) => !apartada(x) && (!x.factura.pdf_path || sale(x));
  out.desconectado = abierto ? 0 : deNota.length;
  const tope = o.tope ?? TOPE_POR_PASADA;
  let seguidos = 0;
  for (const x of emitidas) {
    if (!falta(x)) continue;
    if (out.hechas >= tope || (o.hasta !== undefined && out.hechas > 0 && Date.now() >= o.hasta)) break;
    out.hechas++;
    const { factura: f, recibo: r, nota } = x;
    const id = String(f.id);
    try {
      if (!f.pdf_path) {
        f.pdf_path = await pdfDeFacturaDeRecibo(db, h, f, r);
        out.pdfs++;
      }
      if (!sale(x)) continue;
      if (nota) {
        // C5 · Por el camino de siempre: la base dice si sale (envío automático, interruptor, Gmail, correo).
        const e: ResultadoEnvio = h.notas ? await h.notas.enviar(id) : { enviado: false, texto: `La ${f.number_text} (${nota}) no se ha mandado: falta el envío de las facturas de las notas.` };
        if (e.enviado) { out.enviadas++; enviadas.add(id); seguidos = 0; continue; }
        // No es cosa de esta factura: ninguna saldría ahora. Se dice una vez y se siguen haciendo los PDF.
        if (e.parar) { out.corte = e.texto; continue; }
        out.apartadas.push(id);
        seguidos = e.pasajero ? seguidos + 1 : 0;
        if (seguidos === PASAJEROS_SEGUIDOS) out.corte = e.texto;
        // Lo que contesta la base no siempre dice de qué factura es. Si otra pasada la está mandando o ya la ha mandado, no hay nada que decir.
        if (!e.yaEsta) out.sinEnviar.push(e.texto.includes(String(f.number_text)) ? e.texto : `La ${f.number_text} (${nota}): ${e.texto}`);
        continue;
      }
      const para = await correoDelCliente(db, f);
      if (!para) {
        const texto = `No se ha mandado la ${f.number_text}: su cliente no tiene correo (ni en la factura ni en GoCardless). Mándala desde su ficha cuando lo tengas.`;
        await db.rpc("conta_venta_enviada", { p_id: f.id, p_para: null, p_texto: texto, p_detalle: { motivo: "sin_correo", solo: true }, p_quien_nombre: "Sumied" });
        out.sinEnviar.push(texto);
        out.apartadas.push(id);
        continue;
      }
      // En la demo, al buzón de pruebas sin pasar por el freno de los correos (nº 53); en las de verdad, con él.
      const e = await enviarFacturaVenta(db, f as never, para, "Sumied", h.correo, { demoSinFreno: true });
      if (e.enviado) { out.enviadas++; enviadas.add(id); } else { out.sinEnviar.push(e.texto); out.apartadas.push(id); }
    } catch (e) {
      out.fallos.push(`${f.number_text}: ${e instanceof Error ? e.message : String(e)}`);
      out.apartadas.push(id);
    }
  }
  out.quedan = emitidas.filter(falta).length;
  if (out.corte && abierto) out.esperan = deNota.filter((x) => !enviadas.has(String(x.factura.id)) && !apartada(x)).length;
  return out;
}

/** Las facturas de los recibos de una empresa que aún no tienen su PDF, o que no se han intentado mandar nunca. */
export async function rematarFacturasDeRecibos(db: SupabaseClient, empresa: string, h: Herramientas, o: Opciones = {}): Promise<Rematadas> {
  const recibos = await leerTodas((desde, hasta) => db.from("conta_recibo").select("id, party_id, mes, factura, confirmado_el, mandato_gc_id, invoice_id, numero, cargo_el, lineas")
    .eq("company_id", empresa).not("invoice_id", "is", null).order("id").range(desde, hasta), "los recibos facturados");
  if (!recibos.length) return sinRematar();
  const por = new Map(recibos.map((r) => [String(r.invoice_id), r]));
  const facturas = await leerFacturas(db, [...por.keys()]);
  return await rematarLista(db, empresa, h, facturas.map((factura) => {
    const recibo = por.get(String(factura.id))!;
    return { factura, recibo, nota: recibo.numero ? `nota ${recibo.numero}` : null };
  }), o);
}
