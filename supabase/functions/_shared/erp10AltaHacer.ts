// supabase/functions/_shared/erp10AltaHacer.ts
//
// ALT7c1 (19/12) · El CUERPO de «dar de alta un autónomo desde ERP10» (antes dentro de conta-erp10-alta/index.ts), sacado a un módulo
// para que lo usen la edge de día (conta-erp10-alta, con la sesión de quien llama) y, en ALT7c2, la edge de la noche (alta en bloque,
// con service_role y el pase de conta_alta_bloque_traer). SOLO SE HA MOVIDO: las mismas lecturas, las mismas llamadas y las mismas
// respuestas. Lo único que cambia de manos son tres cosas del contexto: la escritura de las traídas (rpcTraer), la lectura de las
// actividades (leerActividades) y los pasos ya hechos (pasos), que se saltan.
// Solo GET a ERP10 (el cliente que llega es clienteErp10Alta). En el registro, solo recuentos.

import { cuantasNoEntran, traerPorLotes } from "./erp10TraerLotes.ts";
import { cifDeParametros, codigoLimpio, nifLimpio, type ClienteErp10 } from "./erp10Cliente.ts";
import { enGrupos } from "./erp10Despacho.ts";
import { proponerAlta, todasDeBaja, type CodigoPostal, type EntradaAlta, type Propuesta } from "./erp10Alta.ts";
import { fraseAlta, resumenDeLoLeido } from "./erp10AltaLeer.ts";
import { ingresosParaLaBase, RUTAS_TRAER_INGRESOS } from "./erp10IngresosTraer.ts";
import { bienesParaLaBase, filasDeBienes, RUTA_TRAER_BIENES } from "./erp10BienesTraer.ts";
import { atarActividades, clavesRepetidas, TEXTO_REPETIDAS, paraLaBase, RUTAS_TRAER_ESTIMACION, rutaDelEjercicio, type ActividadSumied } from "./erp10EstimacionTraer.ts";

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Srv = any;
export type Fila = Record<string, unknown>;

/** COM1 · `no_entran` y `avisos`: lo que se leyó de ERP10 y no entró, y por qué (los avisos de la base: el n.º de ERP10, sin nombres ni NIF). */
export type PasoHecho = { ok: boolean; n: number; sqlstate?: string; http?: number; no_entran?: number; avisos?: string[] };
/** COM1 · Los avisos que se guardan con el paso (los demás salen al traer). */
const AVISOS_GUARDADOS = 40;
export type NombrePaso = "alta" | "recibidas" | "ingresos" | "bienes";
export type FuncionTraer = "traer_erp10" | "traer_erp10_ingresos" | "importar_empresa_erp10_bienes";
export type RespuestaRpc = { data: unknown; error: { message: string; code?: string } | null };

/** Lo que cambia entre el día y la noche. */
export type ContextoAlta = {
  srv: Srv;
  cliente: ClienteErp10;
  /** El día: sb.rpc(nombre real). La noche: srv.rpc('conta_alta_bloque_traer', { p_item, p_funcion, p_args }). */
  rpcTraer: (fn: FuncionTraer, args: Fila) => Promise<RespuestaRpc>;
  /** Las actividades de la empresa nueva (company_activity): el día con la sesión, la noche con service_role. */
  leerActividades: (company: string) => Promise<{ data: unknown; error: { message: string } | null }>;
  quien: string;
  quienNombre: string | null;
  topeLecturaMs: number;
  /** Pasos ya hechos (la noche retoma): se saltan. Con `alta` hecho hace falta `companyId`. */
  pasos: Partial<Record<NombrePaso, PasoHecho>>;
  companyId?: string | null;
  /** ALT7c2 · La noche: el ítem del lote. Va dentro de `elegido` a ALT2, que deja la salida apagada y «en prueba» por este ítem. El día no lo pone. */
  enPruebaItem?: string | null;
};

export type PedidoAlta = {
  despacho: string;
  codigo: string;
  accion: "ver" | "dar_de_alta";
  regimen?: string;
  atarEmpresa?: string;
  territorio?: unknown;
  modelos?: unknown;
};

export type ResultadoAlta = {
  company_id: string | null;
  pasos: Record<NombrePaso, PasoHecho>;
  freno?: number;
  frenosPropuesta: string[];
  avisos: string[];
};

