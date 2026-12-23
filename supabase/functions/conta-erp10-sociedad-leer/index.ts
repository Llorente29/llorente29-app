// supabase/functions/conta-erp10-sociedad-leer/index.ts
//
// SOC0 (23/12) · LEER UNA SOCIEDAD DE ERP10 DESDE EL SERVIDOR, aunque aún no esté en Sumied.
//   { despacho, codigo, ejercicios?: ['2025','2026'], desde?: Cursor }  → una pasada: lee páginas hasta que no cabe otra.
// Contesta { ok, empresa, resumen, paginas, sigue, comprobacion } en RECUENTOS (nunca nombres, NIF ni importes). `sigue` es por dónde continuar;
// null, leída entera. La comprobación solo se hace si ha cabido entera en la pasada. Lo que lee, en _shared/erp10LeerSociedad.ts.
// Todavía no guarda nada en Sumied: las páginas leídas las guardará la cola del alta (SOC1), que es quien la despertará.
// ERP10 SOLO SE LEE (cliente en modo alta: solo GET). Aguanta una lectura a la vez: quien la despierte no la lanza con otra en marcha.
// verify_jwt = false: la llave del cron (x-cron-secret) se comprueba aquí.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10Alta } from "../_shared/erp10Despacho.ts";
import { codigoLimpio, ErrorErp10, FrenoErp10 } from "../_shared/erp10Cliente.ts";
import { FalloAlTraer } from "../_shared/erp10Traer.ts";
import { comprobarSociedad, fichaDeParametros, leerResumen, leerSociedad, PaginasEnMemoria, type Cursor } from "../_shared/erp10LeerSociedad.ts";

const srv = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// La función muere a los 150 s: no se pide otra página pasados 55 y a los 135 se deja, con lo guardado hasta entonces. Una página de 200 facturas
// tarda 14 s de media en una sociedad grande y se ha visto una de 59 (medido el 23/12).
const TOPE_PAGINA_MS = 55_000, MS_PAGINA = 78_000, LIMITE_MS = 135_000;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const anioDeHoy = () => Number(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }).slice(0, 4));

/** Lo que se dice de un fallo, sin datos de nadie. */
function motivoDe(e: unknown): string {
  if (e instanceof ErrorErp10 || e instanceof FrenoErp10) return e.message;
  if (e instanceof FalloAlTraer) return `ERP10 contesta ${e.status} al leer.`;
  if (e instanceof Error && e.name === "LecturaCambiada") return e.message;
  if (e instanceof Error && /timeout|timed out|abort/i.test(`${e.name} ${e.message}`)) return "ERP10 tarda demasiado en contestar.";
  return "Error leyendo ERP10 (mira el registro de la función).";
}

/** El cursor que llega: solo la forma; si no es de esta sociedad, leerSociedad lo dice. */
function cursorDe(x: unknown): Cursor | null | "mal" {
  if (x == null) return null;
  const c = x as Cursor;
  const bien = ["subcuentas", "apuntes", "facturas"].includes(c.que) && /^\d{4}$/.test(c.ejercicio ?? "") && Number.isInteger(c.pagina) && c.pagina >= 0 && c.pagina < 5000
    && (c.mes === null || /^\d{4}-(0[1-9]|1[0-2])$/.test(c.mes));
  return bien ? c : "mal";
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  if (!esperado || (req.headers.get("x-cron-secret") ?? "") !== esperado) return json({ error: "no autorizado" }, 401);

  const t0 = Date.now();
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const despacho = typeof b.despacho === "string" && /^[0-9a-f-]{36}$/i.test(b.despacho) ? b.despacho : "";
  const codigo = codigoLimpio(b.codigo);
  const hoy = anioDeHoy();
  const ejercicios = Array.isArray(b.ejercicios) ? b.ejercicios.map(String) : [String(hoy - 1), String(hoy)];
  const desde = cursorDe(b.desde);
  if (!despacho || !codigo) return json({ error: "faltan despacho o codigo" }, 400);
  if (!ejercicios.length || ejercicios.length > 5 || ejercicios.some((e) => !/^20\d\d$/.test(e))) return json({ error: "los ejercicios no valen (AAAA, cinco como mucho)" }, 400);
  if (desde === "mal") return json({ error: "no se sabe por dónde seguir" }, 400);

  const { data: es } = await srv.from("accounts").select("id").eq("id", despacho).not("tax_advisor_since", "is", null).is("deleted_at", null).maybeSingle();
  if (!es) return json({ error: "esa cuenta no es un despacho" }, 403);
  if (!(await cuentaPuedeSalir(srv, despacho))) return json({ error: "La cuenta no entra en ERP10 (demo o pausada)." }, 409);

  let sigue: Cursor | null = desde, parada = false, reloj: ReturnType<typeof setTimeout> | undefined;
  const paginas = new PaginasEnMemoria();
  try {
    const erp = await clienteErp10Alta(srv, despacho, codigo);
    if (!erp) return json({ error: "Este despacho no tiene la conexión con ERP10." }, 409);
    const pasada = async () => {
      const par = await erp.get<unknown>("/api/parametros");
      if (par.status !== 200) throw new ErrorErp10(`ERP10 contesta ${par.status} al abrir la empresa ${codigo}.`, par.status);
      const f = fichaDeParametros(par.json);
      const resumen = await leerResumen(erp, ejercicios);
      const fin = await leerSociedad({
        erp, ejercicios, resumen: resumen.filas, desde, msPagina: MS_PAGINA, hayTiempo: () => !parada && Date.now() - t0 < TOPE_PAGINA_MS,
        guardar: (p, s) => { if (!parada) { paginas.poner(p); sigue = s; } return Promise.resolve(); },
      });
      return {
        empresa: { tipoContabilidad: f.tipoContabilidad, digitosPlan: f.digitosPlan, conNif: !!f.nif, conNombre: !!f.nombre },
        resumen: { ms: resumen.ms, lineas: resumen.filas.reduce((s, r) => s + r.lineas, 0) },
        sigue: fin, comprobacion: !desde && !fin ? comprobarSociedad(paginas, ejercicios, resumen.filas) : null,
      };
    };
    const p = pasada();
    p.catch(() => {}); // si se deja a medias, su fallo ya no es de nadie
    const r = await Promise.race([p, new Promise<never>((_, mal) => {
      reloj = setTimeout(() => { parada = true; mal(new ErrorErp10("ERP10 tarda más de dos minutos en contestar.", 0)); }, LIMITE_MS - (Date.now() - t0));
    })]);
    const x = { ok: true, codigo, ...r, paginas: paginas.tiempos, segundos: Math.round((Date.now() - t0) / 1000) };
    console.log(`conta-erp10-sociedad-leer · ${JSON.stringify({ codigo, entera: !r.sigue, paginas: paginas.tiempos.length, segundos: x.segundos })}`);
    return json(x);
  } catch (e) {
    console.error(`conta-erp10-sociedad-leer · ${codigo} · ${e instanceof Error ? e.constructor.name : "error"} ${(e as { status?: number })?.status ?? ""}`);
    return json({ ok: false, codigo, error: motivoDe(e), sigue, paginas: paginas.tiempos });
  } finally {
    clearTimeout(reloj);
  }
});
