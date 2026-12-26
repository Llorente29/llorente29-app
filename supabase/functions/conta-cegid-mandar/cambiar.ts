// supabase/functions/conta-cegid-mandar/cambiar.ts
//
// R23k (30/11) · Lo último para emitir noviembre de QBO: dos cosas que hace una persona desde «Revisar las facturas».
//
//   · «cambiar_cliente» { mes, serie, de, a }: la factura del cliente «de» pasa entera al cliente «a». Cada línea es la
//     MISMA fila (el mismo cobro, concepto, texto y base): en Cegid se borra la incidencia de «de» y se crea la de «a»;
//     si la línea ya está retirada de Cegid (el mes lo emite Sumied), solo cambia el cliente en Sumied. Las correcciones y
//     los suplidos de esas líneas se van con ellas; la revisión de las dos facturas y el visto bueno de QBO dejan de
//     valer (hay que volver a mirarlas). Es «deshacer del cliente de antes + mandar al de ahora», línea a línea y
//     comprobado todo ANTES de tocar Cegid.
//   · «repartir» { mes, clave, a, cent }: un cobro que es de dos clientes (por ejemplo dos hermanas con una sola cuenta):
//     su línea se queda en su factura con lo que no va a «a», y lo de «a» va a la factura de «a» en una línea nueva cuya
//     clave es la del cobro con «:reparto» detrás (la relación del mes la cuenta con su cobro). Lo que se queda y lo que
//     se va suman lo cobrado al céntimo, y cada parte lleva su base al 21 %.
//
// Las dos, antes de tocar nada: que no se haya emitido nada del mes ni de esos clientes, que el cliente nuevo exista en
// Cegid con el mismo NIF que su ficha de Sumied (y con su código), que no tenga cuotas fijas sin «Facturar hasta», y que
// ninguna línea esté ya facturada en Cegid. Si algo para a medias, se dice y se vuelve a pulsar: sigue donde se quedó
// (las líneas a medias quedan «mandando», sin número, y no se emiten hasta acabar).
//
// A32 (Julio, 06/12, decisión 3) · Desde diciembre de 2026 (mesSinCegid), las dos se permiten en los cobros aún SIN factura aunque
// el mes ya tenga facturas emitidas y aunque el cliente ya tenga factura ese mes: «Cambiar el cliente» lleva al nuevo solo las
// líneas sin factura (las facturadas se quedan donde están), y «Repartir» no parte una línea ya facturada. Lo ya facturado sigue
// intocable: la base lo impide (conta_cegid_incidencia_ya_facturada y _conta_qbo_partir_linea). Una línea apuntada solo en Sumied
// (solo_sumied, la 20261212T0105) cambia solo en Sumied, como una retirada: no está en Cegid. Noviembre y antes, como estaban.

import { conceptoDeCodigo, cuerpoIncidencia, FRASE_CUOTA_SIN_HASTA, lineaDeFila, mesSinCegid, retencionDeLinea, TABLA_QBO, tablaDeEmpresa, type LineaIncidencia, type TablaConceptos } from "../_shared/cegidMandar.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { repartoDeLinea, SUFIJO_REPARTO } from "../_shared/repartoCobro.ts";

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any;
type Fila = Record<string, unknown>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const eur = (c: number) => `${new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100)} €`;
const cent = (n: unknown) => Math.round(Number(n) * 100);
const nifLimpio = (n: unknown) => String(n ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/^ES(?=[0-9A-Z]{9}$)/, "");
const VIVAS = ["mandando", "mandada", "facturada"];
/** A32 · La línea está en Cegid (con su incidencia): ni retirada ni apuntada solo en Sumied. */
const enCegidLaLinea = (f: Fila) => f.retirada_at == null && f.solo_sumied !== true;

/** A32 · De estas claves (cobros de líneas), las que ya están en una factura emitida (conta_gc_cobro_factura). */
async function conFactura(c: ContextoCambio, claves: string[]): Promise<Set<string>> {
  if (!claves.length) return new Set();
  const { data, error } = await c.srv.from("conta_gc_cobro_factura").select("gc_id").eq("company_id", c.companyId).in("gc_id", claves);
  if (error) throw new Error(`no se ha podido leer qué cobros ya tienen factura: ${error.message}`);
  return new Set(((data ?? []) as Fila[]).map((x) => String(x.gc_id)));
}

