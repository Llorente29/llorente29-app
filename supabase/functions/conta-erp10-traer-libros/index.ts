// supabase/functions/conta-erp10-traer-libros/index.ts
//
// TLA1 (22/12) · LO QUE SE METE EN LOS LIBROS DE UN AUTÓNOMO EN ERP10 ENTRA SOLO EN SUMIED. La despierta conta_erp10_traida_libros_despertar cada
// cinco minutos de día, con x-cron-secret. Mira unos cuantos autónomos, uno detrás de otro y nunca dos a la vez: el que no tiene nada nuevo son cinco
// llamadas cortas. Lo que hace una pasada, en _shared/erp10TraerLibros.ts; lo que decide si un documento entra o se aparta, en la base
// (conta_erp10_traida_libros_meter). Lo que no cabe lo sigue la vuelta siguiente.
// verify_jwt = false (la llave del cron se comprueba aquí). Al registro, solo recuentos: nunca importes, NIF, números ni nombres.
// ERP10 SOLO SE LEE (escribir: false).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { clienteErp10 } from "../_shared/erp10Despacho.ts";
import { NoSePudo, type Rpc } from "../_shared/erp10TraerSola.ts";
import { actividadesDeSumied, mensajeDe, traerLibros, YaApuntado, type ReservaLibros } from "../_shared/erp10TraerLibros.ts";

const srv = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// La función muere a los 150 s: no se empieza otro autónomo pasados 90, ni otro libro pasados 100, ni otro documento pasados 125, y a los 138 se deja.
// Medido el 22/12 con 183 autónomos: 15 se miran en unos 60 s, y con ese tope se quedaban 35 en cola. Con el alta en bloque en marcha, que lee ERP10 a la
// vez y va antes, solo tres. Y si ERP10 falla dos veces seguidas, no se le insiste: hasta la vuelta siguiente.
const TOPE_EMPRESA_MS = 90_000, TOPE_LIBRO_MS = 100_000, TOPE_DOC_MS = 125_000, LIMITE_MS = 138_000, EMPRESAS_POR_VUELTA = 25, CON_EL_ALTA = 3, FALLOS_SEGUIDOS = 2;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const rpc: Rpc = async <T>(fn: string, args: Record<string, unknown>) => {
  const { data, error } = await srv.rpc(fn, args);
  // Sin el texto de la base: esto se guarda y se enseña, y puede llevar datos.
  if (error) throw new NoSePudo(`La base no ha podido (${fn}, ${error.code || "sin contestar"}).`);
  return data as T;
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  if (!esperado || (req.headers.get("x-cron-secret") ?? "") !== esperado) return json({ error: "no autorizado" }, 401);

  const t0 = Date.now(), tope = (await conElAltaEnMarcha()) ? CON_EL_ALTA : EMPRESAS_POR_VUELTA;
  let vistas = 0, mal = 0, seguidos = 0;
  while (vistas < tope && seguidos < FALLOS_SEGUIDOS && Date.now() - t0 < TOPE_EMPRESA_MS) {
    const { data, error } = await srv.rpc("conta_erp10_traida_libros_reservar", {});
    if (error) { console.error(`conta-erp10-traer-libros · no se ha podido reservar (${error.code})`); return json({ error: "no se ha podido reservar la pasada" }, 500); }
    if (!data) break;
    vistas++;
    if (await unaPasada(data as ReservaLibros, t0)) seguidos = 0;
    else { mal++; seguidos++; }
  }
  return json({ ok: !mal, vistas, mal });
});

/** ¿El alta en bloque ha trabajado en los últimos diez minutos? Si no se puede saber, como si sí. */
async function conElAltaEnMarcha(): Promise<boolean> {
  const { data, error } = await srv.from("conta_alta_bloque_item").select("id").gt("actualizado_en", new Date(Date.now() - 600_000).toISOString()).limit(1);
  return !!error || data.length > 0;
}

/** La pasada de un autónomo: nunca falla, y siempre suelta la reserva. Devuelve si ha ido bien. */
async function unaPasada(reserva: ReservaLibros, t0: number): Promise<boolean> {
  const empezo = Date.now();
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!(await cuentaPuedeSalir(srv, reserva.account_id))) throw new NoSePudo("La cuenta no sale a ERP10 (demo o pausada).");
    const puerto = await clienteErp10(srv, reserva.account_id, reserva.company_id, { escribir: false });
    if (!puerto) throw new NoSePudo("No hay conexión con ERP10 para esta empresa.");
    // Pasado el límite no se empieza nada más: lo que estuviera a medias en la base entra entero o no entra.
    let parada = false;
    const pasada = traerLibros({
      erp: puerto.cliente, rpc: (fn, args) => { if (parada) throw new NoSePudo("Se ha acabado el tiempo de la pasada."); return rpc(fn, args); }, reserva,
      codigo: puerto.cliente.codEmpresa, hoy: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }),
      actividades: async () => {
        const { data, error } = await srv.from("company_activity").select("id, iae_code, description, ended_on, erp10_number").eq("company_id", reserva.company_id);
        if (error) throw new NoSePudo("No se han podido leer las actividades en Sumied.");
        return actividadesDeSumied(data);
      },
      hayTiempo: (para) => Date.now() - t0 < (para === "libro" ? TOPE_LIBRO_MS : TOPE_DOC_MS),
    });
    pasada.catch(() => {}); // si se deja a medias, su fallo ya no es de nadie
    const r = await Promise.race([pasada, new Promise<never>((_, mal) => {
      reloj = setTimeout(() => { parada = true; mal(new NoSePudo("ERP10 tarda más de dos minutos en contestar.")); }, LIMITE_MS - (Date.now() - t0));
    })]);
    console.log(`conta-erp10-traer-libros · ${JSON.stringify({ modo: reserva.modo, entera: reserva.entera, ...r, segundos: Math.round((Date.now() - empezo) / 1000) })}`);
    return true;
  } catch (e) {
    // El nombre del fallo y dónde, sin su texto si no es nuestro: puede llevar datos.
    const c = e instanceof YaApuntado ? e.causa : e;
    const donde = !(c instanceof NoSePudo) && c instanceof Error && c.stack ? ` · ${c.stack.split("\n").slice(1, 4).map((l) => l.trim()).join(" | ")}` : "";
    console.error(`conta-erp10-traer-libros · ${c instanceof Error ? c.constructor.name : "error"} ${(c as { status?: number })?.status ?? ""}${donde}`);
    if (!(e instanceof YaApuntado)) {
      const { error: ef } = await srv.rpc("conta_erp10_traida_libros_acabar", { p_company: reserva.company_id, p_error: mensajeDe(e) });
      if (ef) console.error(`conta-erp10-traer-libros · no se ha podido apuntar la pasada (${ef.code})`);
    }
    return false;
  } finally { clearTimeout(reloj); }
}
