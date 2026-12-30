// supabase/functions/conta-recobro-auto/index.ts
//
// FP2h (Julio, 14/12) · Los avisos de impagado 2.º y siguientes salen SOLOS cada mañana a las 9:00 de Madrid, en las
// empresas con «Mandar solos los siguientes avisos» encendido (conta_recobro_ajuste.avisos_solos, apagado de serie).
//
//   · La despierta pg_cron (conta-recobro-auto, 7:00 y 8:00 UTC) con el cron_secret; solo trabaja si en Madrid son las 9.
//   · LA PUERTA ES LA BASE: _conta_recobro_auto_pendientes da la lista con el motivo por el que cada uno NO saldría
//     (_conta_recobro_auto_motivo: pagado, «dice que ha pagado», pausa, un pago del cliente por el banco, con enlace o por
//     GoCardless, ya no debe, aún no toca, hoy ya salió…), y _conta_recobro_auto_empezar lo vuelve a mirar con el recibo
//     cerrado antes de apuntarlo. El primer aviso sale solo si la empresa lo encendió (C7b2).
//   · SUS5 (Julio, 29/12) · LA SUSPENSIÓN, también sola el día que toca, si un administrador la ha encendido (apagada de serie):
//     _conta_recobro_auto_suspensiones y _conta_recobro_auto_suspension_empezar, con los frenos del semáforo y como mucho 10
//     por empresa y día (con más, ninguna). Al acabar, _conta_recobro_auto_partes lo cuenta por la campana.
//   · Y para un cliente, además, la empresa tiene que estar en el secreto RECOBRO_ENVIO_REAL (lo pone Julio), igual que
//     en conta-recobro-enviar. El envío es el mismo (avisoCorreo.enviarAvisoRecobro): plantilla, logo y Gmail de la empresa.
//   · Cada pasada queda apuntada por empresa (conta_recobro_auto_pasada) y se ve en Ajustes › Pagos y TPV; cada aviso,
//     en «Avisos enviados» de Recibos, a nombre de «Sumied · aviso automático».

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { credencialesGoogle, enviarPorGmail, nombreVisible } from "../_shared/gmail/gmail.ts";
import { accesoDeLaEmpresa, type Piezas as PiezasGmail } from "../_shared/gmail/conexion.ts";
import { enviarAvisoRecobro, viasDeCatalogo, CID_LOGO, type EmpezadoRecobro } from "../_shared/cobros/avisoCorreo.ts";
import { decoradoDeLaEmpresa, situacionDelRecibo, type BdAviso } from "../_shared/cobros/situacionRecibo.ts";
import { esLaHora, recorrer, type Pendiente } from "./pasada.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON = Deno.env.get("CRON_SECRET") ?? null;
const WEB = "https://app.sumied.com";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  if (!CRON || req.headers.get("x-cron-secret") !== CRON) return json({ ok: false, texto: "No." }, 401);
  let forzar = false;
  try { forzar = ((await req.json()) as Record<string, unknown>)?.forzar === true; } catch { /* vacío */ }
  if (!forzar && !esLaHora(new Date())) return json({ ok: true, texto: "No son las 9 en Madrid: nada que hacer." });

  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data: lista, error } = await srv.rpc("_conta_recobro_auto_pendientes");
  if (error) {
    console.error(`conta-recobro-auto · lista · ${error.message}`);
    return json({ ok: false, texto: `No se ha podido leer la lista: ${error.message}` }, 500);
  }

  // SUS5 · Y las suspensiones que tocan, en las empresas que las tienen encendidas solas. Si esta lista falla, los avisos salen igual.
  const { data: susp, error: eSusp } = await srv.rpc("_conta_recobro_auto_suspensiones", {});
  if (eSusp) console.error(`conta-recobro-auto · suspensiones · ${eSusp.message}`);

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
      if (error) console.error(`conta-recobro-auto · gmail quitar · ${error.message}`);
    },
  };

  const enviar = (p: Pendiente) => enviarAvisoRecobro({
    empezar: async () => {
      const { data, error } = await srv.rpc(p.tipo === "suspension" ? "_conta_recobro_auto_suspension_empezar" : "_conta_recobro_auto_empezar", { p_recibo: p.recibo_id });
      if (error) return { ok: false, porque: error.message };
      return { ok: true, e: data as EmpezadoRecobro };
    },
    apuntar: async (e, x) => {
      const { error } = await srv.rpc("conta_recobro_envio_resultado", {
        p_tabla: e.tabla, p_envio: e.envio, p_ok: x.ok, p_proveedor_id: x.proveedorId, p_motivo: x.motivo, p_remitente: x.remitente,
        p_asunto: x.asunto, p_cuerpo: x.cuerpo, p_enlace_token: x.enlace,
      });
      if (error) console.error(`conta-recobro-auto · apuntar ${e.envio} · ${error.code ?? ""} ${error.message}`);
    },
    esDeVerdad: (accountId) => cuentaPuedeSalir(srv, accountId),
    abiertos: Deno.env.get("RECOBRO_ENVIO_REAL") ?? null,
    vias: async (empresa) => {
      const { data, error } = await srv.rpc("conta_formas_pago", { p_company: empresa });
      if (error) throw new Error(`No se han podido leer las formas de pago: ${error.message}`);
      return viasDeCatalogo(data);
    },
    enlace: async (rec, cent) => {
      const { data, error } = await srv.rpc("conta_enlace_pago_recibo", { p_recibo: rec, p_importe_cent: cent });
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
    // SUS5 · Lo mismo que el envío a mano: la firma y el logo de la empresa, y la cuenta del cliente recibo a recibo, que tiene que
    // sumar lo que pide el aviso (si no, no sale y se dice).
    decorado: (empresa) => decoradoDeLaEmpresa(srv as unknown as BdAviso, empresa),
    desglose: (e) => situacionDelRecibo(srv as unknown as BdAviso, e),
  }).catch((x) => ({ enviado: false, texto: `No se sabe si ha salido: ${x instanceof Error ? x.message : String(x)}` }));

  const pasadas = await recorrer([...((lista ?? []) as Pendiente[]), ...((susp ?? []) as Pendiente[]).map((x) => ({ ...x, tipo: "suspension" as const }))], enviar);
  for (const p of pasadas) {
    const { error: e } = await srv.rpc("_conta_recobro_auto_pasada_apuntar", { p_company: p.empresa, p_enviados: p.enviados, p_sin_enviar: p.sinEnviar, p_detalle: p.detalle });
    if (e) console.error(`conta-recobro-auto · pasada ${p.empresa} · ${e.message}`);
  }
  // SUS5 · El parte por la campana: lo que ha salido, lo frenado y a quién se suspende mañana.
  const { error: eParte } = await srv.rpc("_conta_recobro_auto_partes", {});
  if (eParte) console.error(`conta-recobro-auto · parte · ${eParte.message}`);
  const enviados = pasadas.reduce((t, p) => t + p.enviados, 0);
  const sin = pasadas.reduce((t, p) => t + p.sinEnviar, 0);
  console.log(`conta-recobro-auto · ${enviados} enviados, ${sin} sin enviar, ${pasadas.length} empresas`);
  return json({ ok: true, enviados, sin_enviar: sin, empresas: pasadas.length });
});