/** Lo que usa de Cegid (el cliente de _shared/diezRec.ts). */
export interface ApiCegid {
  leerIncidencia(cliente: number, incidencia: number): Promise<Fila | null>;
  borrarIncidencia(cliente: number, incidencia: number): Promise<boolean>;
  crearIncidencia(cuerpo: Fila): Promise<{ incidencia: number }>;
  modificarIncidencia(cuerpo: Fila): Promise<Fila>;
}
export interface ContextoCambio {
  srv: Srv; api: ApiCegid; companyId: string; accountId: string; mes: string; quien: string
  /** La ficha de Cegid de un cliente, leída ahora (index.ts, fichaAhora). */
  ficha: (codigo: number) => Promise<{ existe: boolean; nif: string | null; cuotas: number }>
}

// A01 · Con la tabla de la empresa; en una persona física, la línea lleva su retención (la de su base y su total). A09 · Una
// línea partida como Cegid (con su precio guardado), con su cantidad, su precio y su retención (lineaDeFila): no se le cambia
// la base (repartir() no la parte).
function lineaDe(f: Fila, base: number, total: number, gcId = String(f.gc_cobro_id), tabla: TablaConceptos = TABLA_QBO): LineaIncidencia | null {
  if (f.precio != null) return lineaDeFila(f, tabla, gcId);
  const concepto = conceptoDeCodigo(String(f.concepto ?? ""), tabla);
  const texto = String(f.texto ?? "").trim();
  if (!concepto || !texto || !(base > 0)) return null;
  const ret = tabla.retiene ? retencionDeLinea(base, total) : 0;
  return { gcId, concepto, texto, fecha: "", baseCent: base, totalCent: total, ...(ret ? { retencionCent: ret } : {}) };
}

/** Lo común de las dos: el mes sin emitir, los clientes sin emitir y el cliente nuevo bien en Cegid y en Sumied. */
async function comprobar(c: ContextoCambio, serie: string, clientes: number[], a: number): Promise<string | null> {
  // A32 · Desde diciembre de 2026, un mes con facturas o un cliente ya facturado no lo impiden: lo que no se toca es lo facturado
  // (cambiarCliente y repartir lo dejan fuera, y la base lo impide).
  if (!mesSinCegid(c.mes)) {
    const no = await yaEmitido(c, serie, clientes);
    if (no) return no;
  }
  return await clienteNuevoBien(c, a);
}

/** Hasta noviembre: con algo emitido del mes o de esos clientes, nada se cambia. */
async function yaEmitido(c: ContextoCambio, serie: string, clientes: number[]): Promise<string | null> {
  const { data: m, error: e0 } = await c.srv.from("conta_factura_sumied_mes").select("emitida_at").eq("company_id", c.companyId).eq("mes", c.mes).maybeSingle();
  if (e0) return `no se ha podido leer el mes: ${e0.message}`;
  if (m?.emitida_at) return `Sumied ya ha emitido facturas de ${c.mes}: ya no se cambia nada de este mes.`;
  for (const k of clientes) {
    // A32 · Con la clave nueva (la factura) un cliente puede tener varias del mes: se mira si tiene alguna (no «una sola»).
    const { data: em, error: e1 } = await c.srv.from("conta_factura_sumied_emitida").select("cliente").eq("company_id", c.companyId).eq("mes", c.mes).eq("serie", serie).eq("cliente", k).limit(1);
    if (e1) return `no se ha podido leer si el cliente ${k} ya tiene factura: ${e1.message}`;
    if ((em ?? []).length) return `El cliente ${k} ya tiene factura emitida de ${c.mes}: no se cambia.`;
  }
  return null;
}

/** El cliente nuevo, bien en Sumied y en Cegid (leído ahora). */
async function clienteNuevoBien(c: ContextoCambio, a: number): Promise<string | null> {
  const { data: cc } = await c.srv.from("conta_cobro_cliente").select("party_id").eq("company_id", c.companyId).eq("codigo_cliente", a).maybeSingle();
  if (!cc) return `El cliente ${a} no tiene ficha en Sumied con ese código: ponle el código en su ficha («Atar al ${a}») y vuelve a probar.`;
  const { data: p } = await c.srv.from("party").select("tax_id").eq("id", cc.party_id).maybeSingle();
  const f = await c.ficha(a);
  if (!f.existe) return `El cliente ${a} no existe en la facturación de Cegid.`;
  if (!nifLimpio(p?.tax_id) || nifLimpio(p?.tax_id) !== nifLimpio(f.nif)) return `El cliente ${a} de Cegid tiene otro NIF que su ficha de Sumied: no se cambia hasta aclararlo.`;
  if (f.cuotas > 0) {
    const { data: rv } = await c.srv.from("conta_cegid_cuota_revisada").select("cliente").eq("company_id", c.companyId).eq("cliente", a).maybeSingle();
    if (!rv) return `No se cambia nada al cliente ${a}. ${FRASE_CUOTA_SIN_HASTA}`;
  }
  return null;
}

