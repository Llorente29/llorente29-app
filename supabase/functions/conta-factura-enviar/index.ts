// supabase/functions/conta-factura-enviar/index.ts
//
// R23i · «Enviar las facturas»: manda UNA factura emitida a su cliente, con el PDF guardado al emitir. La llama la pantalla
// «Enviar las facturas» (una vez por factura, para ir diciendo cómo va), con la sesión de quien pulsa.
//
//   · LA PUERTA ES LA BASE: conta_envio_factura_empezar se llama CON EL JWT DE QUIEN PULSA. Con «Envío de facturas a
//     clientes» apagado en la empresa (así nace), sin permiso, sin PDF, sin correo en la ficha o ya enviada (sin
//     «Reenviar»), dice que no, no apunta nada y aquí no se toca el proveedor. El correo de destino lo pone la base (el de
//     la ficha del cliente): lo que mande la pantalla no cuenta.
//   · Después, lo de siempre de las facturas de venta (_shared/facturaQboEnviar.ts): la puerta de las demos (solo al
//     buzón de pruebas), el freno «factura_venta» de CORREO_MARCA_ABIERTOS (cerrado hasta que Julio lo abra), el remitente
//     (el de Sumied o uno de un dominio de CORREO_DOMINIOS_VERIFICADOS) y el correo por Resend (RESEND_API_KEY).
//   · R23s · Por dónde sale lo dice la base (`via`): el Gmail de la empresa (users.messages.send, con el permiso de
//     Google del Vault; si Google ya no lo acepta, la conexión queda «volver a conectar») o el servicio de correo de Sumied.
//   · Todo queda en el registro del envío (conta_factura_envio) y en el historial de la factura.
//
// Contesta siempre 200 con { enviado, texto } en palabras (regla 8), salvo sesión (401) o datos que faltan (400).
// verify_jwt = true (config.toml).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { MARCAS } from "../_shared/marcas.ts";
import { cerrojoMarca } from "../send-email/marca.ts";
import { PLANTILLA_FACTURA_VENTA } from "../_shared/facturaVentaCorreo.ts";
import { enviarFacturaQbo, porqueDelProveedor, type CorreoAlProveedor, type Empezado } from "../_shared/facturaQboEnviar.ts";
import { credencialesGoogle, enviarPorGmail } from "../_shared/gmail/gmail.ts";
import { accesoDeLaEmpresa, type Piezas as PiezasGmail } from "../_shared/gmail/conexion.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const BUCKET = "conta-documentos";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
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
    console.error(`conta-factura-enviar · Resend ${res.status}`);
    return { ok: false, porque: porqueDelProveedor(res.status, cuerpo) };
  }
  return { ok: false, porque: "demasiados envíos seguidos; inténtalo en un momento" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);

  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let factura = "", reenvio = false, quien: string | null = null;
  try {
    const b = await req.json() as { factura?: unknown; reenvio?: unknown; quien?: unknown };
    factura = typeof b.factura === "string" ? b.factura : "";
    reenvio = b.reenvio === true;
    quien = typeof b.quien === "string" ? b.quien.slice(0, 120) : null;
  } catch { /* vacío */ }
  if (!/^[0-9a-f-]{36}$/i.test(factura)) return json({ enviado: false, texto: "No se ha enviado: falta la factura." }, 400);

  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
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
      if (error) console.error(`conta-factura-enviar · gmail quitar · ${error.message}`);
    },
  };
  const r = await enviarFacturaQbo({
    empezar: async (id, re, q) => {
      const { data, error } = await sb.rpc("conta_envio_factura_empezar", { p_invoice: id, p_reenvio: re, p_quien_nombre: q });
      if (error) return { ok: false, porque: error.message };
      return { ok: true, e: data as Empezado };
    },
    // El proveedor (gmail o resend) ya lo apuntó la base al empezar: aquí solo el resultado.
    apuntar: async (envio, ok, proveedorId, motivo, remitente, asunto) => {
      const { error } = await srv.rpc("conta_envio_factura_resultado", { p_envio: envio, p_ok: ok, p_proveedor_id: proveedorId, p_motivo: motivo, p_remitente: remitente, p_asunto: asunto });
      if (error) console.error(`conta-factura-enviar · apuntar ${envio} · ${error.code ?? ""} ${error.message}`);
    },
    esDeVerdad: (accountId) => cuentaPuedeSalir(srv, accountId),
    frenoAbierto: (para) => cerrojoMarca(MARCAS.sumied, PLANTILLA_FACTURA_VENTA, para, Deno.env.get("CORREO_MARCA_ABIERTOS")).abierto,
    bajarPdf: async (ruta) => {
      const { data, error } = await srv.storage.from(BUCKET).download(ruta);
      if (error || !data) return null;
      return new Uint8Array(await data.arrayBuffer());
    },
    mandar: async (c, envio) => clave ? await aResend(clave, c, `r23i-${envio}`) : { ok: false, porque: "el servicio de correo no está configurado" },
    gmail: async (empresa, c, envio) => {
      const a = await accesoDeLaEmpresa(gmail, empresa);
      if (!a.ok) return { ok: false, tipo: a.reconectar ? "permiso" : "otro", porque: a.texto };
      // La clave de idempotencia del envío, en el Message-ID. Sin reintentos: un límite se dice y se sigue después.
      return await enviarPorGmail(fetch, a.acceso, { ...c, clave: `r23i-${envio}` });
    },
    // La firma con logo de la empresa (tabla conta_envio_firma; el logo va en base64 y aquí se pasa a bytes).
    firma: async (empresa) => {
      const { data, error } = await srv.from("conta_envio_firma").select("*").eq("company_id", empresa).maybeSingle();
      if (error) { console.error(`conta-factura-enviar · firma · ${error.message}`); return null; }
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
    buzonDePruebas: Deno.env.get("CORREO_BUZON_PRUEBAS") ?? null,
    dominiosVerificados: Deno.env.get("CORREO_DOMINIOS_VERIFICADOS") ?? null,
  }, factura, reenvio, quien);
  return json(r);
});
