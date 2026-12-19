// supabase/functions/conta-erp10-alta/index.ts
//
// ALT3 (19/12) · DAR DE ALTA UN AUTÓNOMO EN SUMIED CON SOLO SU CÓDIGO DE ERP10 (ALT_especificacion.md §2.5).
// Las llamadas a ERP10 y la escritura salen solo de aquí (el servidor): las claves nunca llegan al navegador.
//   · { despacho, codigo, accion: 'ver' }: lee ERP10 (solo GET: /api/parametros, actividades, emitidas y recibidas del ejercicio y
//     el anterior), lo cuenta y devuelve la PROPUESTA de ALT1 (ficha, actividades, modalidad, modelos, frenos, avisos). No escribe nada.
//   · { despacho, codigo, accion: 'dar_de_alta', regimen: 'simplificada'|'normal', modelos?, territorio?, atar_empresa? }:
//     recalcula la propuesta y llama a conta_alta_erp10_codigo (ALT2, una transacción); si entra, trae a la empresa nueva las
//     RECIBIDAS y los OTROS GASTOS del ejercicio abierto y el anterior (conta_estimacion_traer_erp10, con la sesión de quien llama).
//     La modalidad la elige la persona: nunca se pone sola. Con atar_empresa (el sí al freno 2) solo completa lo que falte.
// Solo el administrador del despacho. En una cuenta de demostración, no se entra (puerta.ts). Sin las claves de ERP10 del despacho, 409.
// Contesta 200 con el resultado o { error } en palabras (regla 8). En el registro, solo recuentos: nada de nombres, NIF ni importes.
//
// verify_jwt = true (config.toml).

