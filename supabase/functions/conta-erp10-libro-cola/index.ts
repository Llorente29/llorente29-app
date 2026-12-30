// supabase/functions/conta-erp10-libro-cola/index.ts
//
// SYN2 (17/12) · LAS FACTURAS EMITIDAS DE UN AUTÓNOMO SALEN SOLAS A ERP10 (libro de ingresos, estimación). La despierta, cada minuto y
// solo si hay algo, conta_erp10_libro_despertar (cron, con el cron_secret del Vault), como conta-erp10-cola en las sociedades. Coge lo
// que le toca (conta_erp10_libro_pendientes: empresas con la salida a ERP10 encendida Y el interruptor «sola» encendido, nunca un mes
// bloqueado) y lo saca con LA MISMA PIEZA que el botón (mandarUna, de API1): busca por NumeroFactura antes de escribir, escribe, lee de
// vuelta, sube el PDF y apunta el vínculo SYN1. Lo que entra se apunta como «api» (conta_erp10_libro_apuntar_sola).
// Frenos: demo, claves de ERP10, y en una empresa que no es de pruebas la PRIMERA vez sale una sola (cuantasSalen).
// Lo que falla vuelve a los 5 minutos, hasta 3; después, parada con su motivo (conta_erp10_libro_cola). Sin sesión: verify_jwt = false
// y x-cron-secret. En el registro, solo recuentos.
// ESP7 (22/12) · Con { recibidas: true } en el cuerpo (conta_erp10_recibidas_despertar, cada cinco minutos y solo si hay algo), las
// RECIBIDAS guardadas en los libros, en las empresas con «recibidas solas» encendido: _shared/erp10RecibidasCola.ts. Aparte de las emitidas.
// VEN2 (30/12) · Con { ventas: true } (conta_venta_papel_despertar, cada cinco minutos y solo si hay algo), las VENTAS que un cliente manda en papel y
// alguien ha dado por buenas (conta_venta_papel): _shared/erp10VentasPapel.ts. No son facturas de Sumied: vuelven a Sumied con la traída de libros.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10 } from "../_shared/erp10Despacho.ts";
import { FrenoErp10 } from "../_shared/erp10Cliente.ts";
import { aModoSalida, huellaLibro, libroDelMes, porQueNoSale } from "../_shared/erp10LibroIngresos.ts";
import { cuantasSalen, mandarUna } from "../_shared/erp10LibroApi.ts";
import { apuntarVinculo, facturasDelMes } from "../_shared/erp10LibroLeer.ts";
import { buscarNumeros } from "../_shared/erp10VinculoNumeros.ts";
import { soltarTurno, tomarTurno } from "../_shared/erp10Puerto.ts";
import { subirPdfRecibida } from "../_shared/erp10RecibidaApi.ts";
import { mandarYApuntar, marcarRecibida, pasadaDeRecibidas, pdfDeRecibida, type PendienteRecibida, type SinPdfRecibida } from "../_shared/erp10RecibidasCola.ts";
import { recibidasPorSalir } from "../_shared/erp10RecibidasLeer.ts";
import { mandarVenta, type VentaLeida } from "../_shared/erp10VentasPapel.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const POR_PASADA = 12;
const TOPE_MS = 110_000;
/** ESP7 · Recibidas por pasada: comprimir cada PDF gasta CPU y la función tiene 2 s (ESP2). */
const RECIBIDAS_POR_PASADA = 3;
/** VEN2 · Ventas por pasada: cada una lee el año entero dos veces y sube su PDF. */
const VENTAS_POR_PASADA = 3;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Pendiente = { invoice_id: string; account_id: string; company_id: string; mes: string };