/** `body` y `status` son EXACTAMENTE lo que contestaba la edge de día; `resultado` es la forma fija para la noche. */
export type SalidaAlta = { status: number; body: Fila; resultado: ResultadoAlta };

class SaltadoPaso extends Error {}
const falla = (e: { message: string; code?: string }) => Object.assign(new Error(e.message), { sqlstate: e.code });
const fallaDe = (x: unknown): PasoHecho => {
  const o = x as { sqlstate?: string; http?: number; status?: number };
  return { ok: false, n: 0, ...(o?.sqlstate ? { sqlstate: o.sqlstate } : {}), ...(o?.http ?? o?.status ? { http: (o.http ?? o.status) as number } : {}) };
};

export const ejercicioAbierto = () => Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date()).slice(0, 4));


/**
 * Una lista de ERP10 de varios ejercicios, con su filtro año a año; si ERP10 no lo admite (400), se lee UNA sola vez sin filtro y se
 * deja lo de esos años (así nunca se cuenta dos veces lo mismo).
 */
async function leerLista(c: ClienteErp10, ruta: string, ejs: number[]): Promise<Fila[]> {
  const r: Fila[] = [];
  try {
    for (const ej of ejs) r.push(...await c.todas<Fila>(rutaDelEjercicio(ruta, ej, true)));
    return r;
  } catch (e) {
    if ((e as { status?: number }).status !== 400) throw e;
  }
  return (await c.todas<Fila>(rutaDelEjercicio(ruta, 0, false))).filter((f) => ejs.includes(Number(f.Ejercicio)));
}

/** /api/parametros llega como objeto, lista o envuelto: el objeto de la empresa. */
function desenvolver(j: unknown): Fila {
  const x = Array.isArray(j) ? j[0] : (j as { Datos?: unknown } | null)?.Datos ?? j;
  const y = Array.isArray(x) ? x[0] : x;
  return (y && typeof y === "object" ? y : {}) as Fila;
}

async function catalogoIae(srv: Srv): Promise<Set<string>> {
  const r = new Set<string>();
  for (let i = 0; ; i += 1000) {
    const { data, error } = await srv.from("iae_heading").select("code").order("code").range(i, i + 999);
    if (error) throw new Error(`No se ha podido leer el catálogo del I.A.E.: ${error.message}`);
    for (const x of (data ?? []) as { code: string }[]) r.add(x.code);
    if ((data ?? []).length < 1000) break;
  }
  return r;
}


