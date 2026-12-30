// supabase/functions/conta-erp10-cola/index.ts
//
// X10f (20/11) · LO VALIDADO SALE SOLO A ERP10. La despierta, cada minuto y solo si hay algo,
// conta_erp10_despertar (cron conta-erp10-despertar, con el cron_secret del Vault). Coge lo que le
// toca (conta_erp10_cola: lo validado de las empresas con la salida encendida y la prueba hecha, en el
// orden en que se validó) y lo saca con LA MISMA PIEZA que el botón de «Salida a ERP10»
// (_shared/erp10Sacar.ts y erp10Puerto.ts): armado desde la base, nada dos veces, si uno falla los
// demás siguen, y lo que ha entrado se apunta en la salida de Sumied. Cada envío dice «sola».
// Validar no espera a ERP10 ni falla por ERP10: esto va aparte.
//
// Lo que falla se queda en su envío con su motivo; la cola lo vuelve a coger a los 5 minutos, hasta
// tres veces en total; después, parado. Lo que no puede salir por la conexión (retención, una cuenta
// que no cabe…) se queda parado con su porqué desde el principio.
//
// SOC6 (26/12) · Con {"solo_un_pdf": true}, una prueba con la salida parada: sube UN PDF de una factura que ya está en ERP10 y lee
// otro que ya se subió. No sale ninguna factura ni ningún asiento. Es como se sabe si ERP10 vuelve a guardar documentos.
//
// EMC13 (29/12) · Con {"del_despacho": true} (cron conta-del-despacho-cegid), lo mismo con otra cola: las facturas que el despacho emitió
// a sus clientes sociedad y Sumied apuntó en sus libros, de sociedades con la salida apagada (conta_del_despacho_cegid_cola). De cada una
// se lee el asiento que ha hecho ERP10. No coge nada de la cola de siempre, ni la de siempre nada de esta.
//
// FEC1 (29/12) · Con {"fechas": true} (cron conta-erp10-fechas): cambia la fecha de los asientos de conta_erp10_fecha, primero en ERP10 y
// después en Sumied (_shared/erp10Fecha.ts). No coge nada de las otras dos colas.
//
// Sin sesión: verify_jwt = false (config.toml) y la cabecera x-cron-secret tiene que ser CRON_SECRET,
// como los demás vigías. En el registro, solo recuentos (sin textos de ERP10: esos van a la base).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10 } from "../_shared/erp10Despacho.ts";
import { leerLaBase, puertosDelServidor, rectificativaSinMirar, soltarTurno, diaProbado, subclaseProbada, tomarTurno } from "../_shared/erp10Puerto.ts";
import { pasarFechas, type FechaPendiente } from "../_shared/erp10Fecha.ts";
import { pasadaDeLaCola, type EnCola, type PdfPendiente } from "../_shared/erp10Sacar.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
/** Por pasada: ERP10 tarda unos segundos por factura y la función tiene su tope. */
const POR_PASADA = 20;
/** ESP2 · Y como mucho estos PDF: la función tiene 2 s de CPU y comprimir cada uno (3,8 MB en QBO) se la va comiendo. */
const PDF_POR_PASADA = 5;
/** Si se acerca el tope de la función, lo que quede lo coge la pasada siguiente (al minuto). */
const TOPE_MS = 110_000;
const QUIEN = "Salida sola a ERP10";
const QUIEN_DESPACHO = "Factura del despacho, sola a ERP10";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** SOC6 · ¿ERP10 devuelve un PDF que ya se le subió? El último: solo el estado y el tamaño. */
// deno-lint-ignore no-explicit-any
async function bajaUnoSubido(srv: any): Promise<{ status: number; bytes: number } | null> {
  const { data, error } = await srv.from("conta_erp10_envio").select("account_id, company_id, erp10_ejercicio, erp10_serie, erp10_documento")
    .eq("estado", "en_erp10").eq("pdf", "subido").not("erp10_documento", "is", null).order("cambiado_en", { ascending: false }).limit(1);
  if (error) throw new Error(`no se ha podido elegir un PDF ya subido: ${error.message}`);
  const x = (data ?? [])[0];
  if (!x || !(await cuentaPuedeSalir(srv, x.account_id))) return null;
  const c = await clienteErp10(srv, x.account_id, x.company_id, { escribir: false });
  if (!c) return null;
  const { status, bytes } = await c.cliente.documento(x.erp10_ejercicio, x.erp10_serie, x.erp10_documento);
  return { status, bytes };
}

