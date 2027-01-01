// supabase/functions/_shared/facturaEnvioPiezas.ts
//
// R23i · Las piezas del envío de UNA factura emitida a su cliente (_shared/facturaQboEnviar.ts · enviarFacturaQbo), con la
// clave de servicio: el registro del resultado, la puerta de las demos, el freno «factura_venta» de CORREO_MARCA_ABIERTOS,
// el PDF guardado, Resend o el Gmail de la empresa (R23s) y su firma con logo (#1206). Antes vivían dentro de
// conta-factura-enviar; C5 (16/12) las comparte con el envío de la factura de una nota de cargo al cobrarse, que sale
// por el MISMO camino. Lo único que cambia es quién empieza el envío (`empezar`): la persona que pulsa (su sesión) o el
// servidor en nombre de quien mandó el cargo (conta_envio_factura_nota_empezar).

import { lineaAparte } from "./cobro/avisoDeCargo.ts";
import type { Herramientas } from "./cobro/facturaRecibo.ts";
import { cuentaPuedeSalir } from "./puerta.ts";
import { contactoPuedeRecibir } from "./noEscribir.ts";
import { MARCAS } from "./marcas.ts";
import { cerrojoMarca } from "../send-email/marca.ts";
import { PLANTILLA_FACTURA_VENTA } from "./facturaVentaCorreo.ts";
import { textoDelCobro } from "./facturaQboCorreo.ts";
import { tratoDe } from "./cobro/periodoServicios.ts";
import { enviarFacturaQbo, porqueDelProveedor, type CorreoAlProveedor, type Piezas } from "./facturaQboEnviar.ts";
import { credencialesGoogle, enviarPorGmail } from "./gmail/gmail.ts";
import { accesoDeLaEmpresa, type Piezas as PiezasGmail } from "./gmail/conexion.ts";

// deno-lint-ignore no-explicit-any
type Servicio = any;
const BUCKET = "conta-documentos";
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function aResend(clave: string, c: CorreoAlProveedor, idempotencia: string): Promise<{ ok: true; id: string } | { ok: false; porque: string }> {
  for (let intento = 0; intento < 2; intento++) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      // La clave de idempotencia es el envío: si la red corta y se repite, Resend no lo manda dos veces.
      headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json", "Idempotency-Key": idempotencia },
      body: JSON.stringify(c),
    });
    const cuerpo = await res.json().catch(() => null) as { id?: string; message?: string } | null;
    if (res.ok && cuerpo?.id) return { ok: true, id: cuerpo.id };
    if (res.status === 429 && intento === 0) { await espera(1200); continue; }
    console.error(`envío de factura · Resend ${res.status}`);
    return { ok: false, porque: porqueDelProveedor(res.status, cuerpo) };
  }
  return { ok: false, porque: "demasiados envíos seguidos; inténtalo en un momento" };
}

