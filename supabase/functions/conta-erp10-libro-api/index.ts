// supabase/functions/conta-erp10-libro-api/index.ts
//
// API1 (17/12) · MANDAR A ERP10 POR LA API LAS FACTURAS EMITIDAS DE UN AUTÓNOMO (libro de ingresos), en vez del Excel (X39).
// Lo llama «Salida a ERP10» de la empresa con la sesión de un administrador y solo dice qué:
//
//   { company_id, mes: 'AAAA-MM-01', quien?, ids?: [invoice_id, …] }   (sin ids, todas las que faltan por salir del mes)
//   SYN2b (18/12): con `recibidas: true`, las RECIBIDAS del mes que están en los libros de Sumied y no en ERP10 (ids, de
//   supplier_invoice): se buscan por número de factura + N.I.F. (no salen dos veces), van con su número del libro (si en ERP10 lo
//   tiene otra, no se escribe), se leen de vuelta, sube su PDF y se apuntan en conta_erp10_vinculo (clase 'recibida').
//
// Lo que se manda se arma AQUÍ, desde la base, con la misma lectura que el Excel (_shared/erp10LibroIngresos.ts): las
// facturas del mes menos las que ya salieron (conta_erp10_libro_salida_factura, por el Excel o por aquí) o que ERP10 ya
// tiene (conta_estimacion_erp10). Por cada una, en orden:
//   1. busca en ERP10 su número de factura (ERP10 no frena un repetido: es la clave de «no sale dos veces»): si ya está, no
//      escribe otra y la da por salida;
//   2. el Numero de ERP10 (que no pone él): el siguiente de ese ejercicio y esa actividad;
//   3. POST /api/facturasestimaciones/add/emitida; la lee de vuelta y compara base, cuota, retención, total, fecha y grupo;
//   4. sube su PDF (uploademitida).
// Lo que ha entrado se apunta con el mismo registro del Excel (conta_erp10_libro_apuntar, via «api»), con la sesión de quien
// pulsa. Para a la primera que falle. Como mucho POR_LLAMADA por llamada (cada PDF se lee y se sube aquí): lo que queda vuelve
// en «quedan» y la pantalla vuelve a llamar.
// Frenos: la salida a ERP10 de la sociedad encendida y con su código (Ajustes), la empresa comprobada por su NIF (el
// cliente de ERP10), la cuenta no es de demo, y en una empresa que no es de pruebas la PRIMERA vez sale una sola.
//
// Contesta 200 con el resultado o { error } en palabras (regla 8). En el registro, solo recuentos.
// verify_jwt = true (config.toml).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10 } from "../_shared/erp10Despacho.ts";
import { FrenoErp10 } from "../_shared/erp10Cliente.ts";
import { aModoSalida, huellaLibro, libroDelMes, porQueNoSale, type LeidaLibro } from "../_shared/erp10LibroIngresos.ts";
import { apuntarVinculo, facturasDelMes, num, todas, txt, type Fila } from "../_shared/erp10LibroLeer.ts";
import { buscarNumeros } from "../_shared/erp10VinculoNumeros.ts";
import { cuantasSalen, mandarUna, reintentarPdf, type Resultado, type ResultadoPdf } from "../_shared/erp10LibroApi.ts";
import { totalRecibida, type ResultadoRecibida } from "../_shared/erp10RecibidaApi.ts";
import { comoQueda, mandarYApuntar, marcarRecibida } from "../_shared/erp10RecibidasCola.ts";
import { soltarTurno, tomarTurno } from "../_shared/erp10Puerto.ts";
import { recibidasPorSalir } from "../_shared/erp10RecibidasLeer.ts";
import { mandarBien, mandarOtro, repartirBienes, type ResultadoBien, type ResultadoOtro } from "../_shared/erp10OtrosBienesApi.ts";
import { bienesPorSalir, otrosPorSalir } from "../_shared/erp10OtrosBienesLeer.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOPE_MS = 40_000;
const ESPERA_TURNO_MS = 15_000;
const POR_LLAMADA = 3;
const POR_LLAMADA_PDFS = 6;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const t0 = Date.now();
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  const { data: u } = await sb.auth.getUser();
  if (!u?.user) return json({ error: "no autenticado" }, 401);

  let b: { company_id?: unknown; mes?: unknown; quien?: unknown; ids?: unknown; pdfs?: unknown; numeros?: unknown; desde?: unknown; recibidas?: unknown; otros?: unknown; bienes?: unknown; contar?: unknown } = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const companyId = typeof b.company_id === "string" && /^[0-9a-f-]{36}$/i.test(b.company_id) ? b.company_id : "";
  const mes = typeof b.mes === "string" && /^\d{4}-\d{2}-01$/.test(b.mes) ? b.mes : "";
  const quien = typeof b.quien === "string" ? b.quien.slice(0, 120) : null;
  const pedidas = Array.isArray(b.ids) ? new Set(b.ids.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x))) : null;
  if (!companyId || !mes) return json({ error: "faltan company_id o mes (AAAA-MM-01)" }, 400);

  const { data: co, error: e0 } = await sb.from("company").select("id, account_id").eq("id", companyId).maybeSingle();
  if (e0) return json({ error: `no se ha podido leer la sociedad: ${e0.message}` }, 500);
  if (!co) return json({ error: "Esa sociedad no es de tu cuenta." }, 403);
  const { data: admin } = await sb.rpc("current_user_is_admin_of", { p_account_id: co.account_id });
  if (admin !== true) return json({ error: "Solo un administrador de la cuenta saca facturas a ERP10." }, 403);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  if (!(await cuentaPuedeSalir(srv, co.account_id))) return json({ error: "En la demo no se escribe en ERP10.", demo: true }, 409);

  const { data: z, error: ez } = await srv.from("conta_erp10_salida_empresa").select("encendida, codigo_erp10, es_pruebas").eq("company_id", companyId).eq("account_id", co.account_id).maybeSingle();
  if (ez) return json({ error: `no se ha podido leer la salida a ERP10: ${ez.message}` }, 500);
  const empresa = Number(String(z?.codigo_erp10 ?? "").trim());
  if (!z?.encendida || !Number.isInteger(empresa) || empresa <= 0) {
    return json({ error: "La salida a ERP10 de esta sociedad está apagada o no tiene código de empresa: enciéndela y pon el código en Ajustes de la salida a ERP10." }, 409);
  }
  const { data: mo, error: em } = await srv.from("conta_erp10_libro_ingresos").select("modo, actividad, grupos").eq("company_id", companyId).eq("account_id", co.account_id).maybeSingle();
  if (em) return json({ error: `no se ha podido leer cómo lleva ERP10 la contabilidad: ${em.message}` }, 500);
  const modo = aModoSalida(mo);
  const actividad = Number(modo.actividad);
  if (modo.modo !== "libro_ingresos") return json({ error: "Esta empresa no la lleva ERP10 con el libro de ingresos: sus facturas salen con los asientos." }, 409);
  if (!Number.isInteger(actividad) || actividad <= 0) return json({ error: "Falta la actividad de ERP10. Ponla en Ajustes › Ejercicio › Salida a ERP10." }, 409);

  // SYN2b · Las recibidas del mes que faltan en ERP10. Para a la primera que no entra o no cuadra; la primera vez, en una empresa
  // que no es de pruebas, sale una sola (como las emitidas).
  if (b.recibidas === true) {
    try {
      const { lista: todasR, noSalen, conocidas } = await recibidasPorSalir(srv, co.account_id, companyId, mes);
      // Solo mirar (la pantalla lo enseña antes del botón): cuáles faltan, sin tocar ERP10. Llega con `ids: []` a propósito: una
      // función de antes del SYN2b no conoce `recibidas` y con ids vacíos no manda nada (no hay emitida con esos ids).
      if (b.contar === true) {
        const lista = todasR;
        return json({ ok: true, porSalir: lista.map((x) => ({ id: x.id, numero: x.numeroFactura, proveedor: x.proveedor.nombre, fecha: x.fecha, total: totalRecibida(x), tipo: x.tipo })), noSalen });
      }
      const lista = todasR.filter((x) => !pedidas || pedidas.has(x.id));
      if (!lista.length) return json({ ok: true, resultados: [], quedan: 0, noSalen, texto: noSalen.length ? `No sale ninguna recibida: ${noSalen.length} no pueden ir (se dice cuáles).` : "No queda ninguna recibida por salir de este mes." });
      const { data: antes } = await srv.from("conta_erp10_vinculo").select("id").eq("company_id", companyId).eq("account_id", co.account_id).eq("modo", "estimacion").eq("clase", "recibida").eq("origen", "sumied").limit(1);
      const salen = cuantasSalen({ pendientes: lista.length, yaSalioPorApi: (antes ?? []).length > 0, esPruebas: z.es_pruebas === true });
      const puerto = await clienteErp10(srv, co.account_id, companyId, { escribir: true });
      if (!puerto) return json({ error: "Faltan las claves de ERP10 de la cuenta: escríbelas en «Conexión con ERP10»." }, 404);
      const resultados: ResultadoRecibida[] = [];
      let hechas = 0;
      // ESP7 · El turno de la empresa: la salida sola y el botón no mandan recibidas a la vez.
      let turno: string | null = null;
      while (!(turno = await tomarTurno(srv, companyId, "boton")) && Date.now() - t0 < ESPERA_TURNO_MS) await new Promise((k) => setTimeout(k, 2000));
      if (!turno) return json({ error: "La salida sola está metiendo gastos en ERP10 ahora mismo: vuelve a pulsar en un par de minutos." }, 409);
      try {
        // Las que la salida sola ya empezó: pudo cortarse sin subir su PDF.
        const { data: aMedias } = await srv.from("conta_erp10_recibida_cola").select("invoice_id").eq("company_id", companyId).eq("account_id", co.account_id).in("estado", ["enviando", "fallo"]).limit(1000);
        const empezadas = new Set(((aMedias ?? []) as { invoice_id: string }[]).map((k) => k.invoice_id));
        for (const x of lista.slice(0, salen)) {
          if (resultados.length >= POR_LLAMADA || Date.now() - t0 > TOPE_MS) break;
          const m = await mandarYApuntar(srv, puerto.cliente, x, { companyId, empresa, conocidas, reintento: empezadas.has(x.id) });
          const r = m.r;
          resultados.push(r);
          if (m.entro) {
            if (!m.sinApuntar) hechas++;
            // ESP7 · Si su PDF no ha entrado, la salida sola lo repone.
            const q = comoQueda(m, x, empezadas.has(x.id));
            if (q.estado !== "fallo") await marcarRecibida(srv, x.id, q.estado, q.motivo);
          }
          if (r.estado === "no_pudo" || r.estado === "no_cuadra") break;
        }
      } finally { await soltarTurno(srv, companyId, turno); }
      console.log(JSON.stringify({ recibidas: true, salen, escritas: resultados.filter((r) => r.estado === "escrita").length, ya: resultados.filter((r) => r.estado === "ya_estaba").length, no_pudo: resultados.filter((r) => r.estado === "no_pudo").length, no_cuadra: resultados.filter((r) => r.estado === "no_cuadra").length }));
      return json({ ok: true, resultados, quedan: Math.max(0, lista.length - hechas), primeraSola: salen < lista.length, noSalen, empresa });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return json({ error: msg }, e instanceof FrenoErp10 ? 409 : 502);
    }
  }

  // API3 · Los OTROS ingresos y gastos del mes que faltan en ERP10 (uno por apunte, con su número de Sumied, sin PDF) y los BIENES de
  // inversión de Sumied. Mismas reglas que las recibidas: contar solo mira; para a la primera que no entra o no cuadra; la primera
  // vez en una empresa que no es de pruebas sale uno solo.
  if (b.otros === true) {
    try {
      const { lista: todosO, noSalen } = await otrosPorSalir(srv, co.account_id, companyId, mes);
      if (b.contar === true) return json({ ok: true, porSalir: todosO.map((x) => ({ id: x.id, numero: `${x.tipo === "ingreso" ? "Ingreso" : "Gasto"} ${x.numeroLibro}`, concepto: x.concepto, fecha: x.fecha, total: x.importe, tipo: x.tipo })), noSalen });
      const lista = todosO.filter((x) => !pedidas || pedidas.has(x.id));
      if (!lista.length) return json({ ok: true, resultados: [], quedan: 0, noSalen, texto: noSalen.length ? `No sale ningún otro movimiento: ${noSalen.length} no pueden ir (se dice cuáles).` : "No queda ningún otro ingreso ni gasto por salir de este mes." });
      const { data: antes } = await srv.from("conta_erp10_vinculo").select("id").eq("company_id", companyId).eq("account_id", co.account_id).eq("modo", "estimacion").in("clase", ["otro_gasto", "otro_ingreso"]).eq("origen", "sumied").limit(1);
      const salen = cuantasSalen({ pendientes: lista.length, yaSalioPorApi: (antes ?? []).length > 0, esPruebas: z.es_pruebas === true });
      const puerto = await clienteErp10(srv, co.account_id, companyId, { escribir: true });
      if (!puerto) return json({ error: "Faltan las claves de ERP10 de la cuenta: escríbelas en «Conexión con ERP10»." }, 404);
      const resultados: ResultadoOtro[] = [];
      let hechas = 0;
      for (const x of lista.slice(0, salen)) {
        if (resultados.length >= POR_LLAMADA * 2 || Date.now() - t0 > TOPE_MS) break;
        const act = x.actividadErp10;
        if (!act) { resultados.push({ numero: `${x.tipo} ${x.numeroLibro}`, estado: "no_pudo", motivo: "Su actividad no tiene número de ERP10: ponlo en Ajustes › Actividades." }); break; }
        const { r, entro } = await mandarOtro(puerto.cliente, x, { actividad: act, empresa });
        resultados.push(r);
        if (entro && r.numeroErp10) {
          hechas++;
          const { error: ev } = await srv.rpc("conta_erp10_vinculo_apuntar", {
            p_company: companyId, p_modo: "estimacion", p_clase: x.tipo === "ingreso" ? "otro_ingreso" : "otro_gasto", p_doc_tabla: "conta_otro_movimiento", p_doc_id: x.id, p_origen: "sumied",
            p_ejercicio: Number(x.fecha.slice(0, 4)), p_serie: null, p_actividad: act, p_numero: r.numeroErp10,
          });
          if (ev) r.motivo = `${r.motivo ? r.motivo + " · " : ""}Ha entrado en ERP10 pero no ha quedado apuntado en Sumied (${ev.message}). ${ev.code === "23505" ? "Ese número ya estaba unido a otro apunte borrado: avisa para limpiarlo." : "Pulsa otra vez: ERP10 lo reconoce y no lo repite."}`;
        }
        if (r.estado === "no_pudo" || r.estado === "no_cuadra") break;
      }
      console.log(JSON.stringify({ otros: true, salen, escritas: resultados.filter((r) => r.estado === "escrita").length, ya: resultados.filter((r) => r.estado === "ya_estaba").length, no_pudo: resultados.filter((r) => r.estado === "no_pudo").length, no_cuadra: resultados.filter((r) => r.estado === "no_cuadra").length }));
      return json({ ok: true, resultados, quedan: Math.max(0, lista.length - hechas), primeraSola: salen < lista.length, noSalen, empresa });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return json({ error: msg }, e instanceof FrenoErp10 ? 409 : 502);
    }
  }
  if (b.bienes === true) {
    // El turno de la empresa (el de las recibidas): dos pulsaciones a la vez leerían las dos «no está» y lo darían de alta dos veces.
    let turno: string | null = null;
    try {
      const { lista: todosB } = await bienesPorSalir(srv, co.account_id, companyId);
      const puerto = await clienteErp10(srv, co.account_id, companyId, { escribir: b.contar !== true });
      if (!puerto) return json({ error: "Faltan las claves de ERP10 de la cuenta: escríbelas en «Conexión con ERP10»." }, 404);
      if (b.contar !== true) {
        while (!(turno = await tomarTurno(srv, companyId, "boton")) && Date.now() - t0 < ESPERA_TURNO_MS) await new Promise((k) => setTimeout(k, 2000));
        if (!turno) return json({ error: "Se está escribiendo en ERP10 ahora mismo: vuelve a pulsar en un par de minutos." }, 409);
      }
      // Con el código de otro bien no sale, ni cuenta como «ya salió» (no levanta el freno de la primera vez).
      const { porSalir, noSalen: noSalenB, yaEstan } = await repartirBienes(puerto.cliente, todosB, empresa);
      const yaSalio = yaEstan > 0;
      const nombre = (x: { codigo: number; descripcion: string }) => `Bien ${x.codigo} · ${x.descripcion}`;
      if (b.contar === true) return json({ ok: true, porSalir: porSalir.map((x) => ({ id: x.id, numero: nombre(x), concepto: x.descripcion, fecha: x.fechaFuncionamiento, total: x.precio, tipo: "bien" })), noSalen: noSalenB, yaEstan });
      const lista = porSalir.filter((x) => !pedidas || pedidas.has(x.id));
      if (!lista.length) return json({ ok: true, resultados: [], quedan: 0, noSalen: noSalenB, texto: "No queda ningún bien de inversión por salir." });
      const salen = cuantasSalen({ pendientes: lista.length, yaSalioPorApi: yaSalio, esPruebas: z.es_pruebas === true });
      const resultados: ResultadoBien[] = [];
      let hechos = 0;
      for (const x of lista.slice(0, salen)) {
        if (resultados.length >= POR_LLAMADA || Date.now() - t0 > TOPE_MS) break;
        const act = x.actividadErp10;
        if (!act) { resultados.push({ numero: nombre(x), estado: "no_pudo", motivo: "Su actividad no tiene número de ERP10: ponlo en Ajustes › Actividades." }); break; }
        const { r, entro } = await mandarBien(puerto.cliente, x, { actividad: act, empresa });
        resultados.push(r);
        if (entro) hechos++;
        if (r.estado === "no_pudo" || r.estado === "no_cuadra") break;
      }
      console.log(JSON.stringify({ bienes: true, salen, escritas: resultados.filter((r) => r.estado === "escrita").length, ya: resultados.filter((r) => r.estado === "ya_estaba").length, no_pudo: resultados.filter((r) => r.estado === "no_pudo").length, no_cuadra: resultados.filter((r) => r.estado === "no_cuadra").length }));
      return json({ ok: true, resultados, quedan: Math.max(0, lista.length - hechos), primeraSola: salen < lista.length, noSalen: noSalenB, empresa });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return json({ error: msg }, e instanceof FrenoErp10 ? 409 : 502);
    } finally {
      if (turno) await soltarTurno(srv, companyId, turno);
    }
  }

  // SYN1 · «Rellenar sin_numero»: de las facturas del mes que salieron y no tienen su Numero de ERP10 en el vínculo, lo busca en ERP10
  // por su NumeroFactura (SOLO GET: no escribe nada en ERP10) y lo apunta con las dos huellas.
  if (b.numeros === true) {
    try {
      const { data: pend, error: ep } = await srv.from("conta_erp10_vinculo").select("doc_id").eq("account_id", co.account_id).eq("company_id", companyId)
        .eq("modo", "estimacion").eq("clase", "emitida").is("numero", null).eq("estado", "sin_numero");
      if (ep) return json({ error: `no se han podido leer los vínculos sin número: ${ep.message}` }, 500);
      const sin = new Set((pend ?? []).map((r: Fila) => String(r.doc_id)));
      const facturas = await facturasDelMes(srv, co.account_id, companyId, mes);
      const lista = libroDelMes(facturas.filter((f) => sin.has(f.id)), modo, "api").leidas;
      const puerto = await clienteErp10(srv, co.account_id, companyId, { escribir: false });
      if (!puerto) return json({ error: "Faltan las claves de ERP10 de la cuenta: escríbelas en «Conexión con ERP10»." }, 404);
      const rs = await buscarNumeros(puerto.cliente, lista, { actividad, tope: () => Date.now() - t0 > TOPE_MS });
      for (const r of rs) await apuntarVinculo(srv, companyId, r.vinculo);
      const encontradas = rs.filter((r) => r.estado === "encontrada").length;
      console.log(JSON.stringify({ numeros: rs.length, encontradas, no_esta: rs.filter((r) => r.estado === "no_esta").length, fallos: rs.filter((r) => r.estado === "fallo").length, quedan: lista.length - rs.length }));
      return json({ ok: true, resultados: rs.map(({ vinculo: _v, ...r }) => r), quedan: lista.length - rs.length });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return json({ error: msg }, e instanceof FrenoErp10 ? 409 : 502);
    }
  }

  // «Reintentar PDFs»: de las facturas del mes que salieron por la API, mira cuáles no tienen su PDF en ERP10 y se lo sube.
  // No escribe facturas ni toca el registro. Por trozos: devuelve `siguiente` (desde dónde seguir) o null al acabar.
  if (b.pdfs === true) {
    try {
      const desde = Math.max(0, Math.floor(num(b.desde)));
      const { data: sals, error: es } = await srv.from("conta_erp10_libro_salida").select("id").eq("account_id", co.account_id).eq("company_id", companyId).eq("mes", mes).eq("via", "api").is("retirada_en", null);
      if (es) return json({ error: `no se han podido leer las salidas por la API: ${es.message}` }, 500);
      const salidas = (sals ?? []).map((r: Fila) => String(r.id));
      const vivas = new Set<string>();
      for (let i = 0; i < salidas.length; i += 50) {
        for (const r of await todas((x, y) => srv.from("conta_erp10_libro_salida_factura").select("invoice_id").eq("account_id", co.account_id).eq("company_id", companyId).eq("estado", "salida").in("salida_id", salidas.slice(i, i + 50)).order("id").range(x, y), "las facturas que salieron por la API")) vivas.add(String(r.invoice_id));
      }
      const facturas = await facturasDelMes(srv, co.account_id, companyId, mes);
      const lista = libroDelMes(facturas.filter((f) => vivas.has(f.id)), modo, "api").leidas;
      const puerto = await clienteErp10(srv, co.account_id, companyId, { escribir: true });
      if (!puerto) return json({ error: "Faltan las claves de ERP10 de la cuenta: escríbelas en «Conexión con ERP10»." }, 404);
      const pdfs: ResultadoPdf[] = [];
      let k = desde;
      for (; k < lista.length && pdfs.length < POR_LLAMADA_PDFS && Date.now() - t0 < TOPE_MS; k++) {
        const x = lista[k];
        if (!x.pdf) { pdfs.push({ numero: x.numero, pdf: "fallo", motivo: "La factura no tiene PDF en Sumied." }); continue; }
        const { vinculo, ...rp } = await reintentarPdf(puerto.cliente, { numero: x.numero, fecha: x.fecha }, {
          actividad, empresa, leida: x,
          pdf: async () => { const { data: f, error: ep } = await srv.storage.from("conta-documentos").download(x.pdf!); return ep || !f ? null : new Uint8Array(await f.arrayBuffer()); },
        });
        await apuntarVinculo(srv, companyId, vinculo);
        pdfs.push(rp);
      }
      console.log(JSON.stringify({ pdfs: pdfs.length, subidos: pdfs.filter((r) => r.pdf === "subido").length, fallos: pdfs.filter((r) => r.pdf === "fallo").length, total: lista.length }));
      return json({ ok: true, pdfs, siguiente: k < lista.length ? k : null, total: lista.length });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return json({ error: msg }, e instanceof FrenoErp10 ? 409 : 502);
    }
  }

  try {
    // Lo que falta por salir: lo del mes menos lo que ya salió (Excel o API) y lo que ERP10 ya tiene (la última lectura).
    const facturas = await facturasDelMes(srv, co.account_id, companyId, mes);
    const ids = facturas.map((f) => f.id);
    const fuera = new Set<string>();
    for (let i = 0; i < ids.length; i += 100) {
      const trozo = ids.slice(i, i + 100);
      const [v, k] = await Promise.all([
        todas((x, y) => srv.from("conta_erp10_libro_salida_factura").select("invoice_id").eq("account_id", co.account_id).eq("company_id", companyId).eq("estado", "salida").in("invoice_id", trozo).order("id").range(x, y), "lo que ya salió"),
        todas((x, y) => srv.from("conta_estimacion_erp10").select("documento_id").eq("account_id", co.account_id).eq("company_id", companyId).eq("tipo", "emitida").in("documento_id", trozo).order("id").range(x, y), "lo que ya tiene ERP10"),
      ]);
      for (const r of v) fuera.add(String(r.invoice_id));
      for (const r of k) fuera.add(String(r.documento_id));
    }
    const libro = libroDelMes(facturas.filter((f) => !fuera.has(f.id) && (!pedidas || pedidas.has(f.id))), modo, "api");
    if (!libro.leidas.length) return json({ ok: true, resultados: [], quedan: 0, noSalen: libro.noSalen, texto: libro.noSalen.length ? `No sale nada: ${libro.noSalen.length} facturas no pueden ir (se dice cuáles).` : "No queda nada por salir de este mes." });
    const sinGrupo = porQueNoSale({ ...libro, noSalen: [] }, modo);
    if (sinGrupo) return json({ error: sinGrupo }, 409);

    // La primera vez, en una empresa que no es de pruebas, sale una sola.
    const { data: antes } = await srv.from("conta_erp10_libro_salida").select("id").eq("company_id", companyId).eq("account_id", co.account_id).eq("via", "api").is("retirada_en", null).limit(1);
    const salen = cuantasSalen({ pendientes: libro.leidas.length, yaSalioPorApi: (antes ?? []).length > 0, esPruebas: z.es_pruebas === true });
    const primeraSola = salen < libro.leidas.length;

    const puerto = await clienteErp10(srv, co.account_id, companyId, { escribir: true });
    if (!puerto) return json({ error: "Faltan las claves de ERP10 de la cuenta: escríbelas en «Conexión con ERP10»." }, 404);
    const erp10 = puerto.cliente;

    const resultados: Resultado[] = [];
    const apuntar: { invoice_id: string; huella: string }[] = [];
    let vistas = 0;
    const hechas: LeidaLibro[] = [];
    // VEN2 · El turno de la empresa: el botón, la salida sola y las ventas en papel piden número en el mismo libro.
    let turno: string | null = null;
    while (!(turno = await tomarTurno(srv, companyId, "boton")) && Date.now() - t0 < ESPERA_TURNO_MS) await new Promise((k) => setTimeout(k, 2000));
    if (!turno) return json({ error: "La salida sola está escribiendo en ERP10 ahora mismo: vuelve a pulsar en un par de minutos." }, 409);
    try {
      for (const x of libro.leidas.slice(0, salen)) {
        if (vistas++ >= POR_LLAMADA || Date.now() - t0 > TOPE_MS) break;
        const { r, entro, vinculo } = await mandarUna(erp10, x, {
          actividad, empresa,
          pdf: async () => { if (!x.pdf) return null; const { data: f, error: ep } = await srv.storage.from("conta-documentos").download(x.pdf); return ep || !f ? null : new Uint8Array(await f.arrayBuffer()); },
        });
        resultados.push(r);
        await apuntarVinculo(srv, companyId, vinculo);
        if (entro) { apuntar.push({ invoice_id: x.id, huella: await huellaLibro(x, modo) }); hechas.push(x); }
        if (r.estado === "no_pudo" || r.estado === "no_cuadra") break;
      }
    } finally { await soltarTurno(srv, companyId, turno); }

    // Lo que ha entrado queda apuntado como las del Excel (con la sesión de quien pulsa). Si esto falla, lo escrito sigue en ERP10
    // y la siguiente llamada lo encuentra por su número de factura: no se escribe otra vez.
    let apuntado: string | null = null;
    let sinApuntar: string | null = null;
    if (apuntar.length) {
      const { data: ap, error: eap } = await sb.rpc("conta_erp10_libro_apuntar", { p_company: companyId, p_mes: mes, p_via: "api", p_fichero: null, p_facturas: apuntar, p_quien_nombre: quien });
      if (eap) sinApuntar = `Han entrado en ERP10 ${apuntar.length} facturas pero no han quedado apuntadas en Sumied (${eap.message}). Pulsa otra vez: ERP10 las reconoce por su número y no las repite.`;
      else apuntado = String((ap as { texto?: string } | null)?.texto ?? "");
    }
    const quedan = libro.leidas.length - hechas.length;
    console.log(JSON.stringify({ salen, escritas: resultados.filter((r) => r.estado === "escrita").length, ya: resultados.filter((r) => r.estado === "ya_estaba").length, no_pudo: resultados.filter((r) => r.estado === "no_pudo").length, quedan }));
    return json({ ok: true, resultados, quedan: Math.max(0, quedan), primeraSola, apuntado, sinApuntar, noSalen: libro.noSalen, empresa });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.log(JSON.stringify({ fallo: e instanceof FrenoErp10 ? "freno" : "erp10" }));
    return json({ error: msg }, e instanceof FrenoErp10 ? 409 : 502);
  }
});