/** Crea en Cegid las líneas a medias («mandando», sin número, sin retirar) de esos clientes; devuelve cuántas o lanza. */
async function acabarAMedias(c: ContextoCambio, serie: string, clientes: number[]): Promise<number> {
  const { data } = await c.srv.from("conta_cegid_incidencia").select("id, gc_cobro_id, cliente, concepto, texto, base, total, incidencia, retirada_at, estado, serie, cantidad, precio, retencion_cent")
    .eq("company_id", c.companyId).eq("mes", c.mes).eq("serie", serie).eq("estado", "mandando");
  let n = 0;
  for (const f of ((data ?? []) as Fila[]).filter((x) => clientes.includes(Number(x.cliente)) && x.incidencia == null && x.retirada_at == null)) {
    const l = lineaDe(f, cent(f.base), cent(f.total), undefined, tablaDeEmpresa(c.companyId));
    if (!l) throw new Error(`la línea ${f.gc_cobro_id} no tiene concepto, texto o base`);
    const r = await c.api.crearIncidencia(cuerpoIncidencia(Number(f.cliente), l, c.mes));
    const { error } = await c.srv.from("conta_cegid_incidencia").update({ incidencia: r.incidencia, estado: "mandada" }).eq("id", f.id);
    if (error) throw new Error(`no se ha podido apuntar el número de Cegid de la línea ${f.gc_cobro_id}: ${error.message}`);
    n++;
  }
  return n;
}

async function apuntar(c: ContextoCambio, x: { serie: string; tipo: "cambiar" | "repartir"; de: number; a: number; claves: string[]; cent: number }): Promise<string | null> {
  const { error } = await c.srv.rpc("_conta_qbo_cambio_apuntar", { p_company: c.companyId, p_mes: c.mes, p_serie: x.serie, p_tipo: x.tipo, p_de: x.de, p_a: x.a,
    p_claves: x.claves, p_cent: x.cent, p_quien: c.quien });
  return error ? error.message : null;
}

