// supabase/functions/conta-erp10-alta-sociedades/index.ts
//
// SOC2 (24/12) · EL ALTA DE LAS SOCIEDADES DE ERP10: coge el turno de la siguiente de la cola (conta_alta_sociedad) y la sigue por donde iba, hasta
// que está en Sumied con los mismos saldos que en ERP10. La despierta conta_alta_sociedad_despertar (cron, cada minuto de 19:00 a 02:45 de Madrid; de
// día, a mano), y solo si hay algo que hacer. Lo que hace una pasada, en _shared/erp10AltaSociedad.ts.
//
// Con la cola vacía contesta { pasadas: [] }: las sociedades las pone un administrador (conta_alta_sociedad_crear). El turno lo da la base: una lectura
// de ERP10 a la vez, y los autónomos delante.
// ERP10 SOLO SE LEE (cliente en modo alta: solo GET). A él no sale nada, y la empresa entra con su salida apagada.
// En el registro, solo { codigo, estado, paso, causa, segundos }: ni nombres, ni NIF, ni importes.
// verify_jwt = false: la llave del cron (x-cron-secret) se comprueba aquí.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { clienteErp10Alta } from "../_shared/erp10Despacho.ts";
import { FrenoErp10 } from "../_shared/erp10Cliente.ts";
import { cuentaPuedeSalir } from "../_shared/puerta.ts";
import { pasadaAlta, type Resultado, type TurnoSociedad } from "../_shared/erp10AltaSociedad.ts";

const srv = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
/** No se empieza otra sociedad pasado este tiempo: sin sitio para una página de ERP10, sería coger el turno para nada. */
const TOPE_OTRA_MS = 40_000;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "usa POST" }, 405);
  const esperado = Deno.env.get("CRON_SECRET") ?? "";
  if (!esperado || (req.headers.get("x-cron-secret") ?? "") !== esperado) return json({ error: "no autorizado" }, 401);

  const t0 = Date.now(), llevo = () => Date.now() - t0;
  const pasadas: ({ codigo: string; segundos: number } & Resultado)[] = [];
  try {
    do {
      const { data, error } = await srv.rpc("conta_alta_sociedad_reservar", {});
      if (error) throw new Error(`no se ha podido coger el turno (${error.code ?? "?"})`);
      if (!data) break;
      const it = data as TurnoSociedad & { account_id: string }, desde = llevo();
      const r = await pasadaAlta({
        srv, llevo, espera: (ms) => new Promise((ok) => setTimeout(ok, ms)),
        erp: async () => {
          if (!(await cuentaPuedeSalir(srv, it.account_id))) throw new FrenoErp10("La cuenta no sale a ERP10 (demo o pausada).");
          const c = await clienteErp10Alta(srv, it.account_id, it.codigo);
          if (!c) throw new FrenoErp10("Faltan las claves de ERP10 del despacho");
          return c;
        },
      }, it);
      const x = { codigo: it.codigo, ...r, segundos: Math.round((llevo() - desde) / 1000) };
      console.log(`conta-erp10-alta-sociedades · ${JSON.stringify(x)}`);
      pasadas.push(x);
      // La que queda a medias la sigue la próxima pasada, con el tiempo entero.
      if (r.estado === "sigue" || r.estado === "espera" || r.estado === "sin_turno") break;
    } while (llevo() < TOPE_OTRA_MS);
    return json({ pasadas });
  } catch (e) {
    console.error(`conta-erp10-alta-sociedades · ${e instanceof Error ? e.message : "error"}`);
    return json({ error: "no se ha podido seguir con el alta de sociedades", pasadas }, 500);
  }
});