/** Las piezas de enviarFacturaQbo con la clave de servicio (`srv`) y quién empieza el envío (`empezar`). */
export function piezasDeEnvio(srv: Servicio, empezar: Piezas["empezar"]): Piezas {
  const clave = Deno.env.get("RESEND_API_KEY");
  // R23s · Lo de Gmail que hace falta para enviar: el permiso de la empresa (Vault) y, si Google lo retira, «volver a conectar».
  const gmail: PiezasGmail = {
    f: fetch, cred: credencialesGoogle(Deno.env.get("GOOGLE_GMAIL_CLIENT_ID"), Deno.env.get("GOOGLE_GMAIL_CLIENT_SECRET")),
    ahora: () => new Date(), aleatorio: () => crypto.randomUUID().replace(/-/g, ""), sha256: async () => "",
    leer: async () => null, porHuella: async () => null, guardar: async () => {}, ponerSecreto: async () => {},
    secreto: async (empresa) => {
      const { data, error } = await srv.rpc("conta_envio_gmail_secreto", { p_company: empresa });
      if (error) throw new Error(`No se ha podido leer el permiso de Google: ${error.message}`);
      return typeof data === "string" && data ? data : null;
    },
    quitar: async (empresa, estado, motivo, q) => {
      const { error } = await srv.rpc("conta_envio_gmail_quitar", { p_company: empresa, p_estado: estado, p_motivo: motivo, p_quien_nombre: q });
      if (error) console.error(`envío de factura · gmail quitar · ${error.message}`);
    },
  };
  return {
    empezar,
    // El proveedor (gmail o resend) ya lo apuntó la base al empezar: aquí solo el resultado.
    apuntar: async (envio, ok, proveedorId, motivo, remitente, asunto) => {
      const { error } = await srv.rpc("conta_envio_factura_resultado", { p_envio: envio, p_ok: ok, p_proveedor_id: proveedorId, p_motivo: motivo, p_remitente: remitente, p_asunto: asunto });
      if (error) console.error(`envío de factura · apuntar ${envio} · ${error.code ?? ""} ${error.message}`);
    },
    esDeVerdad: (accountId) => cuentaPuedeSalir(srv, accountId),
    puedeEscribir: (accountId, para) => contactoPuedeRecibir(srv, accountId, para),
    frenoAbierto: (para) => cerrojoMarca(MARCAS.sumied, PLANTILLA_FACTURA_VENTA, para, Deno.env.get("CORREO_MARCA_ABIERTOS")).abierto,
    bajarPdf: async (ruta) => {
      const { data, error } = await srv.storage.from(BUCKET).download(ruta);
      if (error || !data) return null;
      return new Uint8Array(await data.arrayBuffer());
    },
    mandar: async (c, envio) => clave ? await aResend(clave, c, `r23i-${envio}`) : { ok: false, porque: "el servicio de correo no está configurado", empresa: true },
    gmail: async (empresa, c, envio) => {
      // Si Google no contesta ahora (al dar el permiso, o Gmail con un 503, que no lo ha cogido), se intenta otras dos veces.
      for (let intento = 0; ; intento++) {
        const a = await accesoDeLaEmpresa(gmail, empresa);
        // La clave de idempotencia del envío, en el Message-ID. Un límite no se reintenta: se dice y se sigue después.
        const r = a.ok ? await enviarPorGmail(fetch, a.acceso, { ...c, clave: `r23i-${envio}` })
          : { ok: false as const, tipo: a.reconectar ? "permiso" as const : "otro" as const, porque: a.texto, pasajero: a.pasajero, empresa: !a.reconectar };
        if (r.ok || !r.pasajero || intento === 2) return r;
        await espera(3000 * (intento + 1));
      }
    },
    // La firma con logo de la empresa (tabla conta_envio_firma; el logo va en base64 y aquí se pasa a bytes).
    firma: async (empresa) => {
      const { data, error } = await srv.from("conta_envio_firma").select("*").eq("company_id", empresa).maybeSingle();
      if (error) { console.error(`envío de factura · firma · ${error.message}`); return null; }
      if (!data || data.activa !== true) return null;
      let logo: { tipo: string; bytes: Uint8Array } | null = null;
      if (data.logo_b64 && /^image\/(png|jpeg)$/.test(data.logo_tipo ?? "")) {
        try { logo = { tipo: data.logo_tipo, bytes: Uint8Array.from(atob(data.logo_b64), (ch) => ch.charCodeAt(0)) }; } catch { logo = null; }
      }
      return {
        firma: { activa: true, nombre: data.nombre, empresa: data.empresa, lema: data.lema, direccion: data.direccion, telefonos: data.telefonos,
          correo: data.correo, aviso: data.aviso, conLogo: logo !== null },
        logo,
      };
    },
    // CB4 · Quién factura, qué servicios lleva y cómo se cobró. Solo lectura; si algo no se puede leer, esa parte queda vacía.
    detalle: async (envio, empresa) => {
      const fuera = { emisor: null as string | null, servicios: null as string | null, cobro: null as string | null, mesDeCuota: null as string | null, mesDelCobro: null as string | null, trato: null as "tu" | "vosotros" | null };
      const { data: env } = await srv.from("conta_factura_envio").select("invoice_id").eq("id", envio).eq("company_id", empresa).maybeSingle();
      const factura = env?.invoice_id as string | undefined;
      if (!factura) return fuera;
      const [c, l, r] = await Promise.all([
        srv.from("company").select("legal_name, trade_name, tax_id").eq("id", empresa).maybeSingle(),
        srv.from("customer_invoice_line").select("concept, position").eq("invoice_id", factura).eq("company_id", empresa).order("position"),
        srv.from("conta_recibo").select("mes, lineas, cargo_el, confirmado_el, total_cent, cobrar_cent, estado, asiento_devolucion, gc_cobro_id").eq("invoice_id", factura).eq("company_id", empresa).maybeSingle(),
      ]);
      const nombre = String(c.data?.legal_name || c.data?.trade_name || "").trim();
      const nif = String(c.data?.tax_id ?? "").trim();
      const emisor = nombre ? (nif ? `${nombre} (${nif})` : nombre) : null;
      const conceptos = [...new Set(((l.data ?? []) as { concept: string }[]).map((x) => String(x.concept ?? "").replace(/\s+/g, " ").trim()).filter(Boolean))];
      const servicios = conceptos.length ? conceptos.slice(0, 6).join(", ") + (conceptos.length > 6 ? " y otros" : "") : null;
      return { emisor, servicios, cobro: textoDelCobro(r.data), mesDeCuota: await mesDeLaCuota(srv, empresa, factura, r.data), mesDelCobro: r.data?.mes ? String(r.data.mes) : null, trato: await tratoDelCliente(srv, empresa, factura) };
    },
    buzonDePruebas: Deno.env.get("CORREO_BUZON_PRUEBAS") ?? null,
    dominiosVerificados: Deno.env.get("CORREO_DOMINIOS_VERIFICADOS") ?? null,
  };
}