/** ESP7 · Una pasada de las recibidas, con sus puertos de verdad. */
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function recibidas(srv: any, t0: number) {
  const leer = async (fn: string, limite: number) => {
    const { data, error } = await srv.rpc(fn, { p_limite: limite });
    if (error) throw new Error(`no se ha podido leer la cola de recibidas (${fn}): ${error.message}`);
    return data ?? [];
  };
  return await pasadaDeRecibidas({
    pendientes: async (n) => (await leer("conta_erp10_recibidas_pendientes", n)) as PendienteRecibida[],
    sinPdf: async (n) => (await leer("conta_erp10_recibidas_sin_pdf", n)) as SinPdfRecibida[],
    marcar: (id, estado, motivo, contar) => marcarRecibida(srv, id, estado, motivo, contar),
    turno: async (companyId) => {
      const t = await tomarTurno(srv, companyId, "cola");
      return t ? { soltar: () => soltarTurno(srv, companyId, t) } : null;
    },
    empresa: async (companyId, accountId) => {
      if (!(await cuentaPuedeSalir(srv, accountId))) return null;
      const { data: z } = await srv.from("conta_erp10_salida_empresa").select("encendida, recibidas_solas, codigo_erp10, es_pruebas").eq("company_id", companyId).eq("account_id", accountId).maybeSingle();
      const empresa = Number(String(z?.codigo_erp10 ?? "").trim());
      if (!z?.encendida || !z?.recibidas_solas || !Number.isInteger(empresa) || empresa <= 0) return null;
      const puerto = await clienteErp10(srv, accountId, companyId, { escribir: true });
      if (!puerto) return null;
      return {
        esPruebas: z.es_pruebas === true,
        yaSalio: async () => {
          const { data, error } = await srv.from("conta_erp10_vinculo").select("id").eq("company_id", companyId).eq("account_id", accountId).eq("modo", "estimacion").eq("clase", "recibida").eq("origen", "sumied").limit(1);
          if (error) throw new Error(`no se ha podido leer lo que ya ha salido: ${error.message}`);
          return (data ?? []).length > 0;
        },
        delMes: (mes) => recibidasPorSalir(srv, accountId, companyId, mes),
        sinTocar: async (id) => {
          const [f, g] = await Promise.all([
            srv.from("supplier_invoice").select("updated_at").eq("id", id).eq("account_id", accountId).maybeSingle(),
            srv.from("conta_estimacion_grupo").select("cambiado_en").eq("documento_id", id).eq("documento", "recibida").eq("account_id", accountId).maybeSingle(),
          ]);
          if (f.error || g.error) throw new Error(`no se ha podido volver a leer la factura: ${(f.error ?? g.error)?.message}`);
          return !!f.data && !!g.data && Date.parse(f.data.updated_at) < t0 && Date.parse(g.data.cambiado_en) < t0;
        },
        mandar: (x, conocidas, reintento) => mandarYApuntar(srv, puerto.cliente, x, { companyId, empresa, conocidas, reintento }),
        subirPdf: async (x) => await subirPdfRecibida(puerto.cliente, { ejercicio: x.ejercicio, empresa, actividad: x.actividad, numero: x.numero, nombre: x.numero_factura, bytes: await pdfDeRecibida(srv, x.ruta) }),
      };
    },
  }, { limite: RECIBIDAS_POR_PASADA, tope: () => Date.now() - t0 > TOPE_MS });
}

type PendienteVenta = { id: string; account_id: string; company_id: string; venta: VentaLeida; file_bucket: string; file_path: string; reintento: boolean; otras: string[] | null; son_dos: boolean; cambiada_en: string };