import { traerPorLotes } from "../_shared/erp10TraerLotes.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10Alta } from "../_shared/erp10Despacho.ts";
import { cifDeParametros, codigoLimpio, FrenoErp10, nifLimpio, type ClienteErp10 } from "../_shared/erp10Cliente.ts";
import { proponerAlta, type EntradaAlta, type Propuesta } from "../_shared/erp10Alta.ts";
import { fraseAlta, resumenDeLoLeido } from "../_shared/erp10AltaLeer.ts";
import { ingresosParaLaBase, RUTAS_TRAER_INGRESOS } from "../_shared/erp10IngresosTraer.ts";
import { bienesParaLaBase, filasDeBienes, RUTA_TRAER_BIENES } from "../_shared/erp10BienesTraer.ts";
import { atarActividades, clavesRepetidas, TEXTO_REPETIDAS, paraLaBase, RUTAS_TRAER_ESTIMACION, rutaDelEjercicio, type ActividadSumied } from "../_shared/erp10EstimacionTraer.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const EN_LA_DEMO = "En la demo no se entra en ERP10.";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const ejercicioAbierto = () => Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date()).slice(0, 4));
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any;
type Fila = Record<string, unknown>;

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let b: Fila = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const despacho = typeof b.despacho === "string" && /^[0-9a-f-]{36}$/i.test(b.despacho) ? b.despacho : "";
  const codigo = codigoLimpio(b.codigo);
  const accion = b.accion === "ver" || b.accion === "dar_de_alta" ? b.accion : "";
  if (!despacho || !accion) return json({ error: "faltan despacho o accion (ver o dar_de_alta)" }, 400);
  if (!codigo) return json({ error: "Pon el código de la empresa en ERP10 (un número)." }, 400);
  const atarEmpresa = typeof b.atar_empresa === "string" && /^[0-9a-f-]{36}$/i.test(b.atar_empresa) ? b.atar_empresa : "";
  const regimen = b.regimen === "simplificada" || b.regimen === "normal" ? b.regimen : "";
  if (accion === "dar_de_alta" && !regimen && !atarEmpresa) return json({ error: "Elige la modalidad (simplificada o normal): ERP10 no la dice y no se pone sola." }, 400);

  const { data: admin } = await sb.rpc("current_user_es_admin_de", { p_account: despacho });
  if (admin !== true) return json({ error: "Solo el administrador del despacho da de alta empresas desde ERP10." }, 403);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data: es } = await srv.from("accounts").select("id").eq("id", despacho).not("tax_advisor_since", "is", null).is("deleted_at", null).maybeSingle();
  if (!es) return json({ error: "Esa cuenta no es un despacho." }, 403);
  if (!(await cuentaPuedeSalir(srv, despacho))) return json({ error: EN_LA_DEMO, demo: true }, 409);

  try {
    const c = await clienteErp10Alta(srv, despacho, codigo);
    if (!c) return json({ error: "Pon las claves de ERP10 del despacho en «Conexión con ERP10»." }, 409);

    // ── Lo de ERP10 (solo GET) ──
    const ej = ejercicioAbierto();
    const pr = await c.get<unknown>("/api/parametros");
    if (pr.status !== 200) return json({ error: `ERP10 contesta ${pr.status} al leer la empresa ${codigo}: ¿es el código correcto?` }, 502);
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
    const tope = new Promise<"tarde">((r) => { reloj = setTimeout(() => r("tarde"), 120_000); });
    const leido = await Promise.race([paraLeer, tope]).finally(() => clearTimeout(reloj));
    if (leido === "tarde") return json({ error: "ERP10 tarda más de dos minutos en dar las facturas: no se ha cambiado nada. Vuelve a intentarlo en un rato." }, 504);
    const [emitidas, recibidas, otros, otrosIngresos] = leido;
    if (clavesRepetidas(emitidas) + clavesRepetidas(recibidas) + clavesRepetidas(otros) + clavesRepetidas(otrosIngresos) > 0) return json({ error: TEXTO_REPETIDAS }, 502);
    const resumen = resumenDeLoLeido({ ejercicio: ej, emitidas, recibidas: recibidas.filter((f) => Number(f.Ejercicio) === ej) });

    // ── Lo de Sumied (frenos 1 y 2, la fila de la lista del despacho) ──
    const cif = cifDeParametros(parametros);
    const { data: filas, error: ef } = await srv.from("conta_despacho_empresa").select("codigo, company_id, erp10").eq("account_id", despacho);
    if (ef) return json({ error: `No se ha podido leer la lista de empresas del despacho: ${ef.message}` }, 500);
    const delDespacho = (filas ?? []) as { codigo: string | null; company_id: string | null; erp10: Fila | null }[];
    const fila = delDespacho.find((x) => codigoLimpio(x.codigo) === codigo);
    const e7b = fila?.erp10 ?? null;
    // Las empresas con las que mira ALT2: las de la cuenta y las que el despacho lleva aunque sean de otra cuenta.
    const ids = [...new Set(delDespacho.map((x) => x.company_id).filter((x): x is string => !!x))];
    const { data: c1, error: e1 } = await srv.from("company").select("id, legal_name, trade_name, tax_id").eq("account_id", despacho);
    if (e1) return json({ error: `No se han podido leer las empresas del despacho: ${e1.message}` }, 500);
    let otras: unknown[] = [];
    if (ids.length) {
      const { data: c2, error: e2 } = await srv.from("company").select("id, legal_name, trade_name, tax_id").in("id", ids);
      if (e2) return json({ error: `No se han podido leer las empresas del despacho: ${e2.message}` }, 500);
      otras = c2 ?? [];
    }
    const empresas = [...new Map([...((c1 ?? []) as unknown[]), ...otras].map((m) => [(m as { id: string }).id, m as { id: string; legal_name: string | null; trade_name: string | null; tax_id: string | null }])).values()];
    // Freno 1: el código ya tiene empresa (fila del despacho, salida o conexión de empresa con ese código).
    let idsYa: string | null = fila?.company_id ?? null;
    if (!idsYa) {
      const { data: sal, error: es1 } = await srv.from("conta_erp10_salida_empresa").select("company_id").eq("account_id", despacho).eq("codigo_erp10", codigo).limit(1);
      if (es1) return json({ error: `No se ha podido leer la salida a ERP10: ${es1.message}` }, 500);
      idsYa = (sal as { company_id?: string }[] | null)?.[0]?.company_id ?? null;
    }
    if (!idsYa && empresas.length) {
      const { data: cx, error: e3 } = await srv.from("account_connector").select("company_id, connector!inner(code)").eq("scope", "company").eq("connector.code", "erp10")
        .eq("external_account_id", codigo).in("company_id", empresas.map((m) => m.id)).limit(1);
      if (e3) return json({ error: `No se ha podido leer la conexión con ERP10: ${e3.message}` }, 500);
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
    const propuesta: Propuesta = proponerAlta(entrada);
    console.log(JSON.stringify({ accion, codigo, ok: propuesta.ok, frenos: propuesta.frenos.length, avisos: propuesta.avisos.length, actividades: propuesta.actividades.length, emitidas: emitidas.length, recibidas: recibidas.length }));

    if (accion === "ver") {
      return json({ ok: true, propuesta, empresaYa: ya, empresaConEseNif: nifEnCuenta, ejercicio: ej });
    }

    if (!propuesta.ok) return json({ error: propuesta.frenos.join(" "), frenos: propuesta.frenos, empresaYa: ya, empresaConEseNif: nifEnCuenta }, 409);
    if (!atando && propuesta.perfil?.puede_elegir_simplificada === false && regimen === "simplificada") {
      return json({ error: "Más de 600.000 € de cifra de negocios el año anterior: la modalidad es la normal." }, 409);
    }
    const territorio = typeof b.territorio === "string" && b.territorio ? b.territorio : propuesta.perfil?.tax_territory ?? null;
    if (!territorio && !atando) return json({ error: "Las emitidas del ejercicio no llevan IVA: elige el territorio.", pideTerritorio: true }, 409);
    const modelos = Array.isArray(b.modelos) ? (b.modelos as unknown[]).map(String).filter((m) => /^[0-9]{3}$/.test(m)) : propuesta.modelos;

    const { data: r, error: er } = await srv.rpc("conta_alta_erp10_codigo", {
      p_despacho: despacho, p_quien: u.user.id,
      p_propuesta: { ...propuesta, codigo, elegido: { codigo, regimen, modelos, territorio, nif: cif, ...(atando ? { atar_empresa: atarEmpresa } : {}) } },
    });
    if (er) return json({ error: `No se ha dado de alta: ${er.message}` }, er.code === "42501" ? 403 : 409);
    const alta = (r ?? {}) as { hecho?: boolean; freno?: number; texto?: string; company_id?: string };
    if (alta.hecho !== true || !alta.company_id) return json({ error: alta.texto ?? "No se ha dado de alta.", freno: alta.freno ?? null, company_id: alta.company_id ?? null }, 409);

    // ── Traer a la empresa nueva las recibidas y los otros gastos (REC1), del ejercicio abierto y el anterior ──
    let traida: Fila | null = null;
    let avisoTraida: string | null = null;
    let ingresosTraidos: Fila | null = null;
    let avisoIngresos: string | null = null;
    // Las actividades de ERP10 atadas a las de la empresa nueva (las usan los dos pasos).
    let atadas: ReturnType<typeof atarActividades> = [];
    let sinAtar: string | null = null;
    try {
      const { data: acts, error: ea } = await sb.from("company_activity").select("id, iae_code, description, ended_on, erp10_number").eq("company_id", alta.company_id);
      if (ea) throw new Error(`no se han podido leer las actividades: ${ea.message}`);
      const deSumied: ActividadSumied[] = ((acts ?? []) as { id: string; iae_code: string | null; description: string | null; ended_on: string | null; erp10_number: number | null }[])
        .map((a) => ({ id: a.id, iae: a.iae_code, descripcion: String(a.description ?? ""), viva: !a.ended_on, numeroErp10: a.erp10_number }));
      atadas = atarActividades(actividades, deSumied);
    } catch (x) { sinAtar = x instanceof Error ? x.message : String(x); }
    const mapa = atadas.filter((a) => a.actividad_id).map((a) => ({ numero: a.numero, actividad_id: a.actividad_id }));
    const REPETIR = "Pulsa «Traer de ERP10» en Facturas de estimación de la empresa: no duplica nada.";
    // Paso 1 · recibidas y otros gastos.
    try {
      if (sinAtar) throw new Error(sinAtar);
      const corto = paraLaBase(recibidas, otros, null);
      const t = (await traerPorLotes(({ recibidas: pr, otros: po }) => sb.rpc("conta_estimacion_traer_erp10", { p_company: alta.company_id, p_recibidas: pr, p_otros: po, p_actividades: mapa, p_ensayo: false, p_quien_nombre: null }), corto.recibidas, corto.otros, false)).data;
      traida = { ...((t ?? {}) as Fila), leidas: { recibidas: corto.recibidas.length, otros: corto.otros.length }, avisos: [...corto.avisos, ...(((t as { avisos?: string[] } | null)?.avisos) ?? [])] };
      console.log(JSON.stringify({ accion, traida: true, recibidas: corto.recibidas.length, otros: corto.otros.length }));
    } catch (x) {
      avisoTraida = `La empresa está dada de alta, pero no se han podido traer las recibidas y los otros gastos de ERP10 (${x instanceof Error ? x.message : String(x)}). ${REPETIR}`;
      console.log(JSON.stringify({ accion, traida: false }));
    }
    // Paso 2 (ALT4) · las EMITIDAS y los OTROS INGRESOS; se intentan aunque el paso 1 haya fallado.
    try {
      if (sinAtar) throw new Error(sinAtar);
      const ing = ingresosParaLaBase(emitidas, otrosIngresos, null);
      const { data: ti, error: eti } = await sb.rpc("conta_estimacion_traer_erp10_ingresos", { p_company: alta.company_id, p_emitidas: ing.emitidas, p_otros: ing.otrosIngresos, p_actividades: mapa, p_ensayo: false, p_quien_nombre: null });
      if (eti) throw new Error(eti.message);
      ingresosTraidos = { ...((ti ?? {}) as Fila), leidas: { emitidas: ing.emitidas.length, otros: ing.otrosIngresos.length }, avisos: [...ing.avisos, ...(((ti as { avisos?: string[] } | null)?.avisos) ?? [])] };
      console.log(JSON.stringify({ accion, ingresos: true, emitidas: ing.emitidas.length, otrosIngresos: ing.otrosIngresos.length }));
    } catch (x) {
      avisoIngresos = `Las emitidas y los otros ingresos no se han podido traer de ERP10 (${x instanceof Error ? x.message : String(x)}). ${REPETIR}`;
      console.log(JSON.stringify({ accion, ingresos: false }));
    }
    // Paso 3 (ALT4c) · los BIENES DE INVERSIÓN (los de clasificación o % desconocidos entran «a revisar» y sin amortizar); se intenta aunque fallen los otros.
    let bienesTraidos: Fila | null = null;
    let avisoBienes: string | null = null;
    try {
      const rb = await c.get<unknown>(RUTA_TRAER_BIENES(codigo));
      if (rb.status !== 200) throw new Error(`ERP10 contesta ${rb.status}`);
      const bi = bienesParaLaBase(filasDeBienes(rb.json));
      const { data: tb, error: etb } = await sb.rpc("conta_importar_empresa_erp10_bienes", { p_company: alta.company_id, p_bienes: bi.bienes, p_amortizaciones: [], p_personal: [], p_meses: [] });
      if (etb) throw new Error(etb.message);
      bienesTraidos = { ...((tb ?? {}) as Fila), leidas: { bienes: bi.bienes.length, aRevisar: bi.aRevisar }, avisos: [...bi.avisos, ...(((tb as { avisos?: string[] } | null)?.avisos) ?? [])] };
      console.log(JSON.stringify({ accion, bienes: true, n: bi.bienes.length, aRevisar: bi.aRevisar }));
    } catch (x) {
      avisoBienes = `Los bienes de inversión no se han podido traer de ERP10 (${x instanceof Error ? x.message : String(x)}). ${REPETIR}`;
      console.log(JSON.stringify({ accion, bienes: false }));
    }
    const leidas = (traida?.leidas ?? { recibidas: 0, otros: 0 }) as { recibidas: number; otros: number };
    const leidasIng = (ingresosTraidos?.leidas ?? { emitidas: 0, otros: 0 }) as { emitidas: number; otros: number };
    const avisos = [...propuesta.avisos, ...(((traida?.avisos as string[] | undefined) ?? [])), ...(((ingresosTraidos?.avisos as string[] | undefined) ?? [])), ...(((bienesTraidos?.avisos as string[] | undefined) ?? [])),
      ...(avisoTraida ? [avisoTraida] : []), ...(avisoIngresos ? [avisoIngresos] : []), ...(avisoBienes ? [avisoBienes] : [])];
    return json({
      ok: true, company_id: alta.company_id, texto: alta.texto ?? null, traida, ingresos: ingresosTraidos, bienes: bienesTraidos, avisos,
      frase: avisoBienes && !avisoTraida && !avisoIngresos ? avisoBienes : avisoTraida && avisoIngresos ? `${avisoTraida} ${avisoIngresos}` : avisoTraida ? avisoTraida : avisoIngresos ? avisoIngresos : fraseAlta({
        codigo, nombre: propuesta.ficha?.trade_name ?? propuesta.ficha?.legal_name ?? "", actividades: propuesta.actividades.length,
        recibidas: leidas.recibidas, otros: leidas.otros, emitidas: leidasIng.emitidas, otrosIngresos: leidasIng.otros, ejercicios: [ej - 1, ej], avisos: avisos.length,
      }),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(JSON.stringify({ accion, fallo: e instanceof FrenoErp10 ? "freno" : "erp10" }));
    return json({ error: msg }, e instanceof FrenoErp10 ? 409 : 502);
  }
});
