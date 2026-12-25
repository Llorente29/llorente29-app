// supabase/functions/conta-cegid-mandar/index.ts
//
// Q10 · respuesta 3 (25/11) · MANDAR A CEGID TODO LO COBRADO, como incidencias del mes (API DiezREC). Cegid solo
// factura lo que manda Sumied. Escribe en Cegid SOLO incidencias (el cliente de _shared/diezRec.ts con
// escribe: 'incidencias'): nunca conceptos ni fichas.
//   · { company_id, accion: 'mandar', mes, cliente, cobros }: manda los cobros de UN cliente de Cegid, una incidencia
//     por cobro. Antes, lo comprueba todo otra vez y PARA si algo no cuadra:
//       - cada cobro: de la empresa, cobrado (confirmed o paid_out), del mes, con un concepto de la tabla aprobada
//         (_shared/cegidMandar.ts) y con una base al 21 % que da el cobro al céntimo;
//       - el cliente de Cegid existe y su NIF es el de la ficha atada al cobro (conta_cobro_cliente o el enlace), o esa
//         ficha tiene ese código de cliente en «Clientes y cuotas» (conta_cobro_cliente.codigo_cliente, respuesta 4);
//       - el cobro no está ya mandado (conta_cegid_incidencia: un cobro, una incidencia viva).
//     Cada incidencia se apunta ANTES de mandarla («mandando») y se cierra con su número de Cegid («mandada») o con su
//     porqué («fallo»): nada sale dos veces aunque se pulse dos veces.
//   · Respuesta 4 · { …, serie: '1' | '3' } en «mandar»: una vuelta por serie (la incidencia no lleva serie; la pone la
//     «Facturación automática»). La vuelta 1 es todo menos Contasimple; la 3, Contasimple, y solo cuando todo lo de la
//     vuelta 1 del mes está ya facturado en la serie 1 (leído de Cegid con «leer_mes»).
//   · Respuesta 4 · { company_id, accion: 'leer_mes', mes }: lee de Cegid TODAS las incidencias del mes (las de Sumied y
//     las de cualquiera), para el cuadre cobro por cobro, y apunta como «facturada» (con su factura) lo que mandó Sumied
//     y Cegid ya facturó. No escribe en Cegid.
//   · { company_id, accion: 'deshacer', mes, cliente? }: borra en Cegid las incidencias que mandó Sumied y que aún no
//     están facturadas; las ya facturadas no se tocan (quedan «facturada», con su factura).
// Las cuotas fijas (respuesta 6, 26/11): Julio las corta en Cegid con «Facturar hasta 10/2026», y la API no devuelve
// esa fecha. A un cliente con cuotas fijas en su ficha de Cegid (leída ahora) que no está en conta_cegid_cuota_revisada
// (los 190 revisados el 26/11), no se le manda nada: «Cliente nuevo con cuota fija en Cegid: ponle el Facturar hasta».
// La incidencia sale con la descripción en RTF, el tipo de IVA de Cegid y el total igual a la base (cuerpoIncidencia).
//   · Respuesta 7 · { company_id, accion: 'banco_leer', mes }: lo cobrado por el banco y con tarjeta del mes (banco.ts),
//     con sus recibos, el código de su ficha y la decisión de Julio, y de Cegid, solo leyendo, en qué meses tiene factura
//     cada cliente (regla 1). No escribe en Cegid.
//   · Respuesta 7 · { company_id, accion: 'mandar_banco', mes, clave }: manda UN cobro del banco o con tarjeta con las
//     reglas de _shared/cegidBanco.ts, vuelto a calcular aquí con las facturas de Cegid leídas en este momento: un recibo
//     de un mes ya facturado no sale nunca. Las mismas guardas que GoCardless (el cliente existe, la cuota fija), una
//     incidencia por línea, apuntada antes, y para en el primer fallo.
//   · R23 · respuesta 2 · { company_id, accion: 'retirar', mes }: con «Facturar con Sumied» encendido, borra de Cegid TODAS las
//     líneas del mes que mandó Sumied y aún están en Cegid. Antes lee cada una: si alguna ya está facturada, no se retira
//     nada. Después lee de Cegid las incidencias del mes y comprueba que no queda ninguna de las retiradas; si queda alguna,
//     lo dice y el mes no se puede emitir. Cada línea sigue «mandada» (la misma, para la revisión de QBO del R22) con su
//     retirada_at y el número que tenía; el mes queda en conta_factura_sumied_mes con cuántas y cuánto.
//   · R23 · { company_id, accion: 'volver_a_mandar', mes }: la vuelta atrás. Solo mientras Sumied no haya emitido ninguna
//     factura del mes (conta_factura_sumied_puede_volver). Manda otra vez exactamente las líneas retiradas (las mismas filas,
//     con su cliente, concepto, texto y base: ni una de más ni de menos, comprobado contra lo que se retiró) y cada una
//     recupera su sitio en Cegid con su número nuevo.
//   · deshacer y leer_mes se saltan las líneas retiradas: ya no están en Cegid.
//   · R23k · { company_id, accion: 'cambiar_cliente', mes, serie, de, a } y { …, accion: 'repartir', mes, clave, a, cent }:
//     «Cambiar el cliente» de una factura y «Repartir un cobro entre dos clientes», desde «Revisar las facturas»
//     (cambiar.ts): las mismas líneas, a otro cliente en Cegid (o solo en Sumied si ya están retiradas).
//   · A05 (Julio, 02/12) · «mandar» acepta también un cobro de antes que GoCardless paga en una remesa del mes y no tiene
//     factura (_conta_gc_cobros_de_antes): lo cobrado en el mes lleva factura del mes.
// La autónoma (una empresa que factura con retención): A01 (Julio, 01/12) · se le manda con SUS conceptos de Cegid y la
// retención según lo cobrado (tablaDeEmpresa y baseConRetencion de _shared/cegidMandar.ts). Lo del banco, igual (A09: con sus
// conceptos y la retención de cada uno, con una línea o partido como Cegid, _shared/factura/partirCobro.ts); «Repartir» entre
// dos clientes, aún no. Una persona física sin su tabla de conceptos, nada.
// A32 (Julio, 06/12, decisión 1) · Desde diciembre de 2026 (mesSinCegid), los cobros de la serie 1 NO se mandan a Cegid: «mandar» y
// «mandar_banco» los apuntan solo en Sumied, con las mismas comprobaciones (la ficha de Cegid se sigue leyendo, solo leyendo), ya
// «mandada» (viva para la revisión y el emisor), sin número de Cegid y con solo_sumied (la 20261212T0105). Contasimple (serie 3) ya
// salía de GoCardless sin pasar por aquí: «mandar» con la serie 3 no se hace desde diciembre. «retirar» y «volver_a_mandar» no
// tienen nada que hacer desde diciembre; «deshacer» quita una línea apuntada solo en Sumied sin tocar Cegid (la ya facturada, no:
// la base lo impide); «leer_mes» no las busca en Cegid. Noviembre y antes, como estaban.
// Solo un administrador de la cuenta. En una cuenta de demostración, no se escribe (puerta.ts).
// verify_jwt = true (config.toml).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { ClienteDiezRec, FalloDiezRec, rutaCliente } from "../_shared/diezRec.ts";
import { planCobro } from "../_shared/cegidBanco.ts";
import { cargarBanco, mesesFacturados } from "./banco.ts";
import { cifrasDelCobro, conPrecio, COBRADO_GC, FRASE_JUNTAS_NO, juntasDanLoCobrado, mesSinCegid, conceptoAprobado, conceptoDeCodigo, cuerpoIncidencia, FRASE_CUOTA_SIN_HASTA, aceptada, retencionDistinta, retencionesDe2026, tablaDeEmpresa, type Aceptadas, type LineaIncidencia, type Retenciones2026 } from "../_shared/cegidMandar.ts";
import { retirarOVolver } from "./retirar.ts";
import { cambiarCliente, repartir } from "./cambiar.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any;
type Fila = Record<string, unknown>;
const nifLimpio = (n: unknown) => String(n ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/^ES(?=[0-9A-Z]{9}$)/, "");
const eur = (c: number) => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100)} €`;

async function conexion(srv: Srv, accountId: string, companyId: string): Promise<{ cliente: ClienteDiezRec } | { error: string; status: number }> {
  const { data: filas, error } = await srv.from("account_connector").select("id, scope, company_id, external_account_id, connector!inner(code)")
    .eq("account_id", accountId).eq("connector.code", "diezrec").in("scope", ["account", "company"]);
  if (error) return { error: `no se ha podido leer la conexión con Cegid: ${error.message}`, status: 500 };
  const xs = (filas ?? []) as Fila[];
  const cuenta = xs.find((x) => x.scope === "account");
  const soc = xs.find((x) => x.scope === "company" && x.company_id === companyId);
  if (!cuenta) return { error: "Esta cuenta no está conectada con la facturación de Cegid: pon las claves en Ajustes › Facturación de Cegid.", status: 404 };
  const empresa = String(soc?.external_account_id ?? "").trim();
  if (!empresa) return { error: "Falta el código de empresa de esta sociedad en Cegid: ponlo en Ajustes › Facturación de Cegid.", status: 409 };
  const { data: s, error: e2 } = await srv.rpc("connector_secret_read", { p_account_connector_id: cuenta.id });
  const sec = ((s as { secrets?: Record<string, string> } | null)?.secrets ?? {}) as Record<string, string>;
  if (e2 || !sec.client_id || !sec.client_secret || !sec.username || !sec.password) {
    return { error: "Faltan las claves de la facturación de Cegid: escríbelas en Ajustes › Facturación de Cegid.", status: 409 };
  }
  return { cliente: new ClienteDiezRec({ claves: { client_id: sec.client_id, client_secret: sec.client_secret, username: sec.username, password: sec.password }, empresa,
    fetch: (url, init) => fetch(url, init), escribe: "incidencias" }) };
}

/** La ficha de Cegid de un cliente, leída ahora: si existe, su NIF y cuántas cuotas fijas tiene. */
async function fichaAhora(api: ClienteDiezRec, codigo: number): Promise<{ existe: boolean; nif: string | null; cuotas: number }> {
  const r = await api.get(rutaCliente(codigo));
  if (r.status === 204) return { existe: false, nif: null, cuotas: 0 };
  if (r.status !== 200) throw new FalloDiezRec(`Cegid contesta ${r.status} al leer el cliente ${codigo}`, r.status);
  const j = (r.json ?? {}) as Fila;
  return { existe: true, nif: (j.nif as string | null) ?? null, cuotas: Array.isArray(j.detalleConceptos) ? j.detalleConceptos.length : 0 };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let b: Fila = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const companyId = typeof b.company_id === "string" && /^[0-9a-f-]{36}$/i.test(b.company_id) ? b.company_id : "";
  const accion = ["mandar", "deshacer", "leer_mes", "banco_leer", "mandar_banco", "retirar", "volver_a_mandar", "cambiar_cliente", "repartir"].includes(String(b.accion)) ? String(b.accion) : "";
  if (!companyId || !accion) return json({ error: "faltan company_id o accion (mandar, leer_mes, deshacer, banco_leer, mandar_banco, retirar, volver_a_mandar, cambiar_cliente o repartir)" }, 400);
  const mes = typeof b.mes === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.mes) ? b.mes : "";
  if (!mes) return json({ error: "falta el mes (AAAA-MM)" }, 400);

  const { data: co } = await sb.from("company").select("id, account_id, tax_id").eq("id", companyId).maybeSingle();
  if (!co) return json({ error: "Esa sociedad no es de tu cuenta." }, 403);
  const { data: admin } = await sb.rpc("current_user_is_admin_of", { p_account_id: co.account_id });
  if (admin !== true) return json({ error: "Solo un administrador de la cuenta manda a la facturación de Cegid." }, 403);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  if (!(await cuentaPuedeSalir(srv, co.account_id))) return json({ error: "En la demo no se manda nada a Cegid.", demo: true }, 409);
  // La persona física (factura con retención): A01 · solo la que tiene su tabla de conceptos (tablaDeEmpresa), y lo del
  // banco aún no (sus reglas son las de QBO).
  const tabla = tablaDeEmpresa(companyId);
  if (/^[0-9XYZKLM]/.test(nifLimpio(co.tax_id))) {
    if (["mandar", "cambiar_cliente", "repartir"].includes(accion) && !tabla.retiene) {
      return json({ error: "A esta empresa aún no se le manda nada: faltan sus conceptos y la retención (es una persona física)." }, 409);
    }
    // A09 · Lo del banco de una persona física con su tabla (la autónoma): con sus conceptos y la retención de cada uno (planCobro
    // con su tabla), con una línea o partido en varias. Sin su tabla, aún no.
    if (accion === "mandar_banco" && !tabla.retiene) return json({ error: "Lo cobrado por el banco de una persona física aún no se factura desde aquí: sus conceptos del banco son los de QBO." }, 409);
    // Repartir parte la base de una línea, y con retención no se sabe partirla sin adivinar: aún no.
    if (accion === "repartir") return json({ error: "Repartir un cobro entre dos clientes aún no se puede en una empresa con retención: déjalo en Pendientes." }, 409);
  }
  const c = await conexion(srv, co.account_id, companyId);
  if ("error" in c) return json({ error: c.error }, c.status);
  const api = c.cliente;
  const quien = String((u.user.user_metadata as Fila | undefined)?.full_name ?? u.user.email ?? "alguien");
  // A32 · Desde diciembre de 2026, los cobros se apuntan solo en Sumied: nada se escribe en Cegid.
  const sinCegid = mesSinCegid(mes);

  try {
    if (accion === "leer_mes") {
      const [ano, m] = mes.split("-").map(Number);
      const filas: Fila[] = [];
      for (let pagina = 0; pagina < 100; pagina++) {
        const p = await api.pagina("incidencias", pagina, ano, m);
        filas.push(...p.filas);
        if (p.ultima) break;
      }
      // Lo que mandó Sumied y Cegid ya facturó: «facturada», con su factura.
      const { data: vivas } = await srv.from("conta_cegid_incidencia").select("id, cliente, incidencia").eq("company_id", companyId).eq("mes", mes).eq("estado", "mandada").is("retirada_at", null)
        .eq("solo_sumied", false);
      const porClave = new Map(filas.map((x) => [`${x.cliente}/${x.incidencia}`, x]));
      let facturadas = 0;
      for (const v of (vivas ?? []) as Fila[]) {
        const x = porClave.get(`${v.cliente}/${v.incidencia}`);
        if (x && x.estaFacturado === true) {
          await srv.from("conta_cegid_incidencia").update({ estado: "facturada", ano_factura: x.anoFactura ?? null, serie_factura: x.serieFactura ?? null, numero_factura: x.numeroFactura ?? null }).eq("id", v.id);
          facturadas++;
        }
      }
      const incidencias = filas.map((x) => ({ cliente: Number(x.cliente), incidencia: Number(x.incidencia), concepto: (x.concepto as string | null) ?? null, titulo: (x.titulo as string | null) ?? null,
        texto: (x.textoConcepto as string | null) ?? null, importe: x.importe == null ? null : Number(x.importe), total: x.total == null ? null : Number(x.total),
        facturada: x.estaFacturado === true, serieFactura: (x.serieFactura as string | null) ?? null, numeroFactura: x.numeroFactura == null ? null : Number(x.numeroFactura) }));
      return json({ ok: true, incidencias, facturadas, frase: `Leídas de Cegid ${incidencias.length} ${incidencias.length === 1 ? "incidencia" : "incidencias"} de ${mes}${facturadas ? `; ${facturadas} de las de Sumied ya están facturadas` : ""}. No se ha escrito nada en Cegid.` });
    }

    if (accion === "banco_leer" || accion === "mandar_banco") {
      const cobros = await cargarBanco(srv, companyId, co.account_id, mes);
      if (accion === "banco_leer") {
        const facturados = await mesesFacturados(api, cobros);
        return json({ ok: true, cobros, facturados, frase: `Leídos ${cobros.length} cobros del banco y con tarjeta de ${mes}, y las facturas en Cegid de ${Object.keys(facturados).length} clientes. No se ha escrito nada en Cegid.` });
      }
      const clave = typeof b.clave === "string" ? b.clave : "";
      const c = cobros.find((x) => x.clave === clave);
      if (!c) return json({ error: "Ese cobro no es de este mes ni de esta empresa." }, 404);
      // Las facturas de Cegid, ahora: un recibo de un mes ya facturado no sale nunca (regla 1).
      const facturados = await mesesFacturados(api, [c]);
      const { data: vv } = await srv.from("conta_cegid_incidencia").select("gc_cobro_id").eq("company_id", companyId).in("estado", ["mandando", "mandada", "facturada"]);
      const vivas = new Set(((vv ?? []) as Fila[]).map((x) => String(x.gc_cobro_id)));
      const p = planCobro(mes, c, (cli, m) => (facturados[String(cli)] ?? []).includes(m), vivas, tabla);
      if (p.estado !== "listo" || p.cliente == null) return json({ error: `No se manda: ${p.porque || p.estado}`, estado: p.estado }, 409);
      // A09 · En una empresa con retención, el plan ya lleva la de cada concepto (baseConRetencion, como GoCardless) o la de cada
      // línea partida como Cegid; la incidencia la manda con «llevaRetencion» (cuerpoIncidencia).
      const cliente = p.cliente;
      // R23m · Una línea de otra serie (Contasimple, la 3) solo con «Facturar con Sumied» encendido: entonces Cegid ya no
      // factura por vueltas (la 1 antes que la 3) y cada serie la emite Sumied con su numeración. Si no, lo del banco va en la 1.
      const otra = p.lineas.find((l) => l.concepto.serie !== "1");
      if (otra) {
        const { data: aj } = await srv.from("conta_gestoria_ajustes").select("factura_sumied_desde").eq("company_id", companyId).maybeSingle();
        const desde = aj?.factura_sumied_desde ? String(aj.factura_sumied_desde) : null;
        if (!desde || desde > `${mes}-31`) {
          return json({ error: `El concepto ${otra.concepto.codigo} es de la serie ${otra.concepto.serie}: sin «Facturar con Sumied», lo del banco va en la serie 1. Míralo.` }, 409);
        }
      }
      const f = await fichaAhora(api, cliente);
      if (!f.existe) return json({ error: `El cliente ${cliente} no existe en la facturación de Cegid.` }, 409);
      if (f.cuotas > 0) {
        const { data: rv, error: e5 } = await srv.from("conta_cegid_cuota_revisada").select("cliente").eq("company_id", companyId).eq("cliente", cliente).maybeSingle();
        if (e5) return json({ error: `no se ha podido leer qué clientes de Cegid tienen ya el Facturar hasta: ${e5.message}` }, 500);
        if (!rv) return json({ error: `No se manda nada al cliente ${cliente}. ${FRASE_CUOTA_SIN_HASTA}`, cuota_sin_hasta: true }, 409);
      }
      let hechas = 0, totalCent = 0;
      for (const l of p.lineas) {
        const { data: fila, error: e3 } = await srv.from("conta_cegid_incidencia").insert({
          company_id: companyId, account_id: co.account_id, gc_cobro_id: l.clave, mes, cliente, concepto: l.concepto.codigo, serie: l.concepto.serie, texto: l.texto,
          // R21t · El «Texto en la factura» de un recibo con su concepto elegido.
          ...(l.textoFactura ? { texto_factura: l.textoFactura } : {}),
          // A32 · Desde diciembre de 2026, apuntada solo en Sumied: viva («mandada») y sin ir a Cegid.
          base: l.baseCent / 100, total: l.totalCent / 100, estado: sinCegid ? "mandada" : "mandando", solo_sumied: sinCegid, mandada_por: quien, movement_id: c.movementId, origen_clave: c.clave, parte: l.parte,
          // A09 · Una línea partida como Cegid: su cantidad, su precio y su retención (la revisión y la emisión los usan).
          ...(l.precio != null ? { cantidad: l.cantidad ?? 1, precio: l.precio, retencion_cent: l.retencionCent ?? 0 } : {}),
        }).select("id").single();
        if (e3) {
          if (String(e3.code) === "23505") continue; // ya mandado: nada sale dos veces.
          return json({ error: `no se ha podido apuntar la incidencia: ${e3.message}` }, 500);
        }
        if (sinCegid) { hechas++; totalCent += l.totalCent; continue; }
        try {
          const r = await api.crearIncidencia(cuerpoIncidencia(cliente, l, mes));
          await srv.from("conta_cegid_incidencia").update({ incidencia: r.incidencia, estado: "mandada" }).eq("id", fila.id);
          hechas++; totalCent += l.totalCent;
        } catch (e) {
          const m = e instanceof Error ? e.message : String(e);
          await srv.from("conta_cegid_incidencia").update({ estado: "fallo", motivo: m.slice(0, 300) }).eq("id", fila.id);
          return json({ error: `Mandadas ${hechas} de ${p.lineas.length} líneas de este cobro al cliente ${cliente}; paró: ${m}`, hechas }, 502);
        }
      }
      return json({ ok: true, hechas, frase: `${sinCegid ? "Apuntado en Sumied (no va a Cegid)" : "Mandado a Cegid"} el cliente ${cliente}: ${hechas} ${hechas === 1 ? "línea" : "líneas"}, ${eur(totalCent)}${p.porque ? `. ${p.porque.replace(/\.$/, "")}` : ""}.` });
    }

    if ((accion === "retirar" || accion === "volver_a_mandar") && sinCegid) {
      return json({ error: `Desde diciembre de 2026 los cobros no se mandan a Cegid: de ${mes} no hay nada que ${accion === "retirar" ? "retirar de" : "volver a mandar a"} Cegid.` }, 409);
    }
    if (accion === "retirar" || accion === "volver_a_mandar") return await retirarOVolver(accion, { srv, sb, api, companyId, accountId: co.account_id, mes, quien });
    // R23k · «Cambiar el cliente» de una factura y «Repartir un cobro entre dos clientes» (cambiar.ts).
    if (accion === "cambiar_cliente" || accion === "repartir") {
      const ctx = { srv, api, companyId, accountId: co.account_id, mes, quien, ficha: (k: number) => fichaAhora(api, k) };
      return accion === "cambiar_cliente" ? await cambiarCliente(ctx, b) : await repartir(ctx, b);
    }

    if (accion === "mandar") {
      const serie = b.serie === "3" ? "3" : b.serie === "1" ? "1" : "";
      if (!serie) return json({ error: "mandar necesita la serie de la vuelta (1 o 3)" }, 400);
      // A32 · Desde diciembre de 2026, Contasimple (serie 3) sale de GoCardless sin apuntarse aquí, como ya hacía.
      if (serie === "3" && sinCegid) return json({ error: "Desde diciembre de 2026, Contasimple (serie 3) se factura desde GoCardless: no se apunta aquí." }, 409);
      // La vuelta 3 (Contasimple), solo con todo lo de la vuelta 1 del mes ya facturado en la serie 1.
      if (serie === "3") {
        const { data: s1 } = await srv.from("conta_cegid_incidencia").select("estado, serie_factura").eq("company_id", companyId).eq("mes", mes).eq("serie", "1").in("estado", ["mandando", "mandada", "facturada"]);
        const xs = (s1 ?? []) as Fila[];
        const sinFacturar = xs.filter((x) => x.estado !== "facturada").length, otraSerie = xs.filter((x) => x.estado === "facturada" && String(x.serie_factura ?? "").trim() !== "1").length;
        if (!xs.length || sinFacturar || otraSerie) {
          return json({ error: !xs.length ? "Contasimple va después: primero se manda y se factura con la serie 1 todo lo demás."
            : sinFacturar ? `Contasimple va después: aún hay ${sinFacturar} líneas de la vuelta 1 sin facturar en Cegid (lee de Cegid después de facturar con la serie 1).`
            : `${otraSerie} líneas de la vuelta 1 se facturaron en otra serie que la 1: míralo en Cegid antes de mandar Contasimple.` }, 409);
        }
      }
      const cliente = Number(b.cliente);
      const ids = (Array.isArray(b.cobros) ? b.cobros : []).map(String).slice(0, 60);
      if (!Number.isInteger(cliente) || cliente <= 0 || !ids.length) return json({ error: "mandar necesita el cliente de Cegid y sus cobros" }, 400);
      // Los cobros, de la base: cobrados, del mes, con concepto aprobado y base que cuadra.
      const { data: cs, error: e1 } = await srv.from("conta_gc_cobro").select("gc_id, estado, fecha, importe, suscripcion_gc_id, mandato_gc_id, descripcion").eq("company_id", companyId).in("gc_id", ids);
      if (e1) return json({ error: `no se han podido leer los cobros: ${e1.message}` }, 500);
      const cobros = (cs ?? []) as Fila[];
      // A05 (Julio, 02/12) · Lo cobrado en el mes lleva factura del mes: un cobro de antes que GoCardless paga en una remesa
      // de este mes y no tiene factura también es de este mes (_conta_gc_cobros_de_antes, la misma regla que la relación).
      let deAntes = new Set<string>();
      if (cobros.some((x) => String(x.fecha).slice(0, 7) !== mes)) {
        const { data: da, error: eda } = await srv.rpc("_conta_gc_cobros_de_antes", { p_company: companyId, p_mes: `${mes}-01` });
        if (eda) return json({ error: `no se han podido leer los cobros de antes pagados en ${mes}: ${eda.message}` }, 500);
        deAntes = new Set(((da ?? []) as Fila[]).map((x) => String(x.gc_id)));
      }
      const subsIds = cobros.map((x) => x.suscripcion_gc_id).filter(Boolean);
      const { data: ss } = subsIds.length ? await srv.from("conta_gc_suscripcion").select("gc_id, nombre, gc_cliente_id").eq("company_id", companyId).in("gc_id", subsIds) : { data: [] };
      const sus = new Map(((ss ?? []) as Fila[]).map((x) => [String(x.gc_id), x]));
      // Respuesta 4 · Lo elegido por una persona (cobro suelto o suscripción fuera de la tabla) manda sobre la tabla.
      // R21t · Con su «Texto en la factura» (la 20261212T0506): lo que ve el cliente en la línea y lo que va a ERP10.
      const { data: el, error: eel } = await srv.from("conta_cegid_concepto_elegido").select("que, gc_id, concepto, texto_factura").eq("company_id", companyId)
        .in("gc_id", [...ids, ...subsIds.map(String)]);
      if (eel) return json({ error: `no se ha podido leer el concepto elegido: ${eel.message}` }, 500);
      const elegido = new Map(((el ?? []) as Fila[]).map((x) => [`${x.que}:${x.gc_id}`, String(x.concepto)]));
      const textoElegido = new Map(((el ?? []) as Fila[]).filter((x) => String(x.texto_factura ?? "").trim()).map((x) => [`${x.que}:${x.gc_id}`, String(x.texto_factura).trim()]));
      // Un cobro suelto no tiene suscripción: su cliente sale de su mandato.
      const mandIds = cobros.filter((x) => !x.suscripcion_gc_id && x.mandato_gc_id).map((x) => String(x.mandato_gc_id));
      const { data: mm } = mandIds.length ? await srv.from("conta_gc_mandato").select("gc_id, gc_cliente_id").eq("company_id", companyId).in("gc_id", mandIds) : { data: [] };
      const clienteDeMandato = new Map(((mm ?? []) as Fila[]).map((x) => [String(x.gc_id), String(x.gc_cliente_id ?? "")]));
      // A01 · Con retención, en 2026: la de la última factura de 2026 de este cliente y concepto (lo leído de su Cegid).
      let retAntes: Retenciones2026 = new Map();
      if (tabla.retiene && mes.startsWith("2026-")) {
        const { data: fs, error: ef } = await srv.from("conta_cegid_factura").select("ejercicio, serie, codigo, cliente, fecha_cegid, lineas").eq("company_id", companyId).eq("ejercicio", 2026).eq("cliente", Number(b.cliente));
        if (ef) return json({ error: `no se han podido leer sus facturas de 2026: ${ef.message}` }, 500);
        retAntes = retencionesDe2026(((fs ?? []) as Fila[]).map((x) => ({ ejercicio: Number(x.ejercicio), serie: String(x.serie ?? ""), codigo: Number(x.codigo), cliente: Number(x.cliente), fecha_cegid: x.fecha_cegid == null ? null : Number(x.fecha_cegid), lineas: (x.lineas as Fila[] | null) ?? [] })));
      }
      // A07 · «Está bien así, facturar»: la retención que aceptó una persona, cobro a cobro.
      let aceptadas: Aceptadas = new Map();
      if (tabla.retiene) {
        const { data: ac, error: eac } = await srv.from("conta_cegid_retencion_aceptada").select("gc_id, con_retencion, base_cent").eq("company_id", companyId).in("gc_id", ids);
        if (eac) return json({ error: `no se ha podido leer la retención aceptada: ${eac.message}` }, 500);
        aceptadas = new Map(((ac ?? []) as Fila[]).map((x) => [String(x.gc_id), { con: x.con_retencion === true, baseCent: Number(x.base_cent) }]));
      }
      const lineas: LineaIncidencia[] = [], malos: string[] = [];
      const gcClientes = new Set<string>();
      for (const id of ids) {
        const x = cobros.find((y) => y.gc_id === id);
        if (!x) { malos.push(`${id}: no es de esta empresa`); continue; }
        if (!(COBRADO_GC as readonly string[]).includes(String(x.estado))) { malos.push(`${id}: no está cobrado («${x.estado}»)`); continue; }
        if (String(x.fecha).slice(0, 7) !== mes && !deAntes.has(id)) { malos.push(`${id}: no es de ${mes} (ni un cobro de antes pagado en una remesa de ${mes} sin factura)`); continue; }
        const s = sus.get(String(x.suscripcion_gc_id ?? ""));
        const elegidoAqui = s ? elegido.get(`suscripcion:${s.gc_id}`) : elegido.get(`cobro:${id}`);
        const textoFactura = elegidoAqui ? (s ? textoElegido.get(`suscripcion:${s.gc_id}`) : textoElegido.get(`cobro:${id}`)) ?? null : null;
        const concepto = elegidoAqui ? conceptoDeCodigo(elegidoAqui, tabla) : conceptoAprobado((s?.nombre as string | null) ?? null, tabla);
        if (!concepto) { malos.push(`${id}: su concepto no está en la tabla aprobada ni elegido`); continue; }
        const texto = String((s ? s.nombre : x.descripcion) ?? "").replace(/\s+/g, " ").trim();
        if (!texto) { malos.push(`${id}: falta el texto del cobro (vuelve a leer GoCardless)`); continue; }
        // A01 · La base: con retención (persona física), la decide lo cobrado; si no, al 21 % como siempre.
        const totalCent = Math.round(Number(x.importe) * 100), bb = cifrasDelCobro(totalCent, concepto, tabla);
        if (!bb.ok) { malos.push(tabla.retiene ? `${id}: ${bb.motivo}` : `${id}: ninguna base al 21 % da ${eur(totalCent)}`); continue; }
        const baseCent = bb.baseCent;
        // A07 · Con las líneas de ese mismo servicio (su base y su texto); «Está bien así, facturar» (conta_cegid_retencion_aceptada) la deja pasar.
        const con = bb.retencionCent > 0;
        const distinta = tabla.retiene && !aceptada(aceptadas, id, con, baseCent) ? retencionDistinta(retAntes, Number(b.cliente), concepto.codigo, con, mes, baseCent, texto) : null;
        if (distinta) { malos.push(`${id}: ${distinta.frase}`); continue; }
        if (concepto.serie !== serie) { malos.push(`${id}: es de la serie ${concepto.serie} y esta vuelta es la ${serie}`); continue; }
        const gcCliente = s?.gc_cliente_id ? String(s.gc_cliente_id) : clienteDeMandato.get(String(x.mandato_gc_id ?? "")) ?? "";
        if (gcCliente) gcClientes.add(gcCliente);
        lineas.push({ gcId: id, concepto, texto, ...(textoFactura ? { textoFactura } : {}), fecha: String(x.fecha), baseCent, totalCent, ...(bb.retencionCent ? { retencionCent: bb.retencionCent } : {}), ...conPrecio(bb) });
      }
      if (!juntasDanLoCobrado(lineas)) malos.push(FRASE_JUNTAS_NO.replace(/\.$/, ""));
      if (malos.length) return json({ error: `No se manda nada de este cliente: ${malos.join("; ")}.` }, 409);
      // La ficha de Cegid, ahora: existe y tiene el mismo NIF que la ficha atada.
      const f = await fichaAhora(api, cliente);
      if (!f.existe) return json({ error: `El cliente ${cliente} no existe en la facturación de Cegid.` }, 409);
      // Respuesta 6 · Con cuotas fijas y sin estar entre los revisados (ya con «Facturar hasta»), nada.
      if (f.cuotas > 0) {
        const { data: rv, error: e5 } = await srv.from("conta_cegid_cuota_revisada").select("cliente").eq("company_id", companyId).eq("cliente", cliente).maybeSingle();
        if (e5) return json({ error: `no se ha podido leer qué clientes de Cegid tienen ya el Facturar hasta: ${e5.message}` }, 500);
        if (!rv) return json({ error: `No se manda nada al cliente ${cliente}. ${FRASE_CUOTA_SIN_HASTA}`, cuota_sin_hasta: true }, 409);
      }
      const { data: cc } = await srv.from("conta_cobro_cliente").select("party_id, codigo_cliente").eq("company_id", companyId).in("gc_cliente_id", [...gcClientes]);
      const atadaAMano = ((cc ?? []) as Fila[]).some((x) => Number(x.codigo_cliente) === cliente);
      const { data: en } = await srv.from("conta_gc_enlace").select("party_id").eq("company_id", companyId).eq("estado", "atado").in("gc_cliente_id", [...gcClientes]);
      const partes = [...new Set([...(cc ?? []), ...(en ?? [])].map((x: Fila) => String(x.party_id ?? "")).filter(Boolean))];
      const { data: ps } = partes.length ? await srv.from("party").select("tax_id").eq("account_id", co.account_id).in("id", partes) : { data: [] };
      const nifs = new Set(((ps ?? []) as Fila[]).map((x) => nifLimpio(x.tax_id)).filter(Boolean));
      if (!atadaAMano && !nifs.has(nifLimpio(f.nif))) return json({ error: `El cliente ${cliente} de Cegid tiene otro NIF que la ficha de estos cobros: no se manda.` }, 409);
      // Una a una: se apunta antes de mandarla y se cierra con su número o con su porqué.
      let hechas = 0, totalCent = 0;
      for (const l of lineas) {
        const { data: fila, error: e3 } = await srv.from("conta_cegid_incidencia").insert({
          company_id: companyId, account_id: co.account_id, gc_cobro_id: l.gcId, mes, cliente, concepto: l.concepto.codigo, serie: l.concepto.serie, texto: l.texto,
          // R21t · El «Texto en la factura» elegido con el concepto (sin él, no se escribe la columna: null).
          ...(l.textoFactura ? { texto_factura: l.textoFactura } : {}),
          // A32 · Desde diciembre de 2026, apuntada solo en Sumied: viva («mandada») y sin ir a Cegid.
          base: l.baseCent / 100, total: l.totalCent / 100, estado: sinCegid ? "mandada" : "mandando", solo_sumied: sinCegid, mandada_por: quien,
          // SBE1 · Un cobro sin base exacta, con su cantidad y su precio de 4 decimales (como las líneas partidas del banco, A09).
          ...(l.precio != null ? { cantidad: l.cantidad ?? 1, precio: l.precio, retencion_cent: l.retencionCent ?? 0 } : {}),
        }).select("id").single();
        if (e3) {
          if (String(e3.code) === "23505") continue; // ya mandado: nada sale dos veces.
          return json({ error: `no se ha podido apuntar la incidencia: ${e3.message}` }, 500);
        }
        if (sinCegid) { hechas++; totalCent += l.totalCent; continue; }
        try {
          const r = await api.crearIncidencia(cuerpoIncidencia(cliente, l, mes));
          await srv.from("conta_cegid_incidencia").update({ incidencia: r.incidencia, estado: "mandada" }).eq("id", fila.id);
          hechas++; totalCent += l.totalCent;
        } catch (e) {
          const m = e instanceof Error ? e.message : String(e);
          await srv.from("conta_cegid_incidencia").update({ estado: "fallo", motivo: m.slice(0, 300) }).eq("id", fila.id);
          return json({ error: `Mandadas ${hechas} de ${lineas.length} del cliente ${cliente}; paró: ${m}`, hechas }, 502);
        }
      }
      const ya = lineas.length - hechas;
      return json({ ok: true, hechas, frase: `${sinCegid ? "Apuntado en Sumied (no va a Cegid)" : "Mandado a Cegid"} el cliente ${cliente}: ${hechas} ${hechas === 1 ? "cobro" : "cobros"}, ${eur(totalCent)}${ya ? ` (${ya} ya estaban ${sinCegid ? "apuntados" : "mandados"})` : ""}.` });
    }

    // deshacer: las mandadas y aún no facturadas, fuera de Cegid.
    let q = srv.from("conta_cegid_incidencia").select("id, cliente, incidencia, gc_cobro_id, solo_sumied").eq("company_id", companyId).eq("mes", mes).eq("estado", "mandada").is("retirada_at", null);
    if (b.cliente != null) q = q.eq("cliente", Number(b.cliente));
    const { data: vivas, error: e4 } = await q;
    if (e4) return json({ error: `no se ha podido leer lo mandado: ${e4.message}` }, 500);
    let borradas = 0, facturadas = 0, quitadas = 0;
    // A32 · Las apuntadas solo en Sumied: se quitan sin tocar Cegid; las que ya están en una factura emitida, no (la base lo impide).
    const solo = ((vivas ?? []) as Fila[]).filter((v) => v.solo_sumied === true);
    if (solo.length) {
      const { data: cf, error: e5 } = await srv.from("conta_gc_cobro_factura").select("gc_id").eq("company_id", companyId).in("gc_id", solo.map((v) => String(v.gc_cobro_id)));
      if (e5) return json({ error: `no se ha podido leer qué cobros ya tienen factura: ${e5.message}` }, 500);
      const conFactura = new Set(((cf ?? []) as Fila[]).map((x) => String(x.gc_id)));
      for (const v of solo) {
        if (conFactura.has(String(v.gc_cobro_id))) { facturadas++; continue; }
        const { error: e6 } = await srv.from("conta_cegid_incidencia").update({ estado: "deshecha", deshecha_at: new Date().toISOString(), deshecha_por: quien }).eq("id", v.id);
        if (e6) return json({ error: `Quitadas ${quitadas} líneas de Sumied; paró: ${e6.message}` }, 500);
        quitadas++;
      }
    }
    for (const v of ((vivas ?? []) as Fila[]).filter((x) => x.solo_sumied !== true)) {
      const inc = await api.leerIncidencia(Number(v.cliente), Number(v.incidencia));
      if (inc && inc.estaFacturado === true) {
        await srv.from("conta_cegid_incidencia").update({ estado: "facturada", ano_factura: inc.anoFactura ?? null, serie_factura: inc.serieFactura ?? null, numero_factura: inc.numeroFactura ?? null }).eq("id", v.id);
        facturadas++; continue;
      }
      if (inc) await api.borrarIncidencia(Number(v.cliente), Number(v.incidencia));
      await srv.from("conta_cegid_incidencia").update({ estado: "deshecha", deshecha_at: new Date().toISOString(), deshecha_por: quien }).eq("id", v.id);
      borradas++;
    }
    return json({ ok: true, borradas, facturadas, quitadas, frase: `Deshecho: ${[borradas || !quitadas ? `${borradas} ${borradas === 1 ? "incidencia borrada" : "incidencias borradas"} en Cegid` : "", quitadas ? `${quitadas} ${quitadas === 1 ? "línea quitada" : "líneas quitadas"} de Sumied` : ""].filter(Boolean).join(" y ")}${facturadas ? `; ${facturadas} ya estaban facturadas y no se tocan` : ""}.` });
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    return json({ error: m }, e instanceof FalloDiezRec ? 502 : 500);
  }
});