export async function cambiarCliente(c: ContextoCambio, b: Fila): Promise<Response> {
  const serie = String(b.serie ?? "1"), de = Number(b.de), a = Number(b.a);
  if (!/^[0-9A-Z]{1,5}$/.test(serie) || !Number.isInteger(de) || de <= 0 || !Number.isInteger(a) || a <= 0) return json({ error: "cambiar_cliente necesita la serie, el cliente de antes (de) y el nuevo (a)" }, 400);
  if (de === a) return json({ error: "El cliente nuevo es el mismo que el de ahora." }, 400);
  const no = await comprobar(c, serie, [de, a], a);
  if (no) return json({ error: no }, 409);

  const { data, error } = await c.srv.from("conta_cegid_incidencia").select("id, gc_cobro_id, cliente, incidencia, concepto, texto, base, total, estado, retirada_at, solo_sumied, cantidad, precio, retencion_cent")
    .eq("company_id", c.companyId).eq("mes", c.mes).eq("serie", serie).eq("cliente", de);
  if (error) return json({ error: `no se ha podido leer la factura del cliente ${de}: ${error.message}` }, 500);
  let filas = ((data ?? []) as Fila[]).filter((f) => VIVAS.includes(String(f.estado)));
  // A32 · Desde diciembre de 2026, solo lo que aún no tiene factura: lo facturado se queda con su factura.
  let facturadasYa = 0;
  if (mesSinCegid(c.mes)) {
    let ya: Set<string>;
    try { ya = await conFactura(c, filas.map((f) => String(f.gc_cobro_id))); } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 500); }
    facturadasYa = filas.filter((f) => ya.has(String(f.gc_cobro_id))).length;
    filas = filas.filter((f) => !ya.has(String(f.gc_cobro_id)));
    if (!filas.length && facturadasYa) return json({ error: `Todo lo del cliente ${de} en ${c.mes} ya está en una factura emitida: no se cambia. Para corregirla, se hace una rectificativa.` }, 409);
  }
  if (filas.some((f) => f.estado === "facturada")) return json({ error: `Alguna línea del cliente ${de} ya está facturada en Cegid: no se cambia.` }, 409);
  if (filas.some((f) => f.estado === "mandando")) return json({ error: `Alguna línea del cliente ${de} se está mandando a Cegid ahora mismo: espera y vuelve a probar.` }, 409);
  if (!filas.length) {
    // Sigue donde se quedó: las del cliente nuevo que quedaron a medias.
    try {
      const n = await acabarAMedias(c, serie, [a]);
      if (!n) return json({ error: `El cliente ${de} no tiene líneas en ${c.mes} que cambiar.` }, 409);
      return json({ ok: true, hechas: n, frase: `Acabado: ${n} ${n === 1 ? "línea" : "líneas"} que habían quedado a medias, ya en Cegid con el cliente ${a}.` });
    } catch (e) { return json({ error: `Paró al acabar lo que quedó a medias: ${e instanceof Error ? e.message : String(e)}. Vuelve a pulsar.` }, 502); }
  }
  const malas = filas.filter((f) => !lineaDe(f, cent(f.base), cent(f.total), undefined, tablaDeEmpresa(c.companyId)));
  if (malas.length) return json({ error: `${malas.length} líneas no tienen concepto, texto o base: no se cambia nada (${malas.slice(0, 5).map((f) => f.gc_cobro_id).join(", ")}).` }, 409);
  // Antes de tocar Cegid: ninguna facturada allí.
  const enCegid = filas.filter(enCegidLaLinea);
  const facturadas: string[] = [];
  const existe = new Map<string, boolean>();
  for (const f of enCegid) {
    const inc = await c.api.leerIncidencia(de, Number(f.incidencia));
    existe.set(String(f.id), !!inc);
    if (inc && inc.estaFacturado === true) facturadas.push(`${de}/${f.incidencia}`);
  }
  if (facturadas.length) return json({ error: `No se cambia nada: ${facturadas.join(", ")} ya está facturada en Cegid.` }, 409);

  let hechas = 0;
  const totalCent = filas.reduce((s, f) => s + cent(f.total), 0);
  for (const f of filas) {
    if (!enCegidLaLinea(f)) {
      const { error: e } = await c.srv.from("conta_cegid_incidencia").update({ cliente: a }).eq("id", f.id);
      if (e) return json({ error: `Cambiadas ${hechas} de ${filas.length} líneas; paró: ${e.message}. Vuelve a pulsar: sigue donde se quedó.`, hechas }, 500);
      hechas++; continue;
    }
    try {
      if (existe.get(String(f.id))) await c.api.borrarIncidencia(de, Number(f.incidencia));
      // Apuntada antes de mandarla: si Cegid falla, queda «mandando» sin número y el siguiente intento la acaba.
      const { error: e1 } = await c.srv.from("conta_cegid_incidencia").update({ cliente: a, incidencia: null, estado: "mandando" }).eq("id", f.id);
      if (e1) throw new Error(e1.message);
      const r = await c.api.crearIncidencia(cuerpoIncidencia(a, lineaDe(f, cent(f.base), cent(f.total), undefined, tablaDeEmpresa(c.companyId))!, c.mes));
      const { error: e2 } = await c.srv.from("conta_cegid_incidencia").update({ incidencia: r.incidencia, estado: "mandada" }).eq("id", f.id);
      if (e2) throw new Error(e2.message);
      hechas++;
    } catch (e) {
      return json({ error: `Cambiadas ${hechas} de ${filas.length} líneas; paró: ${e instanceof Error ? e.message : String(e)}. Vuelve a pulsar «Cambiar el cliente»: sigue donde se quedó.`, hechas }, 502);
    }
  }
  const malApunte = await apuntar(c, { serie, tipo: "cambiar", de, a, claves: filas.map((f) => String(f.gc_cobro_id)), cent: totalCent });
  if (malApunte) return json({ error: `Las ${hechas} líneas ya son del cliente ${a}, pero no se ha podido apuntar el cambio: ${malApunte}. Vuelve a pulsar.` }, 500);
  return json({ ok: true, hechas, frase: `Hecho: ${facturadasYa ? "lo que aún no tenía factura" : "la factura"} de ${eur(totalCent)} (${hechas} ${hechas === 1 ? "línea" : "líneas"}) es ahora del cliente ${a}${enCegid.length ? "; en Cegid se quitó la del cliente de antes y se mandó la del nuevo" : ""}${facturadasYa ? `; ${facturadasYa === 1 ? "1 línea ya facturada se queda" : `${facturadasYa} líneas ya facturadas se quedan`} con su factura` : ""}. Vuelve a mirarla.` });
}

