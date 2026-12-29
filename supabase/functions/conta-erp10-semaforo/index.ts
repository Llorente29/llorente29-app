// supabase/functions/conta-erp10-semaforo/index.ts
//
// SEM1a (19/12) · LEER DE ERP10 LO QUE NECESITA EL SEMÁFORO DE AUTÓNOMOS (SEM1_especificacion.md §5).
//   { despacho, accion: 'leer', codigos: string[] (máx. 2) }
// Por cada código, uno detrás de otro y con tope de 50 s: lee de ERP10 (solo GET: /api/parametros, /api/actividades y los cuatro libros
// —emitidas, recibidas, otros ingresos y otros gastos— del ejercicio en curso y el anterior), saca las pruebas con
// _shared/erp10Semaforo.ts y las guarda con conta_semaforo_guardar_lectura. Si TipoContabilidad no es 1, 2 ni 3 (directa simplificada, módulos, directa normal), el autónomo queda
// «quitado» como «no_es_autonomo». Un error o el tope se guardan en palabras y se sigue con el siguiente.
// Solo el administrador del despacho (o la base, con la llave del cron), con la conexión de ERP10 de la cuenta. En una cuenta de demostración, no se entra.
// Contesta 200 con { resultados: [{ codigo, bien, texto }] } (regla 8: con contenido) o { error } en palabras.
// En el registro, solo recuentos: nada de nombres, NIF ni importes. NUNCA escribe en ERP10 (cliente en modo alta: solo GET).
//
// verify_jwt = false (config.toml): la puerta está aquí (la llave del cron, o la sesión de un administrador del despacho).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10Alta } from "../_shared/erp10Despacho.ts";
import { cifDeParametros, codigoLimpio, FrenoErp10, type ClienteErp10 } from "../_shared/erp10Cliente.ts";
import { actividadDeUnaEmpresa, evidenciasDeUnaEmpresa } from "../_shared/erp10Semaforo.ts";
import { rutaDelEjercicio } from "../_shared/erp10EstimacionTraer.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICIO = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TOPE_MS = 50_000;
const TOPE_UNO_MS = 110_000; // un solo código pedido por la base: hay empresas que ERP10 tarda más de 50 s en dar
const MAX_CODIGOS = 2;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const ejercicioAbierto = () => Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date()).slice(0, 4));
// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Srv = any;
type Fila = Record<string, unknown>;