/** VEN2 · Una pasada de las ventas en papel. De una en una; si una falla o se para, no sale otra de esa empresa en esta pasada. */
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ventas(srv: any, t0: number) {
  const r = { entradas: 0, ya_estaban: 0, sin_pdf: 0, fallos: 0, paradas: 0, saltadas: 0 };
  const { data, error } = await srv.rpc("conta_venta_papel_pendientes", { p_limite: VENTAS_POR_PASADA });
  if (error) throw new Error(`no se ha podido leer la cola de ventas: ${error.message}`);
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
  const quietas = new Set<string>();
  for (const p of (data ?? []) as PendienteVenta[]) {
    if (Date.now() - t0 > TOPE_MS) break;
    if (quietas.has(p.company_id)) { r.saltadas++; continue; }
    let turno: string | null = null;
    const marcar = async (estado: string, o: { motivo?: string; numero?: number; actividad?: number; escrita?: boolean } = {}) => {
      const { error: e } = await srv.rpc("conta_venta_papel_marcar", { p_id: p.id, p_estado: estado, p_motivo: o.motivo ?? null, p_numero: o.numero ?? null, p_actividad: o.actividad ?? null, p_escrita: o.escrita ?? false });
      if (e) throw new Error(`no se ha podido apuntar cómo va la venta: ${e.message}`);
    };
    try {
      if (!(await cuentaPuedeSalir(srv, p.account_id))) { r.saltadas++; continue; }
      const { data: z } = await srv.from("conta_erp10_salida_empresa").select("encendida, codigo_erp10").eq("company_id", p.company_id).eq("account_id", p.account_id).maybeSingle();
      const empresa = Number(String(z?.codigo_erp10 ?? "").trim());
      if (!z?.encendida || !Number.isInteger(empresa) || empresa <= 0) { r.saltadas++; continue; }
      turno = await tomarTurno(srv, p.company_id, "cola");
      if (!turno) { r.saltadas++; quietas.add(p.company_id); continue; }
      const puerto = await clienteErp10(srv, p.account_id, p.company_id, { escribir: true });
      if (!puerto) { r.saltadas++; continue; }
      // Se reserva antes de escribir, y solo si nadie la ha tocado desde que se leyó la cola: ni dos pasadas a la vez, ni un reintento antes de hora.
      const { data: mia, error: er } = await srv.rpc("conta_venta_papel_reservar", { p_id: p.id, p_cambiada_en: p.cambiada_en });
      if (er) throw new Error(`no se ha podido reservar la venta: ${er.message}`);
      if (mia !== true) { r.saltadas++; quietas.add(p.company_id); continue; }
      const res = await mandarVenta(puerto.cliente, p.venta, {
        empresa, hoy, reintento: p.reintento, otras: p.otras ?? [], sonDos: p.son_dos === true,
        antes: async () => { const { error: ea } = await srv.rpc("conta_venta_papel_alta", { p_id: p.id }); if (ea) throw new Error(`no se ha podido apuntar que sale: ${ea.message}`); },
        pdf: async () => { const { data: f, error: ep } = await srv.storage.from(p.file_bucket).download(p.file_path); return ep || !f ? null : new Uint8Array(await f.arrayBuffer()); },
      });
      const estado = res.estado === "ya_estaba" ? "entrada" : res.estado === "entrada" && res.sinPdf ? "sin_pdf" : res.estado;
      await marcar(estado, { ...res, escrita: res.estado !== "ya_estaba" });
      if (res.estado === "ya_estaba") r.ya_estaban++; else if (estado === "sin_pdf") r.sin_pdf++; else if (estado === "entrada") r.entradas++;
      else { quietas.add(p.company_id); if (estado === "parada") r.paradas++; else r.fallos++; }
    } catch (e) {
      r.fallos++; quietas.add(p.company_id);
      console.error(`conta-erp10-libro-cola · ventas · ${e instanceof FrenoErp10 ? "freno" : "erp10"}`);
      await marcar("fallo", { motivo: e instanceof Error ? e.message : String(e) }).catch(() => {});
    } finally { if (turno) await soltarTurno(srv, p.company_id, turno); }
  }
  return r;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  if (!esperado || (req.headers.get("x-cron-secret") ?? "") !== esperado) return json({ error: "no autorizado" }, 401);

  const t0 = Date.now();
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  let cuerpo: { recibidas?: unknown; ventas?: unknown } | null = null;
  try { cuerpo = await req.json(); } catch { /* vacío: las emitidas */ }
  if (cuerpo?.recibidas === true) {
    try {
      const r = await recibidas(srv, t0);
      console.log(`conta-erp10-libro-cola · recibidas · ${JSON.stringify(r)}`);
      return json(r);
    } catch (e) {
      console.error(`conta-erp10-libro-cola · recibidas · ${e instanceof Error ? e.message : String(e)}`);
      return json({ error: "no se ha podido sacar la cola de recibidas" }, 500);
    }
  }
  if (cuerpo?.ventas === true) {
    try {
      const r = await ventas(srv, t0);
      console.log(`conta-erp10-libro-cola · ventas · ${JSON.stringify(r)}`);
      return json(r);
    } catch (e) {
      console.error(`conta-erp10-libro-cola · ventas · ${e instanceof Error ? e.message : String(e)}`);
      return json({ error: "no se ha podido sacar la cola de ventas" }, 500);
    }
  }
  const r = { escritas: 0, ya_estaban: 0, fallos: 0, paradas: 0, saltadas: 0, numeros: 0 };
  try {
    const { data, error } = await srv.rpc("conta_erp10_libro_pendientes", { p_limite: POR_PASADA });
    if (error) throw new Error(`no se ha podido leer la cola: ${error.message}`);
    const grupos = new Map<string, Pendiente[]>();
    for (const p of (data ?? []) as Pendiente[]) grupos.set(`${p.company_id}|${p.mes}`, [...(grupos.get(`${p.company_id}|${p.mes}`) ?? []), p]);

    for (const [, ps] of grupos) {
      if (Date.now() - t0 > TOPE_MS) break;
      const { account_id: accountId, company_id: companyId, mes } = ps[0];
      let turno: string | null = null;
      const marcar = (id: string, estado: string, e?: string) => srv.rpc("conta_erp10_libro_cola_marcar", { p_invoice: id, p_estado: estado, p_error: e ?? null });
      try {
        if (!(await cuentaPuedeSalir(srv, accountId))) { r.saltadas += ps.length; continue; }
        const { data: z } = await srv.from("conta_erp10_salida_empresa").select("encendida, libro_sola, codigo_erp10, es_pruebas").eq("company_id", companyId).eq("account_id", accountId).maybeSingle();
        const empresa = Number(String(z?.codigo_erp10 ?? "").trim());
        if (!z?.encendida || !z?.libro_sola || !Number.isInteger(empresa) || empresa <= 0) { r.saltadas += ps.length; continue; }
        const { data: mo } = await srv.from("conta_erp10_libro_ingresos").select("modo, actividad, grupos").eq("company_id", companyId).eq("account_id", accountId).maybeSingle();
        const modo = aModoSalida(mo);
        const actividad = Number(modo.actividad);
        if (modo.modo !== "libro_ingresos" || !Number.isInteger(actividad) || actividad <= 0) { r.saltadas += ps.length; continue; }
        const puerto = await clienteErp10(srv, accountId, companyId, { escribir: true });
        if (!puerto) { r.saltadas += ps.length; continue; }

        // VEN2 · Un solo escritor por empresa: las recibidas y las ventas en papel ya cogían el turno, y aquí se pide número en el mismo libro.
        turno = await tomarTurno(srv, companyId, "cola");
        if (!turno) { r.saltadas += ps.length; continue; }

        const ids = new Set(ps.map((p) => p.invoice_id));
        const libro = libroDelMes((await facturasDelMes(srv, accountId, companyId, mes)).filter((f) => ids.has(f.id)), modo, "api");
        // Lo que ERP10 no admite se queda parado con su motivo (si no, la cola lo cogería para siempre).
        for (const n of libro.noSalen) { await marcar(n.id, "parada", n.porque); r.paradas++; }
        const sinGrupo = porQueNoSale({ ...libro, noSalen: [] }, modo);
        if (sinGrupo) { for (const x of libro.leidas) { await marcar(x.id, "parada", sinGrupo); r.paradas++; } continue; }

        const { data: antes } = await srv.from("conta_erp10_libro_salida").select("id").eq("company_id", companyId).eq("account_id", accountId).eq("via", "api").is("retirada_en", null).limit(1);
        const salen = cuantasSalen({ pendientes: libro.leidas.length, yaSalioPorApi: (antes ?? []).length > 0, esPruebas: z.es_pruebas === true });
        const hechas: { invoice_id: string; huella: string }[] = [];
        for (const x of libro.leidas.slice(0, salen)) {
          if (Date.now() - t0 > TOPE_MS) break;
          await marcar(x.id, "enviando");
          const { r: res, entro, vinculo } = await mandarUna(puerto.cliente, x, {
            actividad, empresa,
            pdf: async () => { if (!x.pdf) return null; const { data: f, error: ep } = await srv.storage.from("conta-documentos").download(x.pdf); return ep || !f ? null : new Uint8Array(await f.arrayBuffer()); },
          });
          await apuntarVinculo(srv, companyId, vinculo);
          if (entro) {
            hechas.push({ invoice_id: x.id, huella: await huellaLibro(x, modo) });
            res.estado === "ya_estaba" ? r.ya_estaban++ : r.escritas++;
            // Una que entró pero no cuadra se apunta (ya está en ERP10: no se repite) y se avisa en el registro.
            const { error: ea } = await srv.rpc("conta_erp10_libro_apuntar_sola", { p_company: companyId, p_mes: mes, p_facturas: [hechas[hechas.length - 1]] });
            if (ea) console.error(`conta-erp10-libro-cola · entró en ERP10 y no quedó apuntada (${ea.message})`);
            else await marcar(x.id, "hecha");
            if (res.estado === "no_cuadra") { await marcar(x.id, "parada", res.motivo ?? "ERP10 la guarda distinta."); r.paradas++; }
          } else {
            await marcar(x.id, "fallo", res.motivo ?? "No ha podido salir."); r.fallos++;
          }
          if (res.estado === "no_pudo" || res.estado === "no_cuadra") break; // para a la primera que falle, como el botón
        }
      } catch (e) {
        r.fallos++;
        const motivo = e instanceof Error ? e.message : String(e);
        for (const p of ps) await marcar(p.invoice_id, "fallo", motivo);
        console.error(`conta-erp10-libro-cola · ${e instanceof FrenoErp10 ? "freno" : "erp10"}`);
      } finally { if (turno) await soltarTurno(srv, companyId, turno); }
    }

    // «Rellenar sin_numero», solo, y SOLO LECTURA (GET a ERP10): los vínculos de estimación que salieron antes de guardarse su Numero.
    // Va aparte del interruptor «sola» (no escribe nada), pero con la misma exigencia: salida a ERP10 encendida y su código.
    if (Date.now() - t0 < TOPE_MS) {
      const { data: sin } = await srv.from("conta_erp10_vinculo").select("account_id, company_id, doc_id").eq("modo", "estimacion").eq("clase", "emitida").eq("estado", "sin_numero").is("numero", null).limit(40);
      const porEmpresa = new Map<string, string[]>();
      for (const v of (sin ?? []) as { company_id: string; doc_id: string }[]) porEmpresa.set(v.company_id, [...(porEmpresa.get(v.company_id) ?? []), v.doc_id]);
      for (const [companyId, docIds] of porEmpresa) {
        if (Date.now() - t0 > TOPE_MS) break;
        try {
          const accountId = (sin as { account_id: string; company_id: string }[]).find((v) => v.company_id === companyId)!.account_id;
          if (!(await cuentaPuedeSalir(srv, accountId))) continue;
          const { data: z } = await srv.from("conta_erp10_salida_empresa").select("encendida, codigo_erp10").eq("company_id", companyId).eq("account_id", accountId).maybeSingle();
          if (!z?.encendida || !(Number(String(z.codigo_erp10 ?? "").trim()) > 0)) continue;
          const { data: mo } = await srv.from("conta_erp10_libro_ingresos").select("modo, actividad, grupos").eq("company_id", companyId).eq("account_id", accountId).maybeSingle();
          const modo = aModoSalida(mo);
          const actividad = Number(modo.actividad);
          if (modo.modo !== "libro_ingresos" || !Number.isInteger(actividad) || actividad <= 0) continue;
          const puerto = await clienteErp10(srv, accountId, companyId, { escribir: false });
          if (!puerto) continue;
          const { data: fechas } = await srv.from("customer_invoice").select("id, issue_date").eq("account_id", accountId).eq("company_id", companyId).in("id", docIds);
          const meses = [...new Set((fechas ?? []).map((f: { issue_date: string }) => String(f.issue_date).slice(0, 7) + "-01"))];
          const sinSet = new Set(docIds);
          for (const mes of meses) {
            const lista = libroDelMes((await facturasDelMes(srv, accountId, companyId, mes)).filter((f) => sinSet.has(f.id)), modo, "api").leidas;
            const rs = await buscarNumeros(puerto.cliente, lista, { actividad, tope: () => Date.now() - t0 > TOPE_MS });
            for (const x of rs) { await apuntarVinculo(srv, companyId, x.vinculo); if (x.estado === "encontrada") r.numeros++; }
          }
        } catch (e) {
          console.error(`conta-erp10-libro-cola · números sin rellenar (${e instanceof FrenoErp10 ? "freno" : "erp10"})`);
        }
      }
    }
    console.log(`conta-erp10-libro-cola · ${JSON.stringify(r)}`);
    return json(r);
  } catch (e) {
    console.error(`conta-erp10-libro-cola · ${e instanceof Error ? e.message : String(e)}`);
    return json({ error: "no se ha podido sacar la cola" }, 500);
  }
});