/** Como el aviso de cargo (tratoDe). Si no se puede leer, null. */
async function tratoDelCliente(srv: Servicio, empresa: string, factura: string): Promise<"tu" | "vosotros" | null> {
  const f = await srv.from("customer_invoice").select("party_id").eq("id", factura).eq("company_id", empresa).maybeSingle();
  if (f.error || !f.data?.party_id) return null;
  const cf = await srv.from("customer_fiscal").select("entity_kind").eq("party_id", f.data.party_id).maybeSingle();
  if (cf.error) return null;
  return tratoDe(cf.data?.entity_kind);
}

/**
 * Julio, 22/12 · El mes del cargo de la cuota mensual que se factura, o null si no es una cuota. Nota de cargo: su mes, si ninguna
 * línea va aparte (extra, suelto, anual). Cargos de GoCardless: todos de una suscripción de cada mes y del mismo mes (el del primer
 * recibo en que salió, por si se pasó de nuevo). Si no se puede saber, null: no se le dice un mes que no es.
 */
async function mesDeLaCuota(srv: Servicio, empresa: string, factura: string, recibo: { mes?: unknown; lineas?: unknown } | null): Promise<string | null> {
  if (recibo) {
    const lineas = (Array.isArray(recibo.lineas) ? recibo.lineas : []) as Record<string, unknown>[];
    const ids = lineas.map((l) => String(l.asignacionId ?? "").replace(/^linea:/, "")).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    const s = ids.length ? await srv.from("conta_linea").select("id").eq("company_id", empresa).eq("tipo", "suelto").in("id", ids) : { data: [], error: null };
    if (s.error) return null;
    const sueltos = new Set(((s.data ?? []) as { id: string }[]).map((x) => String(x.id)));
    return lineas.length > 0 && !lineas.some((l) => lineaAparte(l, sueltos)) ? String(recibo.mes ?? "") || null : null;
  }
  const f = await srv.from("conta_gc_cobro_factura").select("gc_id").eq("company_id", empresa).eq("invoice_id", factura);
  const gcs = ((f.data ?? []) as { gc_id: string }[]).map((x) => x.gc_id);
  if (f.error || !gcs.length) return null;
  const c = await srv.from("conta_gc_cobro").select("gc_id, fecha, suscripcion_gc_id").eq("company_id", empresa).in("gc_id", gcs);
  const cargos = (c.data ?? []) as { gc_id: string; fecha: string | null; suscripcion_gc_id: string | null }[];
  if (c.error || cargos.length !== gcs.length || cargos.some((x) => !x.suscripcion_gc_id || !x.fecha)) return null;
  const subs = [...new Set(cargos.map((x) => String(x.suscripcion_gc_id)))];
  const m = await srv.from("conta_gc_suscripcion").select("gc_id, intervalo, cada").eq("company_id", empresa).in("gc_id", subs);
  const mensuales = ((m.data ?? []) as { intervalo: string | null; cada: number | null }[]).filter((x) => x.intervalo === "monthly" && Number(x.cada ?? 1) === 1);
  if (m.error || mensuales.length !== subs.length) return null;
  const meses = new Set<string>();
  for (const x of cargos) {
    const r = await srv.from("conta_recibo_control").select("mes").eq("company_id", empresa).filter("lineas", "cs", JSON.stringify([{ id: x.gc_id }])).order("mes").limit(1);
    if (r.error) return null;
    const primero = ((r.data ?? []) as { mes: string }[])[0]?.mes;
    const cargo = String(x.fecha).slice(0, 7);
    meses.add(primero && primero < cargo ? primero : cargo);
  }
  return meses.size === 1 ? [...meses][0] : null;
}

