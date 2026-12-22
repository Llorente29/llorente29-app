// supabase/functions/conta-erp10-alta-bloque/index.ts
//
// ALT7c2 (19/12) · LA NOCHE DEL ALTA EN BLOQUE de los autónomos en verde (autonomos/alta_erp10/ALT7_especificacion.md §2.3, §4–§6).
// La despierta el cron (conta_alta_bloque_despertar, cada 3 minutos de 00:00 a 02:45 de Madrid, con x-cron-secret del Vault) y SOLO si hay un
// ítem que reservar. Cada vuelta: reserva el siguiente ítem del lote (conta_alta_bloque_reservar), hace los pasos que le faltan con el mismo
// cuerpo que el alta de día (hacerAlta, _shared/erp10AltaHacer.ts), apunta el resultado (conta_alta_bloque_apuntar, con su causa del catálogo
// cerrado) y, si no han pasado 40 s, coge otro. A los 135 s corta y apunta «cortada».
//
// ERP10 SOLO SE LEE: el cliente es clienteErp10Alta (solo GET). Se escribe en Sumied con la clave de servicio: el alta por ALT2 (con el ítem
// como «en prueba»: la salida nace APAGADA y no sale nada a ERP10) y el traer por conta_alta_bloque_traer (el pase de la noche).
// Un ítem puede repartirse en varias vueltas: lo ya hecho (pasos) se salta, y si el alta ya está hecha NO se vuelve a llamar a ALT2 (la
// empresa se recupera del ítem o de la salida en prueba).
// En el registro, solo { item, codigo, paso, causa, recuentos }: ni nombres, ni NIF, ni importes.
// verify_jwt = false (el secreto del cron se comprueba aquí).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { FRASES, FrenoErp10 } from "../_shared/erp10Cliente.ts";
import { clienteErp10Alta } from "../_shared/erp10Despacho.ts";
import { hacerAlta, type FuncionTraer, type NombrePaso, type PasoHecho, type SalidaAlta } from "../_shared/erp10AltaHacer.ts";
import { causaDe, causaDeError, siLasClavesValen, type Veredicto } from "../_shared/erp10AltaCausa.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOPE_MS = 40_000; // no se empieza otro ítem pasados 40 s
const TOPE_OTRO_MS = 15_000; // lo que se espera a que abra otro código del despacho (LOTE22)
const LIMITE_MS = 135_000; // la función muere a los 150 s: antes, se corta y se apunta «cortada»
const LECTURA_MS = 90_000; // el día tiene 120 s; de noche 90 para que las escrituras quepan
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Reserva = { item_id: string; lote_id: string; despacho: string; codigo: string; regimen: string; pasos: Partial<Record<NombrePaso, PasoHecho>>; company_id: string | null; ok_por: string; ok_por_nombre: string };
const NOMBRES: NombrePaso[] = ["alta", "recibidas", "ingresos", "bienes"];

/** Solo los pasos que cambian: un paso ya hecho no se baja a «no hecho» porque esta vuelta no llegara a él. */
function pasosNuevos(antes: Partial<Record<NombrePaso, PasoHecho>>, ahora: Record<NombrePaso, PasoHecho>) {
  const r: Partial<Record<NombrePaso, PasoHecho>> = {};
  for (const p of NOMBRES) if (ahora[p].ok || !antes[p]?.ok) r[p] = ahora[p];
  return r;
}