export async function repartir(c: ContextoCambio, b: Fila): Promise<Response> {
  const clave = String(b.clave ?? ""), a = Number(b.a), otraCent = Number(b.cent);
  if (!clave || clave.endsWith(SUFIJO_REPARTO) || !Number.isInteger(a) || a <= 0) return json({ error: "repartir necesita la línea (clave), el otro cliente (a) y cuánto va a él (cent)" }, 400);
  const { data: f, error } = await c.srv.from("conta_cegid_incidencia").select("id, gc_cobro_id, cliente, incidencia, concepto, texto, base, total, estado, retirada_at, solo_sumied, serie, precio")
    .eq("company_id", c.companyId).eq("mes", c.mes).eq("gc_cobro_id", clave).in("estado", VIVAS).maybeSingle();
  if (error) return json({ error: `no se ha podido leer la línea: ${error.message}` }, 500);
  if (!f) return json({ error: "Esa línea no está entre lo mandado de este mes." }, 404);
  const de = Number(f.cliente), serie = String(f.serie);
  if (de === a) return json({ error: "El otro cliente es el mismo que el de esta factura." }, 400);
  if (f.estado === "facturada") return json({ error: "Esa línea ya está facturada en Cegid: no se reparte." }, 409);
  // A32 · Lo ya facturado por Sumied no se reparte (la base también lo impide). El cliente puede tener otras facturas del mes.
  try {
    if ((await conFactura(c, [clave])).size) return json({ error: "Esa línea ya está en una factura emitida: no se reparte. Para corregirla, se hace una rectificativa." }, 409);
  } catch (e) { return json({ error: e instanceof Error ? e.message : String(e) }, 500); }
  // A09 · Una línea partida como Cegid (cantidad × precio con 4 decimales) no se parte entre dos clientes: sus cifras son las de su factura.
  if (f.precio != null) return json({ error: `Esa línea va con su cantidad y su precio, como en Cegid: no se reparte entre dos clientes.${/^(mov|tpv):/.test(clave) ? " Cambia el reparto del cobro en «Resolver lo pendiente»." : ""}` }, 409);
  const no = await comprobar(c, serie, [de, a], a);
  if (no) return json({ error: no }, 409);

  const { data: ya } = await c.srv.from("conta_cegid_incidencia").select("id, cliente, base, total, estado, incidencia, retirada_at")
    .eq("company_id", c.companyId).eq("mes", c.mes).eq("gc_cobro_id", clave + SUFIJO_REPARTO).in("estado", VIVAS).maybeSingle();
  let queda: { cent: number; base: number };
  if (ya) {
    // Ya repartida: solo se sigue si es lo mismo (a medias en Cegid).
    if (Number(ya.cliente) !== a || cent(ya.total) !== otraCent) return json({ error: `Este cobro ya está repartido con el cliente ${ya.cliente} (${eur(cent(ya.total))}).` }, 409);
    queda = { cent: cent(f.total), base: cent(f.base) };
  } else {
    const r = repartoDeLinea(cent(f.total), cent(f.base), otraCent);
    if (!r.ok) return json({ error: r.porque }, 409);
    if (enCegidLaLinea(f)) {
      const inc = await c.api.leerIncidencia(de, Number(f.incidencia));
      if (inc && inc.estaFacturado === true) return json({ error: `La línea ${de}/${f.incidencia} ya está facturada en Cegid: no se reparte.` }, 409);
    }
    const { error: e } = await c.srv.rpc("_conta_qbo_partir_linea", { p_id: f.id, p_cent_queda: r.queda.cent, p_base_queda: r.queda.base, p_a: a,
      p_cent_otra: r.otra.cent, p_base_otra: r.otra.base, p_quien: c.quien });
    if (e) return json({ error: e.message }, 409);
    queda = r.queda;
  }
  try {
    if (enCegidLaLinea(f)) {
      // En Cegid: la suya, con lo que se queda (cambiar la misma incidencia); la del otro, nueva.
      const l = lineaDe(f, queda.base, queda.cent);
      if (!l) throw new Error("la línea no tiene concepto, texto o base");
      await c.api.modificarIncidencia({ ...cuerpoIncidencia(de, l, c.mes), incidencia: Number(f.incidencia) });
      await acabarAMedias(c, serie, [a]);
    }
  } catch (e) {
    return json({ error: `Repartido en Sumied, pero Cegid paró: ${e instanceof Error ? e.message : String(e)}. Vuelve a pulsar «Repartir»: sigue donde se quedó.` }, 502);
  }
  if (!ya) {
    const malApunte = await apuntar(c, { serie, tipo: "repartir", de, a, claves: [clave, clave + SUFIJO_REPARTO], cent: otraCent });
    if (malApunte) return json({ error: `Repartido, pero no se ha podido apuntar: ${malApunte}.` }, 500);
  }
  return json({ ok: true, frase: `Repartido: ${eur(queda.cent)} se quedan en la factura del cliente ${de} y ${eur(otraCent)} van a la del cliente ${a}. Vuelve a mirar las dos.` });
}