/** C5 · Las piezas del envío de la factura de una nota de cargo: la empieza el servidor en nombre de quien mandó el cargo. */
export function piezasDeEnvioDeNota(srv: Servicio): Piezas {
  return piezasDeEnvio(srv, async (id) => {
    const { data, error } = await srv.rpc("conta_envio_factura_nota_empezar", { p_invoice: id });
    if (error) return { ok: false, porque: error.message };
    return { ok: true, e: data };
  });
}

/** TE3c · Lo mismo para la factura de una nota de trabajo extra (conta_envio_factura_extra_empezar). */
export function piezasDeEnvioDeExtra(srv: Servicio): Piezas {
  return piezasDeEnvio(srv, async (id) => {
    const { data, error } = await srv.rpc("conta_envio_factura_extra_empezar", { p_invoice: id });
    if (error) return { ok: false, porque: error.message };
    return { ok: true, e: data };
  });
}

/** ¿Está conectado el envío automático de facturas de la empresa? (Ajustes › Ejercicio; nace desconectado.) Si no se puede leer, lanza. */
async function envioSoloConectado(srv: Servicio, empresa: string): Promise<boolean> {
  const { data, error } = await srv.rpc("conta_envio_solo_conectado", { p_company: empresa });
  if (error) throw new Error(error.message);
  return data === true;
}

const envioCon = (srv: Servicio, p: Piezas): NonNullable<Herramientas["notas"]> => ({
  conectado: (empresa) => envioSoloConectado(srv, empresa),
  enviar: async (factura) => {
    const r = await enviarFacturaQbo(p, factura, false, "Sumied");
    return { enviado: r.enviado, texto: r.texto, parar: r.parar, pasajero: r.pasajero, yaEsta: r.yaEsta };
  },
});

/** C5 · Lo que necesita rematarFacturasDeRecibos para mandar la factura de una nota: el botón de la empresa y el envío. */
export const envioDeNotas = (srv: Servicio) => envioCon(srv, piezasDeEnvioDeNota(srv));

/** TE3c · Lo mismo para las facturas de las notas de trabajo extra (el mismo botón). */
export const envioDeExtras = (srv: Servicio) => envioCon(srv, piezasDeEnvioDeExtra(srv));