/** FEC1 · Las fechas que hay que cambiar: una empresa por pasada, con su turno, para no cruzarse con lo que sale. */
async function lasFechas(srv: Parameters<typeof tomarTurno>[0], t0: number) {
  const { data, error } = await srv.rpc("conta_erp10_fecha_pendientes", { p_limite: POR_PASADA });
  if (error) throw new Error(`no se han podido leer las fechas por cambiar: ${error.message}`);
  const xs = (data ?? []) as FechaPendiente[];
  if (!xs.length || !(await cuentaPuedeSalir(srv, xs[0].account_id))) return { hechas: 0, paradas: 0, otra_vez: 0 };
  const { company_id: companyId, account_id: accountId } = xs[0];
  const turno = await tomarTurno(srv, companyId, "cola");
  if (!turno) return { hechas: 0, paradas: 0, otra_vez: 0, sin_turno: true };
  try {
    const c = await clienteErp10(srv, accountId, companyId, { escribir: true });
    if (!c) return { hechas: 0, paradas: 0, otra_vez: 0, sin_conexion: true };
    const llama = async (fn: string, args: Record<string, unknown>) => { const { error } = await srv.rpc(fn, args); if (error) throw new Error(`${fn}: ${error.message}`); };
    return await pasarFechas(xs.filter((x) => x.company_id === companyId), async () => ({
      leer: (e, s, d) => c.cliente.asientoSuelto(e, s, d),
      corregir: (ap) => c.cliente.corregirAsiento(ap),
      hecha: (id) => llama("conta_erp10_fecha_hecha", { p_entry: id }),
      fallo: (id, motivo, parar) => llama("conta_erp10_fecha_fallo", { p_entry: id, p_motivo: motivo, p_parar: parar }),
    }), () => Date.now() - t0 > TOPE_MS);
  } finally {
    await soltarTurno(srv, companyId, turno).catch(() => {});
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  const dado = req.headers.get("x-cron-secret") ?? "";
  if (!esperado || dado !== esperado) return json({ error: "no autorizado" }, 401);

  const pide = (await req.json().catch(() => null)) as { solo_un_pdf?: unknown; del_despacho?: unknown; fechas?: unknown } | null;
  const soloUnPdf = pide?.solo_un_pdf === true, delDespacho = pide?.del_despacho === true && !soloUnPdf;
  const t0 = Date.now();
  const srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  try {
    if (pide?.fechas === true) {
      const r = await lasFechas(srv, t0);
      console.log(`conta-erp10-cola · fechas · ${JSON.stringify(r)}`);
      return json(r);
    }
    const r = await pasadaDeLaCola({
      pendientes: async (limite) => {
        const { data, error } = await srv.rpc(delDespacho ? "conta_del_despacho_cegid_cola" : "conta_erp10_cola", { p_limite: limite });
        if (error) throw new Error(`no se ha podido leer la cola: ${error.message}`);
        return (data ?? []) as EnCola[];
      },
      // ESP4 · Las que están en ERP10 sin su PDF. Si no se pueden leer, la pasada ya ha hecho lo suyo: solo se dice.
      sinPdf: async (limite) => {
        const { data, error } = await srv.rpc(delDespacho ? "conta_del_despacho_cegid_pdf" : "conta_erp10_pdf_pendientes", { p_limite: limite });
        if (error) { console.error(`conta-erp10-cola · no se han podido leer las que están sin su PDF: ${error.message}`); return []; }
        return (data ?? []) as PdfPendiente[];
      },
      // ESP5 · Una sola pasada a la vez por empresa: si otra sigue (el cron es cada minuto y una pasada dura casi dos), se deja.
      turno: async (companyId) => {
        const t = await tomarTurno(srv, companyId, "cola");
        // EMC13 · Una por sociedad y pasada: si otra pasada ha tocado algo suyo desde que empezó esta, se deja para la siguiente, que la vuelve a mirar entera.
        if (t && delDespacho) {
          const { data, error } = await srv.from("conta_erp10_envio").select("id").eq("company_id", companyId).gte("cambiado_en", new Date(t0).toISOString()).limit(1);
          if (error || data?.length) { await soltarTurno(srv, companyId, t); return null; }
        }
        return t ? { soltar: () => soltarTurno(srv, companyId, t) } : null;
      },
      empresa: async (companyId, accountId) => {
        // En la demo no se escribe en ERP10 (la misma puerta que el botón).
        if (!(await cuentaPuedeSalir(srv, accountId))) return null;
        const puertos = await puertosDelServidor(srv, { accountId, companyId, quien: delDespacho ? QUIEN_DESPACHO : QUIEN, como: "sola", apuntaCon: srv, comprobarAsiento: delDespacho });
        if (!puertos) return null;
        // A28 · Una recibida con retención sale sola solo si ya se probó una (con el botón) y se igualó en el paso 3.
        return { base: (mes) => leerLaBase(srv, companyId, mes, { delDespacho }), puerto: puertos, probada: (sub) => subclaseProbada(srv, { accountId, companyId }, sub),
          diaProbado: () => diaProbado(srv, { accountId, companyId }),
          rectificativaSinMirar: (clase) => rectificativaSinMirar(srv, { accountId, companyId, clase }) };
      },
    }, { limite: POR_PASADA, pdfs: soloUnPdf ? 1 : PDF_POR_PASADA, soloPdf: soloUnPdf, tope: () => Date.now() - t0 > TOPE_MS, aviso: () => console.error("conta-erp10-cola · una empresa no ha podido salir (apuntado en sus envíos)") });
    if (soloUnPdf) {
      const prueba = { pdf_subido: r.pdf_repuestos === 1, bajada: await bajaUnoSubido(srv).catch((e) => ({ fallo: e instanceof Error ? e.message.slice(0, 120) : "sin motivo" })) };
      console.log(`conta-erp10-cola · prueba de un PDF ${JSON.stringify(prueba)}`);
      return json(prueba);
    }
    console.log(`conta-erp10-cola · ${delDespacho ? "del despacho · " : ""}${JSON.stringify(r)}`);
    return json(r);
  } catch (e) {
    console.error(`conta-erp10-cola · ${e instanceof Error ? e.message : String(e)}`);
    return json({ error: "no se ha podido sacar la cola" }, 500);
  }
});