export async function hacerAlta(ctx: ContextoAlta, pedido: PedidoAlta): Promise<SalidaAlta> {
  const { srv, cliente: c } = ctx;
  const { despacho, codigo, accion, atarEmpresa = "" } = pedido;
  const regimen = pedido.regimen ?? "";
  const res: ResultadoAlta = { company_id: null, pasos: { alta: { ok: false, n: 0 }, recibidas: { ok: false, n: 0 }, ingresos: { ok: false, n: 0 }, bienes: { ok: false, n: 0 } }, frenosPropuesta: [], avisos: [] };
  if (ctx.pasos.alta?.ok && !ctx.companyId) throw new Error("Falta la empresa del alta ya hecha: no se puede retomar.");
  const yaDeAlta = !!(ctx.pasos.alta?.ok && ctx.companyId);
  const fin = (status: number, body: Fila): SalidaAlta => ({ status, body, resultado: res });

  // ── Lo de ERP10 (solo GET) ──
  const ej = ejercicioAbierto();
  const pr = await c.get<unknown>("/api/parametros");
  if (pr.status !== 200) return fin(502, { error: `ERP10 contesta ${pr.status} al leer la empresa ${codigo}: ¿es el código correcto?` });
  const parametros = desenvolver(pr.json);
  const actividades = await c.todas<Fila>(`${RUTAS_TRAER_ESTIMACION.actividades}?$orderby=Codigo`);
  // Todo lo de ERP10 se lee ANTES de escribir (si ERP10 tarda, no queda un alta sin traer), en paralelo y con tope de dos minutos.
  const paraLeer = Promise.all([
    leerLista(c, "/api/facturasestimaciones/emitidas", [ej, ej - 1]),
    leerLista(c, RUTAS_TRAER_ESTIMACION.recibidas, [ej, ej - 1]),
    accion === "dar_de_alta" ? leerLista(c, RUTAS_TRAER_ESTIMACION.otrosGastos, [ej, ej - 1]) : Promise.resolve([] as Fila[]),
    accion === "dar_de_alta" ? leerLista(c, RUTAS_TRAER_INGRESOS.otrosIngresos, [ej, ej - 1]) : Promise.resolve([] as Fila[]),
  ]);
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<"tarde">((r) => { reloj = setTimeout(() => r("tarde"), ctx.topeLecturaMs); });
  const leido = await Promise.race([paraLeer, tope]).finally(() => clearTimeout(reloj));
  if (leido === "tarde") return fin(504, { error: `ERP10 tarda más de ${Math.round(ctx.topeLecturaMs / 60_000)} minutos en dar las facturas: no se ha cambiado nada. Vuelve a intentarlo en un rato.` });
  const [emitidas, recibidas, otros, otrosIngresos] = leido;
  if (clavesRepetidas(emitidas) + clavesRepetidas(recibidas) + clavesRepetidas(otros) + clavesRepetidas(otrosIngresos) > 0) return fin(502, { error: TEXTO_REPETIDAS });
  const resumen = resumenDeLoLeido({ ejercicio: ej, emitidas, recibidas: recibidas.filter((f) => Number(f.Ejercicio) === ej) });

  // ── Lo de Sumied (frenos 1 y 2, la fila de la lista del despacho) ──
  const cif = cifDeParametros(parametros);
  const { data: filas, error: ef } = await srv.from("conta_despacho_empresa").select("codigo, company_id, erp10").eq("account_id", despacho);
  if (ef) return fin(500, { error: `No se ha podido leer la lista de empresas del despacho: ${ef.message}` });
  const delDespacho = (filas ?? []) as { codigo: string | null; company_id: string | null; erp10: Fila | null }[];
  const fila = delDespacho.find((x) => codigoLimpio(x.codigo) === codigo);
  const e7b = fila?.erp10 ?? null;
  // Las empresas con las que mira ALT2: las de la cuenta y las que el despacho lleva aunque sean de otra cuenta.
  const ids = [...new Set(delDespacho.map((x) => x.company_id).filter((x): x is string => !!x))];
  const { data: c1, error: e1 } = await srv.from("company").select("id, legal_name, trade_name, tax_id").eq("account_id", despacho);
  if (e1) return fin(500, { error: `No se han podido leer las empresas del despacho: ${e1.message}` });
  // Solo las que no son de la cuenta, y por grupos: todas en una dirección no caben (28/12).
  const deLaCuenta = new Set(((c1 ?? []) as { id: string }[]).map((m) => m.id));
  const otras: unknown[] = [];
  for (const grupo of enGrupos(ids.filter((x) => !deLaCuenta.has(x)))) {
    const { data: c2, error: e2 } = await srv.from("company").select("id, legal_name, trade_name, tax_id").in("id", grupo);
    if (e2) return fin(500, { error: `No se han podido leer las empresas del despacho: ${e2.message}` });
    otras.push(...(c2 ?? []));
  }
  const empresas = [...new Map([...((c1 ?? []) as unknown[]), ...otras].map((m) => [(m as { id: string }).id, m as { id: string; legal_name: string | null; trade_name: string | null; tax_id: string | null }])).values()];
  // Freno 1: el código ya tiene empresa (fila del despacho, salida o conexión de empresa con ese código).
  let idsYa: string | null = fila?.company_id ?? null;
  if (!idsYa) {
    const { data: sal, error: es1 } = await srv.from("conta_erp10_salida_empresa").select("company_id").eq("account_id", despacho).eq("codigo_erp10", codigo).limit(1);
    if (es1) return fin(500, { error: `No se ha podido leer la salida a ERP10: ${es1.message}` });
    idsYa = (sal as { company_id?: string }[] | null)?.[0]?.company_id ?? null;
  }
  for (const grupo of enGrupos(empresas.map((m) => m.id))) {
    if (idsYa) break;
    const { data: cx, error: e3 } = await srv.from("account_connector").select("company_id, connector!inner(code)").eq("scope", "company").eq("connector.code", "erp10")
      .eq("external_account_id", codigo).in("company_id", grupo).limit(1);
    if (e3) return fin(500, { error: `No se ha podido leer la conexión con ERP10: ${e3.message}` });
    idsYa = (cx as { company_id?: string }[] | null)?.[0]?.company_id ?? null;
  }
  let ya: { nombre: string; company_id: string } | null = null;
  if (idsYa) { const x = empresas.find((m) => m.id === idsYa); ya = { nombre: x ? (x.trade_name || x.legal_name || "") : "", company_id: idsYa }; }
  const igual = cif ? empresas.find((m) => nifLimpio(m.tax_id) === nifLimpio(cif)) : undefined;
  const nifEnCuenta = igual && !(ya && igual.id === ya.company_id) ? { nombre: igual.trade_name || igual.legal_name || "", company_id: igual.id } : null;
  // «Sí, atarla»: se recalcula sin ese aviso, y solo si la empresa elegida es la que tiene ese NIF.
  const atando = accion === "dar_de_alta" && !!nifEnCuenta && atarEmpresa === nifEnCuenta.company_id;

  const entrada: EntradaAlta = {
    codigo, parametros, actividades, resumen, catalogoIae: await catalogoIae(srv),
    filaE7b: e7b ? { nif: (e7b.nif as string) ?? null, poblacion: (e7b.poblacion as string) ?? null, provincia: (e7b.provincia as string) ?? null } : null,
    codigoYaEnDespacho: ya ? { nombre: ya.nombre } : null,
    nifEnCuenta: nifEnCuenta && !atando ? { nombre: nifEnCuenta.nombre } : null,
  };
  let propuesta: Propuesta = proponerAlta(entrada);
  // 22/12 · Sin territorio claro: los códigos postales que Sumied ya tiene de él. Si no se pueden leer, se elige a mano como antes.
  if (propuesta.perfil?.territorio_a_elegir && !pedido.territorio && !yaDeAlta) {
    const { data: cps, error: ecp } = await srv.rpc("conta_alta_erp10_codigos_postales", { p_despacho: despacho, p_codigo: codigo, p_nif: cif });
    if (ecp) console.error(`conta_alta_erp10_codigos_postales · ${ecp.code ?? "?"}`);
    else if (Array.isArray(cps) && cps.length) propuesta = proponerAlta({ ...entrada, codigosPostales: cps as CodigoPostal[] });
  }
  res.frenosPropuesta = propuesta.frenos;
  console.log(JSON.stringify({ accion, codigo, ok: propuesta.ok, frenos: propuesta.frenos.length, avisos: propuesta.avisos.length, actividades: propuesta.actividades.length, emitidas: emitidas.length, recibidas: recibidas.length }));

  if (accion === "ver") {
    return fin(200, { ok: true, propuesta, empresaYa: ya, empresaConEseNif: nifEnCuenta, ejercicio: ej });
  }

  // En módulos y pedida en directa (el lote de la noche), con otro freno además: la causa que manda es la de módulos, como antes.
  if (!propuesta.ok && !yaDeAlta && !atando && Number((parametros as Fila | null)?.TipoContabilidad) === 2 && regimen !== "modulos") {
    propuesta.frenos.push("Está en módulos en ERP10: se da de alta en módulos.");
  }
  if (!propuesta.ok && !yaDeAlta) return fin(409, { error: propuesta.frenos.join(" "), frenos: propuesta.frenos, empresaYa: ya, empresaConEseNif: nifEnCuenta });
  // Módulos lo dice ERP10: ni se elige directa para quien está en ellos (el lote de la noche la trae elegida de antes), ni al revés.
  const enModulos = propuesta.perfil?.tax_regime_propuesto === "modulos";
  if (!atando && !yaDeAlta && enModulos !== (regimen === "modulos")) {
    const error = enModulos ? "Está en módulos en ERP10: se da de alta en módulos." : "ERP10 no la lleva en módulos: elige simplificada o normal.";
    res.frenosPropuesta = [error];
    return fin(409, { error, frenos: [error] });
  }
  if (!atando && !yaDeAlta && propuesta.perfil?.puede_elegir_simplificada === false && regimen === "simplificada") {
    if (Number((parametros as Fila | null)?.TipoContabilidad) === 3) return fin(409, { error: "Está en directa normal en ERP10: la modalidad es la normal." });
    return fin(409, { error: "Más de 600.000 € de cifra de negocios el año anterior: la modalidad es la normal." });
  }
  const territorio = typeof pedido.territorio === "string" && pedido.territorio ? pedido.territorio : propuesta.perfil?.tax_territory ?? null;
  if (!territorio && !atando && !yaDeAlta) return fin(409, { error: propuesta.avisos.find((a) => /territorio/.test(a)) ?? "Hay que elegir el territorio.", pideTerritorio: true });
  const modelos = Array.isArray(pedido.modelos) ? (pedido.modelos as unknown[]).map(String).filter((m) => /^[0-9]{3}$/.test(m)) : propuesta.modelos;

  let alta: { hecho?: boolean; freno?: number; texto?: string | null; company_id?: string };
  if (yaDeAlta) {
    alta = { hecho: true, company_id: ctx.companyId, texto: null };   // la noche retoma: el alta ya está hecha
    res.pasos.alta = { ...(ctx.pasos?.alta ?? {}), ok: true, n: 1 };   // con los avisos que ya guardó
  } else {
    const { data: r, error: er } = await srv.rpc("conta_alta_erp10_codigo", {
      p_despacho: despacho, p_quien: ctx.quien,
      p_propuesta: { ...propuesta, codigo, elegido: { codigo, regimen, modelos, territorio, nif: cif, ...(ctx.enPruebaItem ? { en_prueba_item: ctx.enPruebaItem } : {}), ...(atando ? { atar_empresa: atarEmpresa } : {}) } },
    });
    if (er) { res.pasos.alta = { ok: false, n: 0, sqlstate: er.code }; return fin(er.code === "42501" ? 403 : 409, { error: `No se ha dado de alta: ${er.message}` }); }
    alta = (r ?? {}) as typeof alta;
    if (alta.hecho !== true || !alta.company_id) { res.freno = alta.freno ?? undefined; res.pasos.alta = { ok: false, n: 0 }; return fin(409, { error: alta.texto ?? "No se ha dado de alta.", freno: alta.freno ?? null, company_id: alta.company_id ?? null }); }
    const deEpigrafe = propuesta.avisos.filter((a) => /^La actividad \d+: el epígrafe /.test(a));   // en el lote nadie ve la respuesta: se guardan con el paso
    res.pasos.alta = { ok: true, n: 1, ...(deEpigrafe.length ? { avisos: deEpigrafe.slice(0, AVISOS_GUARDADOS) } : {}) };
  }
  res.company_id = alta.company_id ?? null;

  // 21/12 · Todas sus actividades de baja en ERP10: se pasa, pero como empresa no activa (Julio: «diferenciación clara de activos y no activos»).
  if (res.company_id && todasDeBaja(propuesta.actividades, new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date()))) {
    const { error: ei } = await srv.from("company").update({ is_active: false }).eq("id", res.company_id).eq("is_active", true);
    if (ei) res.avisos.push(`No se ha podido marcar la empresa como no activa: ${ei.message}`);
    else res.avisos.push("Todas sus actividades están de baja en ERP10: queda como empresa no activa.");
  }

  // Al atar no se toca la ficha: si no dice lo mismo que ERP10 sobre los módulos, sus impuestos saldrían por donde no son.
  if (atando && res.company_id) {
    const { data: pf, error: ep } = await srv.from("company_tax_profile").select("tax_regime").eq("company_id", res.company_id).maybeSingle();
    const fichaEnModulos = (pf as { tax_regime?: string | null } | null)?.tax_regime === "objetiva";
    if (ep) propuesta.avisos.push(`No se ha podido mirar el régimen de su ficha: ${ep.message}`);
    else if (fichaEnModulos !== enModulos) propuesta.avisos.push(`ERP10 ${enModulos ? "la lleva" : "no la lleva"} en módulos y su ficha de Sumied ${enModulos ? "no" : "sí"}: cambia su régimen (y con él, sus modelos) en «Tipo de régimen», y su I.V.A. en «Tus impuestos».`);
  }

  // ── Traer a la empresa nueva las recibidas y los otros gastos (REC1), del ejercicio abierto y el anterior ──
  let traida: Fila | null = null;
  let avisoTraida: string | null = null;
  let noEntran = 0;
  let ingresosTraidos: Fila | null = null;
  let avisoIngresos: string | null = null;
  // Las actividades de ERP10 atadas a las de la empresa nueva (las usan los dos pasos).
  let atadas: ReturnType<typeof atarActividades> = [];
  let sinAtar: string | null = null;
  try {
    const { data: acts, error: ea } = await ctx.leerActividades(alta.company_id!);
    if (ea) throw new Error(`no se han podido leer las actividades: ${ea.message}`);
    const deSumied: ActividadSumied[] = ((acts ?? []) as { id: string; iae_code: string | null; description: string | null; ended_on: string | null; erp10_number: number | null }[])
      .map((a) => ({ id: a.id, iae: a.iae_code, descripcion: String(a.description ?? ""), viva: !a.ended_on, numeroErp10: a.erp10_number }));
    atadas = atarActividades(actividades, deSumied);
  } catch (x) { sinAtar = x instanceof Error ? x.message : String(x); }
  const mapa = atadas.filter((a) => a.actividad_id).map((a) => ({ numero: a.numero, actividad_id: a.actividad_id }));
  const REPETIR = "Pulsa «Traer de ERP10» en Facturas de estimación de la empresa: no duplica nada.";
  // Paso 1 · recibidas y otros gastos.
  try {
    if (ctx.pasos.recibidas?.ok) throw new SaltadoPaso();
    if (sinAtar) throw new Error(sinAtar);
    const corto = paraLaBase(recibidas, otros, null);
    const t = (await traerPorLotes(({ recibidas: pr, otros: po }) => ctx.rpcTraer("traer_erp10", { p_company: alta.company_id, p_recibidas: pr, p_otros: po, p_actividades: mapa, p_ensayo: false, p_quien_nombre: ctx.quienNombre }), corto.recibidas, corto.otros, false)).data;
    traida = { ...((t ?? {}) as Fila), leidas: { recibidas: corto.recibidas.length, otros: corto.otros.length }, avisos: [...corto.avisos, ...(((t as { avisos?: string[] } | null)?.avisos) ?? [])] };
    // COM1 · Lo leído no es lo que entra: con alguna fuera, el paso no está hecho (así el alta no sale como buena) y se guarda cuántas y por qué.
    const leidasGastos = corto.recibidas.length + corto.otros.length;
    // Las que ni se han podido mandar (sin su número o sin su año en ERP10), también.
    const sinClave = recibidas.length + otros.length - leidasGastos;
    noEntran = cuantasNoEntran(t) + sinClave;
    res.pasos.recibidas = { ok: noEntran === 0, n: leidasGastos + sinClave - noEntran, ...(noEntran ? { no_entran: noEntran, avisos: [...corto.avisos, ...((t.avisos as string[] | undefined) ?? [])].filter((a) => /no entra|no se reparte/i.test(a)).slice(0, AVISOS_GUARDADOS) } : {}) };
    console.log(JSON.stringify({ accion, traida: true, recibidas: corto.recibidas.length, otros: corto.otros.length, noEntran }));
  } catch (x) {
    if (x instanceof SaltadoPaso) { res.pasos.recibidas = ctx.pasos.recibidas!; } else {
    res.pasos.recibidas = fallaDe(x);
    avisoTraida = `La empresa está dada de alta, pero no se han podido traer las recibidas y los otros gastos de ERP10 (${x instanceof Error ? x.message : String(x)}). ${REPETIR}`;
    console.log(JSON.stringify({ accion, traida: false }));
    }
  }
  // Paso 2 (ALT4) · las EMITIDAS y los OTROS INGRESOS; se intentan aunque el paso 1 haya fallado.
  try {
    if (ctx.pasos.ingresos?.ok) throw new SaltadoPaso();
    if (sinAtar) throw new Error(sinAtar);
    const ing = ingresosParaLaBase(emitidas, otrosIngresos, null);
    const { data: ti, error: eti } = await ctx.rpcTraer("traer_erp10_ingresos", { p_company: alta.company_id, p_emitidas: ing.emitidas, p_otros: ing.otrosIngresos, p_actividades: mapa, p_ensayo: false, p_quien_nombre: ctx.quienNombre });
    if (eti) throw falla(eti);
    ingresosTraidos = { ...((ti ?? {}) as Fila), leidas: { emitidas: ing.emitidas.length, otros: ing.otrosIngresos.length }, avisos: [...ing.avisos, ...(((ti as { avisos?: string[] } | null)?.avisos) ?? [])] };
    res.pasos.ingresos = { ok: true, n: ing.emitidas.length + ing.otrosIngresos.length };
    console.log(JSON.stringify({ accion, ingresos: true, emitidas: ing.emitidas.length, otrosIngresos: ing.otrosIngresos.length }));
  } catch (x) {
    if (x instanceof SaltadoPaso) { res.pasos.ingresos = ctx.pasos.ingresos!; } else {
    res.pasos.ingresos = fallaDe(x);
    avisoIngresos = `Las emitidas y los otros ingresos no se han podido traer de ERP10 (${x instanceof Error ? x.message : String(x)}). ${REPETIR}`;
    console.log(JSON.stringify({ accion, ingresos: false }));
    }
  }
  // Paso 3 (ALT4c) · los BIENES DE INVERSIÓN (los de clasificación o % desconocidos entran «a revisar» y sin amortizar); se intenta aunque fallen los otros.
  let bienesTraidos: Fila | null = null;
  let avisoBienes: string | null = null;
  try {
    if (ctx.pasos.bienes?.ok) throw new SaltadoPaso();
    const rb = await c.get<unknown>(RUTA_TRAER_BIENES(codigo));
    if (rb.status !== 200) throw Object.assign(new Error(`ERP10 contesta ${rb.status}`), { http: rb.status });
    const bi = bienesParaLaBase(filasDeBienes(rb.json));
    const { data: tb, error: etb } = await ctx.rpcTraer("importar_empresa_erp10_bienes", { p_company: alta.company_id, p_bienes: bi.bienes, p_amortizaciones: [], p_personal: [], p_meses: [] });
    if (etb) throw falla(etb);
    bienesTraidos = { ...((tb ?? {}) as Fila), leidas: { bienes: bi.bienes.length, aRevisar: bi.aRevisar }, avisos: [...bi.avisos, ...(((tb as { avisos?: string[] } | null)?.avisos) ?? [])] };
    res.pasos.bienes = { ok: true, n: bi.bienes.length };
    console.log(JSON.stringify({ accion, bienes: true, n: bi.bienes.length, aRevisar: bi.aRevisar }));
  } catch (x) {
    if (x instanceof SaltadoPaso) { res.pasos.bienes = ctx.pasos.bienes!; } else {
    res.pasos.bienes = fallaDe(x);
    avisoBienes = `Los bienes de inversión no se han podido traer de ERP10 (${x instanceof Error ? x.message : String(x)}). ${REPETIR}`;
    console.log(JSON.stringify({ accion, bienes: false }));
    }
  }
  const leidas = (traida?.leidas ?? { recibidas: 0, otros: 0 }) as { recibidas: number; otros: number };
  const leidasIng = (ingresosTraidos?.leidas ?? { emitidas: 0, otros: 0 }) as { emitidas: number; otros: number };
  const avisos = [...propuesta.avisos, ...(((traida?.avisos as string[] | undefined) ?? [])), ...(((ingresosTraidos?.avisos as string[] | undefined) ?? [])), ...(((bienesTraidos?.avisos as string[] | undefined) ?? [])),
    ...(avisoTraida ? [avisoTraida] : []), ...(avisoIngresos ? [avisoIngresos] : []), ...(avisoBienes ? [avisoBienes] : [])];
  res.avisos = avisos;
  return fin(200, {
    ok: true, company_id: alta.company_id, texto: alta.texto ?? null, traida, ingresos: ingresosTraidos, bienes: bienesTraidos, avisos, no_entran: noEntran,
    frase: avisoBienes && !avisoTraida && !avisoIngresos ? avisoBienes : avisoTraida && avisoIngresos ? `${avisoTraida} ${avisoIngresos}` : avisoTraida ? avisoTraida : avisoIngresos ? avisoIngresos : fraseAlta({
      codigo, nombre: propuesta.ficha?.trade_name ?? propuesta.ficha?.legal_name ?? "", actividades: propuesta.actividades.length,
      recibidas: leidas.recibidas, otros: leidas.otros, noEntran, emitidas: leidasIng.emitidas, otrosIngresos: leidasIng.otros, ejercicios: [ej - 1, ej], avisos: avisos.length,
    }),
  });
}
