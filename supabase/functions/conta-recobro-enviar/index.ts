// supabase/functions/conta-recobro-enviar/index.ts
//
// FP2e (14/12) · Manda UN aviso de impagado (o el de suspensión del servicio) por el Gmail conectado de la empresa. La
// llaman «Reclamar ahora» y «Los avisos de hoy» (Facturación › Recibos y cobros), una vez por recibo, con la sesión de
// quien pulsa (esa pulsación, con su confirmación en pantalla, es la confirmación de una persona).
//
//   · LA PUERTA ES LA BASE: conta_recobro_envio_empezar se llama CON EL JWT DE QUIEN PULSA. Permiso, recibo que se debe y
//     sin parar, calendario (qué aviso toca, nunca dos el mismo día, la suspensión solo tras todos los avisos), Gmail
//     conectado y comprobado y, para un cliente, «Reclamar solo» encendido. El destino lo pone la base: el correo de la
//     ficha o, en una prueba, el de quien pulsa. Lo que mande la pantalla no cuenta.
//   · Y para un cliente, además, la empresa tiene que estar en el secreto RECOBRO_ENVIO_REAL (lo pone Julio).
//   · Lo de dentro, puro y probado: _shared/cobros/avisoCorreo.ts.
//   · FP2g (14/12) · Con la cara de los modelos que aprobó Julio: la plantilla de la empresa (conta_recobro_ajuste.plantilla),
//     su color (company.color) y su logo de Ajustes (company.logo_path, bucket company-logos), dentro del correo (cid:logo).
//   · CS1 (16/12) · Con la situación de la cuenta del cliente, recibo a recibo (desgloseCarta.ts), leída con la sesión de
//     quien pulsa de conta_impagados (la de «Te deben») y pasada por el mismo motor. Tiene que sumar lo que pide el aviso.
//     Con «situacion: true» es la carta de situación: corrige lo que dijo el aviso anterior (lo marca quien pulsa).
//     El logo: el de la firma del envío (conta_envio_firma, activa) y, si no hay, el de Ajustes.
//
// Contesta siempre 200 con { enviado, texto } en palabras (regla 8), salvo sesión (401) o datos que faltan (400).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { credencialesGoogle, enviarPorGmail, nombreVisible } from "../_shared/gmail/gmail.ts";
import { accesoDeLaEmpresa, type Piezas as PiezasGmail } from "../_shared/gmail/conexion.ts";
import { enviarAvisoRecobro, logoDeLaFirma, viasDeCatalogo, CID_LOGO, type EmpezadoRecobro, type LogoAviso } from "../_shared/cobros/avisoCorreo.ts";
import { hoyEnMadrid, plantillaDe } from "../_shared/cobros/plantillaAviso.ts";
import { clasificar } from "../_shared/cobros/impagados.ts";
import { recargoDevuelto } from "../_shared/cobros/recobro.ts";
import { cuotasDeLaBase, desgloseDelCliente, leerExtrasDesglose, pagadasOtraViaDe, type LectorBd } from "../_shared/cobros/desgloseCarta.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
/** Desde dónde se paga (la página pagar.html de la app de Sumied). */
const WEB = "https://app.sumied.com";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);

  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let recibo = "", tipo = "aviso", prueba = false, aMano = false, situacion = false, importe = 0, referencia: string | null = null, quien: string | null = null;
  try {
    const b = await req.json() as Record<string, unknown>;
    recibo = typeof b.recibo === "string" ? b.recibo : "";
    tipo = b.tipo === "suspension" ? "suspension" : "aviso";
    prueba = b.prueba === true;
    aMano = b.a_mano === true;
    situacion = b.situacion === true;
    importe = typeof b.importe_cent === "number" ? Math.round(b.importe_cent) : 0;
    referencia = typeof b.referencia === "string" ? b.referencia.slice(0, 40) : null;
    quien = typeof b.quien === "string" ? b.quien.slice(0, 120) : null;
  } catch { /* vacío */ }
  if (!/^[0-9a-f-]{36}$/i.test(recibo) || importe <= 0) return json({ enviado: false, texto: "No ha salido: falta el recibo o su importe." }, 400);

  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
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
      if (error) console.error(`conta-recobro-enviar · gmail quitar · ${error.message}`);
    },
  };

  const r = await enviarAvisoRecobro({
    empezar: async () => {
      const { data, error } = await sb.rpc("conta_recobro_envio_empezar", {
        p_recibo: recibo, p_tipo: tipo, p_prueba: prueba, p_a_mano: aMano, p_importe_cent: importe, p_referencia: referencia, p_quien_nombre: quien,
      });
      if (error) return { ok: false, porque: error.message };
      return { ok: true, e: data as EmpezadoRecobro };
    },
    apuntar: async (e, x) => {
      const { error } = await srv.rpc("conta_recobro_envio_resultado", {
        p_tabla: e.tabla, p_envio: e.envio, p_ok: x.ok, p_proveedor_id: x.proveedorId, p_motivo: x.motivo, p_remitente: x.remitente,
        p_asunto: x.asunto, p_cuerpo: x.cuerpo, p_enlace_token: x.enlace,
      });
      if (error) console.error(`conta-recobro-enviar · apuntar ${e.envio} · ${error.code ?? ""} ${error.message}`);
    },
    esDeVerdad: (accountId) => cuentaPuedeSalir(srv, accountId),
    abiertos: Deno.env.get("RECOBRO_ENVIO_REAL") ?? null,
    vias: async (empresa) => {
      const { data, error } = await sb.rpc("conta_formas_pago", { p_company: empresa });
      if (error) throw new Error(`No se han podido leer las formas de pago: ${error.message}`);
      return viasDeCatalogo(data);
    },
    enlace: async (rec, cent) => {
      const { data, error } = await sb.rpc("conta_enlace_pago_recibo", { p_recibo: rec, p_importe_cent: cent });
      if (error) throw new Error(`No se ha podido preparar el enlace de pago: ${error.message}`);
      return typeof data === "string" && data ? data : null;
    },
    web: WEB,
    gmail: async (empresa, c, clave) => {
      const a = await accesoDeLaEmpresa(gmail, empresa);
      if (!a.ok) return { ok: false, tipo: a.reconectar ? "permiso" : "otro", porque: a.texto };
      const { logo, ...resto } = c;
      return await enviarPorGmail(fetch, a.acceso, {
        ...resto, desdeNombre: nombreVisible(c.desdeNombre) ?? c.desdeNombre, responderA: c.desde, adjunto: null, clave,
        imagenes: logo ? [{ cid: CID_LOGO, tipo: logo.tipo, bytes: logo.bytes }] : undefined,
      });
    },
    // RS1 · El camino del motivo (conta_recobro_camino, solo servicio): null con el ajuste apagado.
    camino: async (rec) => {
      const { data, error } = await srv.rpc("conta_recobro_camino", { p_recibo: rec });
      if (error) throw new Error(error.message);
      return typeof data === "string" && data ? data : null;
    },
    buzonDePruebas: Deno.env.get("CORREO_BUZON_PRUEBAS") ?? null,
    decorado: async (empresa) => {
      const { data: emp, error: e1 } = await srv.from("company").select("color, logo_path").eq("id", empresa).maybeSingle();
      if (e1) throw new Error(e1.message);
      const { data: aj, error: e2 } = await srv.from("conta_recobro_ajuste").select("plantilla").eq("company_id", empresa).maybeSingle();
      if (e2) throw new Error(e2.message);
      // CS1 · Primero el logo de la firma del envío (conta_envio_firma: Anny, el de QBO); si no hay, el de Ajustes.
      const { data: fi, error: e4 } = await srv.from("conta_envio_firma").select("activa, logo_tipo, logo_b64").eq("company_id", empresa).maybeSingle();
      if (e4) throw new Error(e4.message);
      let logo: LogoAviso | null = logoDeLaFirma(fi);
      const ruta = typeof emp?.logo_path === "string" ? emp.logo_path : "";
      if (!logo && ruta) {
        const { data: b, error: e3 } = await srv.storage.from("company-logos").download(ruta);
        if (e3 || !b) throw new Error(`no se ha podido bajar el logo de la empresa${e3 ? `: ${e3.message}` : ""}`);
        const tipo = b.type || (/\.jpe?g$/i.test(ruta) ? "image/jpeg" : "image/png");
        logo = { bytes: new Uint8Array(await b.arrayBuffer()), tipo };
      }
      return { plantilla: plantillaDe(aj?.plantilla), colorEmpresa: typeof emp?.color === "string" ? emp.color : null, logo };
    },
    // CS1 · Nombres dentro de cadena comprobados contra producción el 16/12 (regla 40): conta_recibo_control (id,
    // party_id) y conta_impagados(p_company, p_hoy).
    desglose: async (e) => {
      const { data: rec, error: e0 } = await sb.from("conta_recibo_control").select("party_id").eq("id", e.recibo).maybeSingle();
      if (e0) throw new Error(e0.message);
      const party = typeof rec?.party_id === "string" ? rec.party_id : null;
      if (!party) return null;
      const { data: imp, error: e1 } = await sb.rpc("conta_impagados", { p_company: e.company_id, p_hoy: null });
      if (e1) throw new Error(e1.message);
      const b = (imp ?? {}) as { hoy?: string; cuotas?: Record<string, unknown>[]; cobros_sin_cuota?: Record<string, unknown>[]; ajustes?: { recargo_cent?: number | null } };
      const { cuotas, sinCuota } = cuotasDeLaBase(b.cuotas ?? [], b.cobros_sin_cuota ?? []);
      const cs = clasificar(cuotas, sinCuota, b.hoy ?? hoyEnMadrid(), recargoDevuelto(b.ajustes?.recargo_cent).totalCent);
      const x = await leerExtrasDesglose(sb as unknown as LectorBd, e.company_id, party, pagadasOtraViaDe(cs, party));
      return desgloseDelCliente(cs, party, x);
    },
    situacion,
  });
  return json(r);
});