/** Una lista de ERP10 de varios ejercicios, año a año; si ERP10 no admite el filtro (400), una sola lectura sin filtro y se dejan esos años. */
async function leerLista(c: ClienteErp10, ruta: string, ejs: number[]): Promise<Fila[]> {
  const r: Fila[] = [];
  try {
    for (const e of ejs) r.push(...await c.todas<Fila>(rutaDelEjercicio(ruta, e, true)));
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

class ElCodigoNoExiste extends Error {}
/** ERP10 no dio TipoContabilidad: es «sin dato», no «contabilidad general» (§0). */
class SinTipo extends Error {}

/** Lee y saca las pruebas de un código; devuelve lo que se guarda (la lectura) y una frase corta. */
async function leerUno(c: ClienteErp10, filaDespacho: { erp10?: Fila | null } | null, perfilSumied: Fila | null) {
  const ej = ejercicioAbierto();
  const ejs = [ej, ej - 1];
  const pr = await c.get<unknown>("/api/parametros");
  if (pr.status === 404 || pr.status === 400) throw new ElCodigoNoExiste();
  if (pr.status !== 200) throw Object.assign(new Error("parametros"), { status: pr.status });
  const parametros = desenvolver(pr.json);
  const actividades = await c.todas<Fila>("/api/actividades?$orderby=Codigo");
  const emitidas = await leerLista(c, "/api/facturasestimaciones/emitidas", ejs);
  const recibidas = await leerLista(c, "/api/facturasestimaciones/recibidas", ejs);
  const otrosIngresos = await leerLista(c, "/api/otros/ingresos", ejs);
  const otrosGastos = await leerLista(c, "/api/otros/gastos", ejs);
  const r = evidenciasDeUnaEmpresa({ parametros, actividades, emitidas, recibidas, otrosIngresos, otrosGastos, filaDespacho, perfilSumied });
  const nombre = String(parametros.NombreFiscal ?? "").trim() || null;
  const lectura = { nombre, nif: cifDeParametros(parametros), tipoContabilidad: r.tipoContabilidad, ejercicios: ejs, evidencias: r.evidencias, actividades: r.actividades, actividad: actividadDeUnaEmpresa({ ejercicioAbierto: ej, emitidas, recibidas, otrosIngresos, otrosGastos }) };
  if (r.tipoContabilidad === null) throw new SinTipo();
  return { lectura, claves: Object.keys(r.evidencias).length, tipo: r.tipoContabilidad };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  // 28/12 · También la despierta la base con la llave del cron (leer a los de baja o a los que faltan, sin una persona delante). Sin llave, una persona.
  const llave = Deno.env.get("CRON_SECRET") ?? "";
  const deLaBase = !!llave && (req.headers.get("x-cron-secret") ?? "") === llave;
  const sb = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, auth: { persistSession: false } });
  if (!deLaBase) {
    const { data: u } = await sb.auth.getUser();
    if (!u?.user) return json({ error: "no autenticado" }, 401);
  }

  let b: Fila = {};
  try { b = await req.json(); } catch { /* vacío */ }
  const despacho = typeof b.despacho === "string" && /^[0-9a-f-]{36}$/i.test(b.despacho) ? b.despacho : "";
  if (!despacho || b.accion !== "leer") return json({ error: "faltan despacho o accion (leer)" }, 400);
  const pedidos = Array.isArray(b.codigos) ? [...new Set((b.codigos as unknown[]).map((x) => codigoLimpio(x)).filter(Boolean))] : [];
  if (!pedidos.length) return json({ error: "Dime qué códigos leer (un número de empresa de ERP10)." }, 400);
  if (pedidos.length > MAX_CODIGOS) return json({ error: `Se leen de ${MAX_CODIGOS} en ${MAX_CODIGOS}: manda como mucho ${MAX_CODIGOS} códigos a la vez.` }, 400);

  if (!deLaBase) {
    const { data: admin } = await sb.rpc("current_user_es_admin_de", { p_account: despacho });
    if (admin !== true) return json({ error: "Solo el administrador del despacho lee de ERP10 para el semáforo." }, 403);
  }
  const srv: Srv = createClient(SUPABASE_URL, SERVICIO, { auth: { persistSession: false } });
  const { data: es } = await srv.from("accounts").select("id").eq("id", despacho).not("tax_advisor_since", "is", null).is("deleted_at", null).maybeSingle();
  if (!es) return json({ error: "Esa cuenta no es un despacho." }, 403);
  if (!(await cuentaPuedeSalir(srv, despacho))) return json({ error: "En la demo no se entra en ERP10.", demo: true }, 409);

  // Los códigos tienen que estar en la lista del semáforo (la edge solo lee lo que el despacho ha puesto).
  const { data: enLista, error: el } = await srv.from("conta_semaforo_autonomo").select("codigo").eq("account_id", despacho).in("codigo", pedidos);
  if (el) return json({ error: `No se ha podido leer la lista del semáforo: ${el.message}` }, 500);
  const puestos = new Set(((enLista ?? []) as { codigo: string }[]).map((x) => x.codigo));
  const { data: filas } = await srv.from("conta_despacho_empresa").select("codigo, erp10, company_id").eq("account_id", despacho).in("codigo", pedidos);
  const filaDe = new Map(((filas ?? []) as { codigo: string | null; erp10: Fila | null; company_id: string | null }[]).map((x) => [String(x.codigo), x]));

  // Con la llave no se relee a quien espera en un lote abierto: la lectura nueva cambia leido_en y su OK dejaría de valer («cambio_desde_ok»).
  const enLote = new Set<string>();
  if (deLaBase) {
    const { data: abiertos, error: ea } = await srv.from("conta_alta_bloque_item").select("codigo, conta_alta_bloque!inner(account_id, estado)")
      .eq("conta_alta_bloque.account_id", despacho).in("conta_alta_bloque.estado", ["esperando", "en_marcha", "frenado"]).in("codigo", pedidos).in("estado", ["pendiente", "en_curso"]);
    if (ea) return json({ error: `No se ha podido mirar si están en un lote: ${ea.message}` }, 500);
    for (const x of (abiertos ?? []) as { codigo: string }[]) enLote.add(x.codigo);
  }

  const topeMs = deLaBase && pedidos.length === 1 ? TOPE_UNO_MS : TOPE_MS;
  const resultados: { codigo: string; bien: boolean; texto: string }[] = [];
  for (const codigo of pedidos) {
    if (enLote.has(codigo)) { resultados.push({ codigo, bien: false, texto: "Está en un lote abierto: se lee cuando acabe." }); continue; }
    if (!puestos.has(codigo)) { resultados.push({ codigo, bien: false, texto: "El código no está en la lista del semáforo: añádelo primero." }); continue; }
    let reloj: ReturnType<typeof setTimeout> | undefined;
    try {
      const c = await clienteErp10Alta(srv, despacho, codigo);
      if (!c) return json({ error: "Conecta ERP10 en Conectores: este despacho aún no tiene la conexión.", enlace: "/conectores", resultados }, 409);
      const tope = new Promise<"tarde">((r) => { reloj = setTimeout(() => r("tarde"), topeMs); });
      // Lo que Sumied ya sabe de la empresa (si ya está en Sumied; puede ser de otra cuenta: por eso con service_role).
      const cid = filaDe.get(codigo)?.company_id ?? null;
      let perfil: Fila | null = null;
      if (cid) {
        const { data: pf } = await srv.from("company_tax_profile").select("vat_cash_basis, vat_surcharge, vat_prorata").eq("company_id", cid).maybeSingle();
        perfil = (pf as Fila | null) ?? null;
      }
      // Ojo: el tope no corta las lecturas de ERP10 que ya salieron (ClienteErp10 no admite señal de cancelación); siguen en segundo plano.
      const leido = await Promise.race([leerUno(c, filaDe.get(codigo) ?? null, perfil), tope]);
      if (leido === "tarde") throw new Error("tarde");
      const { error: eg } = await srv.rpc("conta_semaforo_guardar_lectura", { p_despacho: despacho, p_codigo: codigo, p_lectura: leido.lectura, p_error: null });
      if (eg) throw new Error(`guardar: ${eg.message}`);
      const esAuto = leido.tipo === 1 || leido.tipo === 2 || leido.tipo === 3;
      resultados.push({ codigo, bien: true, texto: esAuto ? `Leído: ${leido.claves} situación${leido.claves === 1 ? "" : "es"} con pruebas de uso.` : "Es de contabilidad general: no es autónomo." });
      console.log(`[semaforo] ${codigo} leido tipo=${leido.tipo} situaciones=${leido.claves}`);
    } catch (e) {
      let texto: string;
      if (e instanceof FrenoErp10) return json({ error: e.message, enlace: "/conectores", resultados }, 409);
      else if (e instanceof SinTipo) texto = "ERP10 no ha dado el tipo de contabilidad de esta empresa";
      else if (e instanceof ElCodigoNoExiste) texto = "El código no existe en ERP10";
      else if ((e as Error).message === "tarde") texto = `ERP10 tardó más de ${topeMs / 1000} s`;
      else texto = `ERP10 no ha contestado bien (${((e as { status?: number }).status ?? "error")})`;
      await srv.rpc("conta_semaforo_guardar_lectura", { p_despacho: despacho, p_codigo: codigo, p_lectura: null, p_error: texto });
      resultados.push({ codigo, bien: false, texto });
      console.log(`[semaforo] ${codigo} fallo`);
    } finally { clearTimeout(reloj); }
  }
  return json({ resultados });
});