/**
 * ¿Abre ERP10 otro código del despacho, de los que ya están en Sumied, con las mismas claves? Solo entra y lee su NIF; prueba dos, con tope:
 * va fuera del reloj del ítem y no puede dejarlo sin apuntar. «no» solo si ERP10 dice también de ese que las claves no valen.
 */
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function otroCodigoAbre(srv: any, it: Reserva, t0: number): Promise<"abre" | "no" | "no_se_sabe"> {
  const { data, error } = await srv.from("conta_erp10_salida_empresa").select("codigo_erp10").eq("account_id", it.despacho).not("codigo_erp10", "is", null).neq("codigo_erp10", it.codigo).order("codigo_erp10").limit(2);
  let r: "no" | "no_se_sabe" = error ? "no_se_sabe" : "no";
  for (const f of (data ?? []) as { codigo_erp10: string }[]) {
    if (Date.now() - t0 > LIMITE_MS - TOPE_OTRO_MS) return "no_se_sabe";
    const prueba = clienteErp10Alta(srv, it.despacho, String(f.codigo_erp10).trim())
      .then(async (c) => { if (!c) return "no" as const; await c.empresaAbierta(); return "abre" as const; })
      .catch((e: unknown) => (e instanceof FrenoErp10 && e.message === FRASES.claves ? "no" as const : "no_se_sabe" as const));
    const x = await Promise.race([prueba, new Promise<"no_se_sabe">((ok) => setTimeout(() => ok("no_se_sabe"), TOPE_OTRO_MS))]);
    if (x === "abre") return x;
    if (x === "no_se_sabe") r = x;
  }
  return r;
}

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function vuelta(srv: any, it: Reserva, t0: number): Promise<{ estado: string; causa: string | null }> {
  // La empresa del alta ya hecha: el ítem la guarda (ALT2 la apunta en su misma transacción); si no, la salida en prueba de este ítem.
  let companyId = it.company_id;
  if (!companyId) {
    const { data } = await srv.from("conta_erp10_salida_empresa").select("company_id").eq("en_prueba_item", it.item_id).maybeSingle();
    companyId = (data as { company_id?: string } | null)?.company_id ?? null;
  }
  const pasos = { ...it.pasos };
  if (companyId && !pasos.alta?.ok) pasos.alta = { ok: true, n: 1 };

  let veredicto: Veredicto;
  let nuevos: Partial<Record<NombrePaso, PasoHecho>> = {};
  let company: string | null = companyId;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const apuntaCorte = new Promise<"corte">((r) => { reloj = setTimeout(() => r("corte"), Math.max(1000, LIMITE_MS - (Date.now() - t0))); });
  try {
    if (!(await cuentaPuedeSalir(srv, it.despacho))) {
      veredicto = { tipo: "fallo", causa: "cuenta_demo", texto: "La cuenta del despacho es de demostración o está pausada: no se entra en ERP10.", pasajero: false };
    } else {
      const c = await clienteErp10Alta(srv, it.despacho, it.codigo);
      if (!c) veredicto = { tipo: "fallo", causa: "erp10_claves", texto: "El despacho no tiene las claves de ERP10 puestas.", pasajero: false };
      else {
        const hecho = hacerAlta({
          srv, cliente: c, quien: it.ok_por, quienNombre: it.ok_por_nombre, topeLecturaMs: LECTURA_MS, pasos, companyId, enPruebaItem: it.item_id,
          rpcTraer: (fn: FuncionTraer, args) => srv.rpc("conta_alta_bloque_traer", { p_item: it.item_id, p_funcion: fn, p_args: args }),
          leerActividades: (company: string) => srv.from("company_activity").select("id, iae_code, description, ended_on, erp10_number").eq("company_id", company),
        }, { despacho: it.despacho, codigo: it.codigo, accion: "dar_de_alta", regimen: it.regimen });
        const s: SalidaAlta | "corte" = await Promise.race([hecho, apuntaCorte]);
        if (s === "corte") veredicto = { tipo: "fallo", causa: "cortada", texto: "La vuelta se acercó al límite de tiempo y se cortó.", pasajero: true };
        else {
          veredicto = causaDe(s);
          nuevos = pasosNuevos(pasos, s.resultado.pasos);
          company = s.resultado.company_id ?? company;
        }
      }
    }
  } catch (e) {
    veredicto = causaDeError(e);
    console.error(`conta-erp10-alta-bloque · ${e instanceof Error ? e.name : "error"}`);
  } finally { clearTimeout(reloj); }
  // LOTE22 · Antes de decir que no valen las claves (frena el lote entero), se prueba con otro código del despacho que ya está en Sumied.
  if (veredicto.tipo === "fallo" && veredicto.causa === "erp10_claves") veredicto = siLasClavesValen(veredicto, await otroCodigoAbre(srv, it, t0));
  const resultado: Record<string, unknown> = { pasos: nuevos, ...(company ? { company_id: company } : {}) };
  if (veredicto.tipo === "fallo") resultado.fallo = { causa: veredicto.causa, texto: veredicto.texto, pasajero: veredicto.pasajero };
  if (veredicto.tipo === "saltado") resultado.saltado = { causa: veredicto.causa, texto: veredicto.texto };
  const { data, error } = await srv.rpc("conta_alta_bloque_apuntar", { p_item: it.item_id, p_resultado: resultado });
  if (error) throw new Error(`no se ha podido apuntar (${error.code ?? "?"})`);
  const recuentos = Object.fromEntries(NOMBRES.map((p) => [p, (nuevos[p] ?? pasos[p])?.n ?? 0]));
  const estado = String((data as { estado?: string } | null)?.estado ?? "?");
  const causa = veredicto.tipo === "ok" ? null : veredicto.causa;
  console.log(JSON.stringify({ item: it.item_id, codigo: it.codigo, paso: NOMBRES.find((p) => !(nuevos[p] ?? pasos[p])?.ok) ?? "hecho", causa, recuentos }));
  return { estado, causa };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  if (!esperado || (req.headers.get("x-cron-secret") ?? "") !== esperado) return json({ error: "no autorizado" }, 401);
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const t0 = Date.now();
  const r = { items: 0, en_prueba: 0, pendientes: 0, fallos: 0, saltados: 0 };
  try {
    while (Date.now() - t0 < TOPE_MS) {
      const { data, error } = await srv.rpc("conta_alta_bloque_reservar", {});
      if (error) throw new Error(`no se ha podido reservar (${error.code ?? "?"})`);
      if (!data) break;
      const out = await vuelta(srv, data as Reserva, t0);
      r.items++;
      if (out.estado === "en_prueba") r.en_prueba++; else if (out.estado === "pendiente") r.pendientes++; else if (out.estado === "fallo") r.fallos++; else if (out.estado === "saltado") r.saltados++;
      if (out.estado === "fallo" && out.causa && /^(erp10_claves|cuenta_demo|ok_sin_permiso|base_caida)$/.test(out.causa)) break; // una causa de lote: el lote queda frenado
    }
    return json(r);
  } catch (e) {
    console.error(`conta-erp10-alta-bloque · ${e instanceof Error ? e.message : "error"}`);
    return json({ error: "no se ha podido seguir con el alta en bloque", ...r }, 500);
  }
});
