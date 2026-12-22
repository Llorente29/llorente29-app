// supabase/functions/conta-erp10-traer-sola/index.ts
//
// ESP6 (22/12) · LO QUE SE METE A MANO EN ERP10 ENTRA SOLO EN SUMIED (primero, QBO). La despierta conta_erp10_traida_sola_despertar cada diez
// minutos, con x-cron-secret. Mira una sociedad detrás de otra, nunca dos a la vez: la que no tiene nada nuevo tarda dos segundos. Lo que hace una pasada, en _shared/erp10TraerSola.ts; lo que decide si un documento entra
// o se aparta, en la base (conta_erp10_traida_sola_meter). Lo que no cabe en una pasada lo sigue la siguiente.
// ESP7 (23/12): lo que se corrige o se borra en ERP10 después de haber entrado se iguala o se consulta (_shared/erp10Cambios.ts). Con el cuerpo
// {mirar: {company_id, desde, hasta}} (conta_erp10_cambios_despertar) solo compara esos meses y lo apunta: ni trae ni cambia nada.
// verify_jwt = false (la llave del cron se comprueba aquí). Al registro, solo recuentos: nunca importes, NIF, números ni nombres.
// ERP10 SOLO SE LEE (escribir: false).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10 } from "../_shared/erp10Despacho.ts";
import { ErrorErp10, FrenoErp10 } from "../_shared/erp10Cliente.ts";
import { NoSePudo, type LectorErp10, type ReservaSola, type Rpc } from "../_shared/erp10TraerSola.ts";
import { pasadaEntera, soloMirar } from "../_shared/erp10Cambios.ts";

const srv = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// La función muere a los 150 s: no se empieza otro mes pasados 55 (uno lleno tarda unos 50) ni otro documento pasados 110, y a los 135 se deja.
// Otra sociedad, solo si aún cabe leerle un mes.
const TOPE_EMPRESA_MS = 45_000, TOPE_MES_MS = 55_000, TOPE_DOC_MS = 110_000, LIMITE_MS = 135_000;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const rpc: Rpc = async <T>(fn: string, args: Record<string, unknown>) => {
  const { data, error } = await srv.rpc(fn, args);
  if (error) throw new NoSePudo(`La base no ha podido (${fn}): ${error.message}`);
  return data as T;
};

/** Lo que se guarda y se enseña de un fallo. */
function motivoDe(e: unknown): string {
  if (e instanceof NoSePudo || e instanceof ErrorErp10 || e instanceof FrenoErp10) return e.message;
  if (e instanceof Error && /timeout|timed out|abort/i.test(`${e.name} ${e.message}`)) return "ERP10 tarda demasiado en contestar.";
  return "Error leyendo ERP10 (mira el registro de la función).";
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  if (!esperado || (req.headers.get("x-cron-secret") ?? "") !== esperado) return json({ error: "no autorizado" }, 401);

  const t0 = Date.now();
  const mirar = ((await req.json().catch(() => null)) as { mirar?: { company_id?: string; desde?: string; hasta?: string } } | null)?.mirar;
  if (mirar) return json(await aMano(mirar, t0));

  const pasadas: Record<string, unknown>[] = [];
  while (!pasadas.length || Date.now() - t0 < TOPE_EMPRESA_MS) {
    const { data, error } = await srv.rpc("conta_erp10_traida_sola_reservar", {});
    if (error) { console.error(`conta-erp10-traer-sola · no se ha podido reservar (${error.message})`); return json({ error: "no se ha podido reservar la pasada" }, 500); }
    if (!data) break;
    pasadas.push(await unaPasada(data as ReservaSola, t0));
  }
  return json({ ok: pasadas.every((p) => p.ok), pasadas });
});

/** La pasada de una sociedad: nunca falla, dice lo que ha pasado, y siempre suelta la reserva. */
async function unaPasada(reserva: ReservaSola, t0: number): Promise<Record<string, unknown>> {
  const x = await conErp10(reserva, t0, (erp, rpcVivo, hayTiempo) =>
    pasadaEntera({ erp, rpc: rpcVivo, reserva, hoy: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }), hayTiempo }));
  const { error: ef } = await srv.rpc("conta_erp10_traida_sola_acabar", { p_company: reserva.company_id, p_error: x.ok ? null : x.error });
  if (ef) console.error(`conta-erp10-traer-sola · no se ha podido apuntar la pasada (${ef.message})`);
  return x;
}

/** Solo mirar unos meses de una sociedad, encendida o no. */
async function aMano(m: { company_id?: string; desde?: string; hasta?: string }, t0: number): Promise<Record<string, unknown>> {
  const { data, error } = await srv.rpc("conta_erp10_cambios_empresa", { p_company: m.company_id });
  if (error || !data) return { ok: false, error: "Esa empresa no se compara con ERP10." };
  const reserva = data as ReservaSola;
  return await conErp10(reserva, t0, (erp, rpcVivo, hayTiempo) => soloMirar({ erp, rpc: rpcVivo, reserva, desde: String(m.desde ?? ""), hasta: String(m.hasta ?? ""), hayTiempo }));
}

type Hacer = (erp: LectorErp10, rpcVivo: Rpc, hayTiempo: (para: "mes" | "documento") => boolean) => Promise<object>;
/** Con la conexión de esa sociedad y el reloj puesto: nunca falla, dice lo que ha pasado. */
async function conErp10(reserva: ReservaSola, t0: number, hacer: Hacer): Promise<Record<string, unknown> & { ok: boolean; error?: string }> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!(await cuentaPuedeSalir(srv, reserva.account_id))) throw new NoSePudo("La cuenta no sale a ERP10 (demo o pausada).");
    const puerto = await clienteErp10(srv, reserva.account_id, reserva.company_id, { escribir: false });
    if (!puerto) throw new NoSePudo("No hay conexión con ERP10 para esta empresa.");
    // Pasado el límite no se empieza nada más: lo que estuviera a medias en la base entra entero o no entra.
    let parada = false;
    const pasada = hacer(
      puerto.cliente, (fn, args) => { if (parada) throw new NoSePudo("Se ha acabado el tiempo de la pasada."); return rpc(fn, args); },
      (para) => Date.now() - t0 < (para === "mes" ? TOPE_MES_MS : TOPE_DOC_MS));
    pasada.catch(() => {}); // si se deja a medias, su fallo ya no es de nadie
    const r = await Promise.race([pasada, new Promise<never>((_, mal) => {
      reloj = setTimeout(() => { parada = true; mal(new NoSePudo("ERP10 tarda más de dos minutos en contestar.")); }, LIMITE_MS - (Date.now() - t0));
    })]);
    console.log(`conta-erp10-traer-sola · ${JSON.stringify({ ...r, segundos: Math.round((Date.now() - t0) / 1000) })}`);
    return { ok: true, ...r };
  } catch (e) {
    // El nombre del fallo y dónde, sin su texto si no es nuestro: puede llevar datos.
    const donde = !(e instanceof NoSePudo) && e instanceof Error && e.stack ? ` · ${e.stack.split("\n").slice(1, 4).map((l) => l.trim()).join(" | ")}` : "";
    console.error(`conta-erp10-traer-sola · ${e instanceof Error ? e.constructor.name : "error"} ${(e as { status?: number })?.status ?? ""}${donde}`);
    return { ok: false, error: motivoDe(e) };
  } finally {
    clearTimeout(reloj);
  }
}
